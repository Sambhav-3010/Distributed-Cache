import { deriveMetricRates, round } from "./latency.js";

const DEFAULT_THRESHOLDS = Object.freeze({
  minSamples: 20,
  minHitRatePercent: 50,
  maxP95LatencyMs: 100,
  sustainedSamples: 3,
  evictionSpikeCount: 50,
  rateLimitRejectionSpikeCount: 20,
});

function positiveInteger(value, fallback, minimum = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum
    ? Math.floor(parsed)
    : fallback;
}

function percentage(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100
    ? parsed
    : fallback;
}

function delta(current, previous) {
  const currentValue = Number(current) || 0;
  const previousValue = Number(previous) || 0;
  return Math.max(0, currentValue - previousValue);
}

export class DeterministicAlertEvaluator {
  #thresholds;
  #breachCounts = new Map();
  #activeRules = new Map();

  constructor({ thresholds = {} } = {}) {
    this.#thresholds = {
      minSamples: positiveInteger(
        thresholds.minSamples,
        DEFAULT_THRESHOLDS.minSamples,
      ),
      minHitRatePercent: percentage(
        thresholds.minHitRatePercent,
        DEFAULT_THRESHOLDS.minHitRatePercent,
      ),
      maxP95LatencyMs: positiveInteger(
        thresholds.maxP95LatencyMs,
        DEFAULT_THRESHOLDS.maxP95LatencyMs,
      ),
      sustainedSamples: positiveInteger(
        thresholds.sustainedSamples,
        DEFAULT_THRESHOLDS.sustainedSamples,
      ),
      evictionSpikeCount: positiveInteger(
        thresholds.evictionSpikeCount,
        DEFAULT_THRESHOLDS.evictionSpikeCount,
      ),
      rateLimitRejectionSpikeCount: positiveInteger(
        thresholds.rateLimitRejectionSpikeCount,
        DEFAULT_THRESHOLDS.rateLimitRejectionSpikeCount,
      ),
    };
  }

  get thresholds() {
    return { ...this.#thresholds };
  }

  evaluate({ metrics = {}, previousMetrics = {}, nodes = [] } = {}) {
    const alerts = [];
    const rates = deriveMetricRates(metrics);
    const lookups = (metrics.hitsTotal ?? 0) + (metrics.missesTotal ?? 0);

    this.#sustained({
      alerts,
      key: "hit-rate-low",
      breach:
        lookups >= this.#thresholds.minSamples &&
        rates.hitRate < this.#thresholds.minHitRatePercent,
      create: () => ({
        ruleId: "hit-rate-low",
        severity: "WARN",
        message: "Cache hit rate is below the configured threshold",
        attributes: {
          observed: rates.hitRate,
          threshold: this.#thresholds.minHitRatePercent,
          samples: lookups,
        },
      }),
    });

    this.#sustained({
      alerts,
      key: "p95-latency-high",
      breach:
        (metrics.latency?.samples ?? 0) >= this.#thresholds.minSamples &&
        (metrics.latency?.p95Ms ?? 0) > this.#thresholds.maxP95LatencyMs,
      create: () => ({
        ruleId: "p95-latency-high",
        severity: "WARN",
        message: "P95 operation latency is above the configured threshold",
        attributes: {
          observed: round(metrics.latency?.p95Ms ?? 0),
          threshold: this.#thresholds.maxP95LatencyMs,
          samples: metrics.latency?.samples ?? 0,
        },
      }),
    });

    const evictionDelta = delta(
      metrics.evictionsTotal,
      previousMetrics.evictionsTotal,
    );
    this.#transition(alerts, "eviction-spike", evictionDelta >= this.#thresholds.evictionSpikeCount, () => ({
      ruleId: "eviction-spike",
      severity: "WARN",
      message: "Cache evictions spiked above the configured threshold",
      attributes: {
        observed: evictionDelta,
        threshold: this.#thresholds.evictionSpikeCount,
      },
    }));

    const rateLimitRejectedDelta = delta(
      metrics.rateLimitRejectedTotal,
      previousMetrics.rateLimitRejectedTotal,
    );
    this.#transition(
      alerts,
      "rate-limit-rejection-spike",
      rateLimitRejectedDelta >=
        this.#thresholds.rateLimitRejectionSpikeCount,
      () => ({
        ruleId: "rate-limit-rejection-spike",
        severity: "WARN",
        message: "Rate-limit rejections spiked above the configured threshold",
        attributes: {
          observed: rateLimitRejectedDelta,
          threshold: this.#thresholds.rateLimitRejectionSpikeCount,
        },
      }),
    );

    for (const node of nodes) {
      if (!node?.nodeId) {
        continue;
      }
      this.#transition(
        alerts,
        `node-down:${node.nodeId}`,
        node.status === "DOWN",
        () => ({
          ruleId: "node-down",
          severity: "ERROR",
          message: `Node ${node.nodeId} is down`,
          attributes: {
            nodeId: node.nodeId,
            status: node.status,
            consecutiveFailures: node.consecutiveFailures ?? 0,
          },
        }),
      );
    }

    return alerts;
  }

  #sustained({ alerts, key, breach, create }) {
    const count = breach ? (this.#breachCounts.get(key) ?? 0) + 1 : 0;
    this.#breachCounts.set(key, count);

    this.#transition(
      alerts,
      key,
      breach && count >= this.#thresholds.sustainedSamples,
      create,
    );
  }

  #transition(alerts, key, condition, create) {
    const wasActive = this.#activeRules.get(key) === true;
    if (condition && !wasActive) {
      this.#activeRules.set(key, true);
      alerts.push({ ...create(), consecutiveBreaches: this.#breachCounts.get(key) ?? 0 });
    } else if (!condition && wasActive) {
      this.#activeRules.set(key, false);
    }
  }
}
