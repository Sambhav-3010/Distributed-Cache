function integerFromEnv(name, fallback) {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function policyFromEnv() {
  const policy = String(process.env.CACHE_EVICTION_POLICY ?? "LRU").toUpperCase();
  return policy === "LFU" ? "LFU" : "LRU";
}

export const config = {
  port: integerFromEnv("PORT", 8000),
  nodeId: process.env.CACHE_NODE_ID ?? "node-1",
  capacity: integerFromEnv("CACHE_CAPACITY", 10000),
  defaultTtlSeconds: integerFromEnv("CACHE_DEFAULT_TTL_SECONDS", 300),
  evictionPolicy: policyFromEnv(),
  persistencePath: process.env.CACHE_PERSISTENCE_PATH ?? null,
  cleanupIntervalMs: integerFromEnv("CACHE_CLEANUP_INTERVAL_MS", 60000),
  eventLimit: integerFromEnv("EVENT_HISTORY_LIMIT", 500),
  alertIntervalMs: integerFromEnv("ALERT_INTERVAL_MS", 10000),
  alertThresholds: {
    minSamples: integerFromEnv("ALERT_MIN_SAMPLES", 20),
    minHitRatePercent: integerFromEnv("ALERT_MIN_HIT_RATE_PERCENT", 50),
    maxP95LatencyMs: integerFromEnv("ALERT_MAX_P95_LATENCY_MS", 100),
    sustainedSamples: integerFromEnv("ALERT_SUSTAINED_SAMPLES", 3),
    evictionSpikeCount: integerFromEnv("ALERT_EVICTION_SPIKE_COUNT", 50),
    rateLimitRejectionSpikeCount: integerFromEnv(
      "ALERT_RATE_LIMIT_REJECTION_SPIKE_COUNT",
      20,
    ),
  },
};
