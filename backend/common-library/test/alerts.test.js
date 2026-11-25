import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DeterministicAlertEvaluator } from "../src/alerts.js";
import { deriveMetricRates, summarizeLatencies } from "../src/latency.js";

describe("derived metrics", () => {
  test("handles zero denominators and computes rates", () => {
    assert.deepEqual(deriveMetricRates(), {
      hitRate: 0,
      missRate: 0,
      errorRate: 0,
    });

    const rates = deriveMetricRates({
      requestsTotal: 10,
      hitsTotal: 6,
      missesTotal: 4,
      errorsTotal: 1,
    });

    assert.equal(rates.hitRate, 60);
    assert.equal(rates.missRate, 40);
    assert.equal(rates.errorRate, 10);
  });

  test("summarizes latency percentiles", () => {
    const summary = summarizeLatencies([1, 2, 3, 4, 100]);

    assert.equal(summary.samples, 5);
    assert.equal(summary.avgMs, 22);
    assert.equal(summary.p50Ms, 3);
    assert.equal(summary.p95Ms, 100);
  });
});

describe("DeterministicAlertEvaluator", () => {
  test("requires sustained low hit rate before firing once", () => {
    const evaluator = new DeterministicAlertEvaluator({
      thresholds: {
        minSamples: 4,
        minHitRatePercent: 50,
        sustainedSamples: 2,
      },
    });
    const metrics = { hitsTotal: 1, missesTotal: 3 };

    assert.deepEqual(
      evaluator.evaluate({ metrics, previousMetrics: {}, nodes: [] }),
      [],
    );

    const alerts = evaluator.evaluate({
      metrics,
      previousMetrics: metrics,
      nodes: [],
    });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, "hit-rate-low");
    assert.equal(alerts[0].consecutiveBreaches, 2);

    assert.deepEqual(
      evaluator.evaluate({ metrics, previousMetrics: metrics, nodes: [] }),
      [],
    );
  });

  test("fires latency, eviction and rate-limit alerts", () => {
    const evaluator = new DeterministicAlertEvaluator({
      thresholds: {
        minSamples: 2,
        sustainedSamples: 1,
        maxP95LatencyMs: 100,
        evictionSpikeCount: 10,
        rateLimitRejectionSpikeCount: 5,
      },
    });
    const metrics = {
      latency: { samples: 10, p95Ms: 250 },
      evictionsTotal: 12,
      rateLimitRejectedTotal: 6,
    };
    const alerts = evaluator.evaluate({
      metrics,
      previousMetrics: { evictionsTotal: 1, rateLimitRejectedTotal: 0 },
      nodes: [],
    });

    assert.deepEqual(
      alerts.map((alert) => alert.ruleId).sort(),
      ["eviction-spike", "p95-latency-high", "rate-limit-rejection-spike"],
    );
  });

  test("fires node-down once per transition", () => {
    const evaluator = new DeterministicAlertEvaluator();
    const down = [{ nodeId: "node-2", status: "DOWN" }];

    const first = evaluator.evaluate({ nodes: down });
    assert.equal(first.length, 1);
    assert.equal(first[0].ruleId, "node-down");

    assert.deepEqual(evaluator.evaluate({ nodes: down }), []);

    evaluator.evaluate({ nodes: [{ nodeId: "node-2", status: "UP" }] });
    assert.equal(evaluator.evaluate({ nodes: down }).length, 1);
  });
});
