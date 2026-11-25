import { DeterministicAlertEvaluator } from "@cachegrid/common/alerts";
import { createApp } from "./app.js";
import { config } from "./config.js";

const app = createApp({ config });
const alertEvaluator = new DeterministicAlertEvaluator({
  thresholds: config.alertThresholds,
});
let previousMetrics = null;

const server = app.listen(config.port, () => {
  console.log(
    `Cache Node ${config.nodeId} is running on http://localhost:${config.port} ` +
      `(policy=${config.evictionPolicy}, capacity=${config.capacity})`,
  );
});

const cleanupTimer = setInterval(() => {
  const removed = app.locals.cacheService?.cleanupExpired() ?? 0;
  if (removed > 0) {
    console.log(`Expired ${removed} cache ${removed === 1 ? "entry" : "entries"}`);
  }
}, config.cleanupIntervalMs);
cleanupTimer.unref();

const alertTimer = setInterval(() => {
  const currentMetrics = app.locals.metrics.snapshot({
    entries: app.locals.cacheService.size(),
  });
  const alerts = alertEvaluator.evaluate({
    metrics: currentMetrics,
    previousMetrics: previousMetrics ?? {},
    nodes: [{ nodeId: config.nodeId, status: "UP" }],
  });

  for (const alert of alerts) {
    app.locals.events.add({
      eventType: "ANOMALY_DETECTED",
      severity: alert.severity,
      source: "deterministic-alerts",
      nodeId: config.nodeId,
      message: alert.message,
      attributes: {
        ...alert.attributes,
        ruleId: alert.ruleId,
        consecutiveBreaches: alert.consecutiveBreaches,
      },
    });
  }

  previousMetrics = currentMetrics;
}, config.alertIntervalMs);
alertTimer.unref();

function shutdown(signal) {
  console.log(`${signal} received, shutting down Cache Node`);
  clearInterval(cleanupTimer);
  clearInterval(alertTimer);
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
