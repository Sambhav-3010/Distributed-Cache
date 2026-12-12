import { Router } from "express";
import { errorEnvelope } from "@cachegrid/common/errors";
import { sendRecommendationError } from "../services/recommendation.service.js";

function handleRecommendation(req, res, next, operation, status = 200) {
  try {
    return res.status(status).json({ ...operation(), requestId: req.requestId });
  } catch (error) {
    return sendRecommendationError(error, req, res, next);
  }
}

export function createClusterRouter({
  monitoring,
  rateLimiter,
  recommendations,
  eventStreamPollMs = 2000,
}) {
  const router = Router();

  router.get("/cluster/status", (_req, res) => {
    res.json(monitoring.getClusterStatus());
  });

  router.get("/cluster/nodes", (_req, res) => {
    res.json({ nodes: monitoring.getClusterStatus().nodes });
  });

  router.get("/cluster/metrics", (_req, res) => {
    res.json(monitoring.getClusterMetrics());
  });

  router.get("/cluster/replication", (_req, res) => {
    res.json(monitoring.getReplicationStatus());
  });

  router.get("/cluster/events", async (req, res) => {
    res.json(
      await monitoring.getEvents({
        limit: req.query.limit,
        severity: req.query.severity,
        type: req.query.type,
        nodeId: req.query.nodeId,
      }),
    );
  });

  router.get("/cluster/events/stream", (req, res) => {
    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache, no-transform");
    res.setHeader("connection", "keep-alive");
    res.flushHeaders();
    res.write(`retry: 3000\n\n`);

    const seen = new Set();
    let closed = false;
    const filters = {
      limit: req.query.limit,
      severity: req.query.severity,
      type: req.query.type,
      nodeId: req.query.nodeId,
    };

    async function flushEvents() {
      if (closed) {
        return;
      }
      try {
        const response = await monitoring.getEvents(filters);
        if (closed) {
          return;
        }
        const unseen = response.events
          .filter((event) => !seen.has(event.eventId))
          .reverse();
        for (const event of unseen) {
          seen.add(event.eventId);
          res.write(`id: ${event.eventId}\ndata: ${JSON.stringify(event)}\n\n`);
        }
        if (seen.size > 2000) {
          let excess = seen.size - 2000;
          for (const eventId of seen) {
            seen.delete(eventId);
            excess -= 1;
            if (excess <= 0) {
              break;
            }
          }
        }
      } catch {
        if (closed) {
          return;
        }
        res.write(
          `event: stream-error\ndata: ${JSON.stringify({
            message: "Failed to refresh cluster events",
          })}\n\n`,
        );
      }
    }

    void flushEvents();
    const pollTimer = setInterval(() => {
      void flushEvents();
    }, eventStreamPollMs);
    pollTimer.unref();

    const heartbeat = setInterval(() => {
      res.write(`: keepalive\n\n`);
    }, 15000);
    heartbeat.unref();

    req.on("close", () => {
      closed = true;
      clearInterval(pollTimer);
      clearInterval(heartbeat);
      res.end();
    });
  });

  router.get("/ai/evidence", async (req, res, next) => {
    try {
      res.json(
        await monitoring.getEvidencePackage({
          investigationId: req.query.investigationId,
          from: req.query.from,
          to: req.query.to,
          limit: req.query.limit,
        }),
      );
    } catch (error) {
      next(error);
    }
  });

  router.get("/nodes/:nodeId/metrics", (req, res) => {
    const node = monitoring.getNodeMetrics(req.params.nodeId);
    if (!node) {
      return res.status(404).json(
        errorEnvelope({
          status: 404,
          code: "NODE_NOT_FOUND",
          message: `Node not found: ${req.params.nodeId}`,
          path: req.originalUrl,
          requestId: req.requestId,
        }),
      );
    }
    return res.json(node);
  });

  router.get("/nodes/:nodeId/health", (req, res) => {
    const health = monitoring.getNodeHealth(req.params.nodeId);
    if (!health) {
      return res.status(404).json(
        errorEnvelope({
          status: 404,
          code: "NODE_NOT_FOUND",
          message: `Node not found: ${req.params.nodeId}`,
          path: req.originalUrl,
          requestId: req.requestId,
        }),
      );
    }
    return res.json(health);
  });

  router.get("/rate-limits/status", (_req, res) => {
    res.json(rateLimiter.snapshot());
  });

  router.get("/rate-limits/metrics", (_req, res) => {
    res.json(monitoring.getRateLimitMetrics());
  });

  router.put("/rate-limits/policies/:policyId", (req, res) => {
    if (req.params.policyId !== "default") {
      return res.status(404).json(
        errorEnvelope({
          status: 404,
          code: "POLICY_NOT_FOUND",
          message: `Policy not found: ${req.params.policyId}`,
          path: req.originalUrl,
          requestId: req.requestId,
        }),
      );
    }

    const capacity = Number(req.body?.capacity);
    const refillPerSecond = Number(req.body?.refillPerSecond);
    if (
      (req.body?.capacity !== undefined && (!Number.isFinite(capacity) || capacity < 1)) ||
      (req.body?.refillPerSecond !== undefined &&
        (!Number.isFinite(refillPerSecond) || refillPerSecond <= 0))
    ) {
      return res.status(400).json(
        errorEnvelope({
          status: 400,
          code: "INVALID_POLICY",
          message:
            "capacity must be >= 1 and refillPerSecond must be a positive number",
          path: req.originalUrl,
          requestId: req.requestId,
        }),
      );
    }

    return res.json({
      policy: rateLimiter.updatePolicy({
        capacity: req.body?.capacity,
        refillPerSecond: req.body?.refillPerSecond,
      }),
      requestId: req.requestId,
    });
  });

  router.get("/recommendations", (req, res) => {
    res.json({ recommendations: recommendations.list(req.query.limit), requestId: req.requestId });
  });

  router.post("/recommendations", (req, res, next) =>
    handleRecommendation(
      req,
      res,
      next,
      () => recommendations.create(req.body ?? {}, req.requestId),
      201,
    ),
  );

  router.post("/recommendations/:recommendationId/approve", (req, res, next) =>
    handleRecommendation(req, res, next, () => recommendations.approve(
      req.params.recommendationId,
      req.body?.reviewer ?? "operator",
      req.requestId,
    )),
  );

  router.post("/recommendations/:recommendationId/reject", (req, res, next) =>
    handleRecommendation(req, res, next, () => recommendations.reject(
      req.params.recommendationId,
      req.body?.reviewer ?? "operator",
      req.requestId,
    )),
  );

  router.post("/recommendations/:recommendationId/apply", (req, res, next) =>
    handleRecommendation(req, res, next, () => recommendations.apply(
      req.params.recommendationId,
      req.requestId,
    )),
  );

  return router;
}
