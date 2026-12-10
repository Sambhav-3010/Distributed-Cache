import { randomUUID } from "node:crypto";
import { errorEnvelope } from "@cachegrid/common/errors";

const MAX_RECOMMENDATIONS = 500;
const ALLOWED_ACTION = "CHANGE_RATE_LIMIT_POLICY";

export class RecommendationServiceError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "RecommendationServiceError";
    this.status = status;
    this.code = code;
  }
}

export class RecommendationService {
  #recommendations = new Map();
  #rateLimiter;
  #events;
  #clock;

  constructor({ rateLimiter, events, clock = () => new Date() }) {
    this.#rateLimiter = rateLimiter;
    this.#events = events;
    this.#clock = clock;
  }

  create({
    actionType,
    proposedValue,
    rationale = "",
    expectedBenefit = "",
    confidence = null,
    risks = [],
    evidence = [],
    origin = "OPERATOR",
  }, requestId) {
    if (actionType !== ALLOWED_ACTION) {
      throw new RecommendationServiceError(
        400,
        "ACTION_NOT_ALLOWED",
        `Only ${ALLOWED_ACTION} recommendations are currently supported`,
      );
    }
    const normalizedValue = this.#validatePolicy(proposedValue);
    if (typeof rationale !== "string" || !rationale.trim() || rationale.length > 1000) {
      throw new RecommendationServiceError(400, "INVALID_RATIONALE", "Rationale must be 1 to 1000 characters");
    }
    if (typeof expectedBenefit !== "string" || expectedBenefit.length > 500) {
      throw new RecommendationServiceError(400, "INVALID_BENEFIT", "expectedBenefit must be at most 500 characters");
    }
    if (confidence !== null && (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      throw new RecommendationServiceError(400, "INVALID_CONFIDENCE", "confidence must be between 0 and 1");
    }
    if (!Array.isArray(risks) || risks.length > 10 || risks.some((item) => typeof item !== "string" || !item.trim() || item.length > 300)) {
      throw new RecommendationServiceError(400, "INVALID_RISKS", "risks must contain at most 10 short statements");
    }
    if (!["AI", "OPERATOR"].includes(origin)) {
      throw new RecommendationServiceError(400, "INVALID_ORIGIN", "origin must be AI or OPERATOR");
    }
    if (!Array.isArray(evidence) || evidence.length > 30 || evidence.some((item) => typeof item !== "string" || item.length > 200)) {
      throw new RecommendationServiceError(400, "INVALID_EVIDENCE", "Evidence must be a list of at most 30 short reference IDs");
    }
    this.#makeRoom();

    const policy = this.#rateLimiter.policy;
    const recommendation = {
      recommendationId: `rec-${randomUUID()}`,
      actionType,
      origin,
      status: "PENDING_APPROVAL",
      currentValue: {
        capacity: policy.capacity,
        refillPerSecond: policy.refillPerSecond,
      },
      proposedValue: normalizedValue,
      rationale: rationale.trim(),
      expectedBenefit: expectedBenefit.trim()
        ? expectedBenefit.trim().startsWith("Hypothesis:")
          ? expectedBenefit.trim()
          : `Hypothesis: ${expectedBenefit.trim()}`
        : "",
      confidence,
      risks: risks.map((risk) => risk.trim()),
      evidence: [...new Set(evidence)],
      createdAt: this.#clock().toISOString(),
      approvedAt: null,
      rejectedAt: null,
      appliedAt: null,
      reviewedBy: null,
    };
    this.#recommendations.set(recommendation.recommendationId, recommendation);
    this.#events.add({
      eventType: "AI_RECOMMENDATION_CREATED",
      severity: "INFO",
      source: "gateway-recommendations",
      requestId,
      message: "A rate-limit policy recommendation is awaiting approval",
      attributes: {
        recommendationId: recommendation.recommendationId,
        actionType,
        origin,
        currentValue: recommendation.currentValue,
        proposedValue: normalizedValue,
        confidence,
        evidence: recommendation.evidence,
      },
    });
    return structuredClone(recommendation);
  }

  list(limit = 100) {
    const parsed = Number(limit);
    const boundedLimit = Math.min(Math.max(Number.isInteger(parsed) ? parsed : 100, 1), 100);
    return [...this.#recommendations.values()]
      .slice(-boundedLimit)
      .reverse()
      .map((recommendation) => structuredClone(recommendation));
  }

  approve(recommendationId, reviewer = "operator", requestId) {
    const recommendation = this.#getPending(recommendationId);
    this.#validatePolicy(recommendation.proposedValue);
    const approvedBy = this.#reviewer(reviewer);
    recommendation.status = "APPROVED";
    recommendation.approvedAt = this.#clock().toISOString();
    recommendation.reviewedBy = approvedBy;
    this.#events.add({
      eventType: "AI_RECOMMENDATION_APPROVED",
      severity: "INFO",
      source: "gateway-recommendations",
      requestId,
      message: "A rate-limit policy recommendation was approved",
      attributes: { recommendationId, actionType: recommendation.actionType, reviewedBy: recommendation.reviewedBy },
    });
    return structuredClone(recommendation);
  }

  reject(recommendationId, reviewer = "operator", requestId) {
    const recommendation = this.#getPending(recommendationId);
    const rejectedBy = this.#reviewer(reviewer);
    recommendation.status = "REJECTED";
    recommendation.rejectedAt = this.#clock().toISOString();
    recommendation.reviewedBy = rejectedBy;
    this.#events.add({
      eventType: "AI_RECOMMENDATION_REJECTED",
      severity: "INFO",
      source: "gateway-recommendations",
      requestId,
      message: "A rate-limit policy recommendation was rejected",
      attributes: { recommendationId, actionType: recommendation.actionType, reviewedBy: recommendation.reviewedBy },
    });
    return structuredClone(recommendation);
  }

  apply(recommendationId, requestId) {
    const recommendation = this.#recommendations.get(recommendationId);
    if (!recommendation) {
      throw new RecommendationServiceError(404, "RECOMMENDATION_NOT_FOUND", `Recommendation not found: ${recommendationId}`);
    }
    if (recommendation.status !== "APPROVED") {
      throw new RecommendationServiceError(409, "APPROVAL_REQUIRED", "Only approved recommendations can be applied");
    }
    const proposedValue = this.#validatePolicy(recommendation.proposedValue);
    const currentValue = this.#rateLimiter.policy;
    if (
      currentValue.capacity !== recommendation.currentValue.capacity ||
      currentValue.refillPerSecond !== recommendation.currentValue.refillPerSecond
    ) {
      throw new RecommendationServiceError(
        409,
        "STALE_RECOMMENDATION",
        "The active rate-limit policy changed after this recommendation was created",
      );
    }
    const appliedPolicy = this.#rateLimiter.updatePolicy(proposedValue);
    recommendation.status = "APPLIED";
    recommendation.appliedAt = this.#clock().toISOString();
    recommendation.appliedValue = {
      capacity: appliedPolicy.capacity,
      refillPerSecond: appliedPolicy.refillPerSecond,
    };
    this.#events.add({
      eventType: "CONFIG_CHANGE_APPLIED",
      severity: "INFO",
      source: "gateway-recommendations",
      requestId,
      message: "An approved rate-limit policy recommendation was applied",
      attributes: {
        recommendationId,
        actionType: recommendation.actionType,
        previousValue: { capacity: currentValue.capacity, refillPerSecond: currentValue.refillPerSecond },
        appliedValue: recommendation.appliedValue,
        reviewedBy: recommendation.reviewedBy,
      },
    });
    return structuredClone(recommendation);
  }

  #getPending(recommendationId) {
    const recommendation = this.#recommendations.get(recommendationId);
    if (!recommendation) {
      throw new RecommendationServiceError(404, "RECOMMENDATION_NOT_FOUND", `Recommendation not found: ${recommendationId}`);
    }
    if (recommendation.status !== "PENDING_APPROVAL") {
      throw new RecommendationServiceError(409, "INVALID_RECOMMENDATION_STATE", `Recommendation is ${recommendation.status}`);
    }
    return recommendation;
  }

  #reviewer(value) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > 80) {
      throw new RecommendationServiceError(400, "INVALID_REVIEWER", "Reviewer must be 1 to 80 characters");
    }
    return value.trim();
  }

  #validatePolicy(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new RecommendationServiceError(400, "INVALID_POLICY", "proposedValue must contain capacity and refillPerSecond");
    }
    const keys = Object.keys(value).sort();
    if (keys.length !== 2 || keys[0] !== "capacity" || keys[1] !== "refillPerSecond") {
      throw new RecommendationServiceError(400, "INVALID_POLICY", "Only capacity and refillPerSecond can be changed");
    }
    if (!Number.isInteger(value.capacity) || value.capacity < 1 || value.capacity > 1_000_000) {
      throw new RecommendationServiceError(400, "INVALID_POLICY", "capacity must be an integer between 1 and 1000000");
    }
    if (typeof value.refillPerSecond !== "number" || !Number.isFinite(value.refillPerSecond) || value.refillPerSecond < 0.001 || value.refillPerSecond > 10_000) {
      throw new RecommendationServiceError(400, "INVALID_POLICY", "refillPerSecond must be between 0.001 and 10000");
    }
    return { capacity: value.capacity, refillPerSecond: value.refillPerSecond };
  }

  #makeRoom() {
    if (this.#recommendations.size < MAX_RECOMMENDATIONS) return;
    for (const [recommendationId, recommendation] of this.#recommendations) {
      if (["APPLIED", "REJECTED"].includes(recommendation.status)) {
        this.#recommendations.delete(recommendationId);
        if (this.#recommendations.size < MAX_RECOMMENDATIONS) return;
      }
    }
    throw new RecommendationServiceError(503, "RECOMMENDATION_CAPACITY", "Recommendation history is full of pending items");
  }
}

export function sendRecommendationError(error, req, res, next) {
  if (!(error instanceof RecommendationServiceError)) return next(error);
  return res.status(error.status).json(
    errorEnvelope({
      status: error.status,
      code: error.code,
      message: error.message,
      path: req.originalUrl,
      requestId: req.requestId,
    }),
  );
}
