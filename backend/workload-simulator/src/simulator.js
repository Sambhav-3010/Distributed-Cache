import { performance } from "node:perf_hooks";
import { CacheService } from "../../cache-node/src/services/cache.service.js";

export const WORKLOAD_SCENARIOS = Object.freeze([
  "hot-set",
  "uniform",
  "high-cardinality",
]);

function createRandom(seed) {
  let state = seed >>> 0;

  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function* createTrace({ scenario, requests, workingSetSize, seed }) {
  const random = createRandom(seed);
  const hotSetSize = Math.max(1, Math.floor(workingSetSize * 0.2));
  const coldSetSize = workingSetSize - hotSetSize;

  for (let index = 0; index < requests; index += 1) {
    if (scenario === "hot-set") {
      if (random() < 0.8) {
        yield `key-${Math.floor(random() * hotSetSize)}`;
      } else {
        yield `key-${hotSetSize + Math.floor(random() * coldSetSize)}`;
      }
    } else if (scenario === "high-cardinality" && random() < 0.6) {
      yield `unique-${index}`;
    } else {
      yield `key-${Math.floor(random() * workingSetSize)}`;
    }
  }
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentile(sortedValues, percentileValue) {
  if (sortedValues.length === 0) return 0;
  const index = Math.ceil((percentileValue / 100) * sortedValues.length) - 1;
  return sortedValues[Math.max(0, index)];
}

function simulatePolicy({ scenario, requests, capacity, workingSetSize, seed, policy }) {
  let now = 0;
  let evictions = 0;
  let hits = 0;
  let misses = 0;
  const latencies = new Array(requests);
  const cache = new CacheService({
    capacity,
    defaultTtlSeconds: 0,
    evictionPolicy: policy,
    clock: () => now,
    onEviction: () => { evictions += 1; },
  });

  let index = 0;
  const startedAt = performance.now();
  for (const key of createTrace({ scenario, requests, workingSetSize, seed })) {
    now = index + 1;
    const requestStartedAt = performance.now();
    const entry = cache.get(key);
    if (entry) {
      hits += 1;
    } else {
      misses += 1;
      // Model a cache-aside application populating the cache after a miss.
      cache.put(key, key, 0);
    }
    latencies[index] = performance.now() - requestStartedAt;
    index += 1;
  }
  const elapsedMs = performance.now() - startedAt;
  latencies.sort((left, right) => left - right);

  return {
    policy,
    requests,
    hits,
    misses,
    hitRatePercent: round(requests === 0 ? 0 : (hits / requests) * 100),
    evictions,
    entries: cache.size(),
    elapsedMs: round(elapsedMs),
    requestsPerSecond: round(elapsedMs === 0 ? 0 : (requests * 1000) / elapsedMs),
    latencyMs: {
      p50: round(percentile(latencies, 50), 4),
      p95: round(percentile(latencies, 95), 4),
    },
  };
}

export function comparePolicies({
  scenario = "hot-set",
  requests = 50_000,
  capacity = 100,
  workingSetSize = Math.min(capacity * 10, 1_000_000),
  seed = 42,
} = {}) {
  if (!WORKLOAD_SCENARIOS.includes(scenario)) {
    throw new Error(`scenario must be one of: ${WORKLOAD_SCENARIOS.join(", ")}`);
  }
  if (!Number.isInteger(requests) || requests < 1 || requests > 1_000_000) {
    throw new Error("requests must be an integer between 1 and 1000000");
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1_000_000) {
    throw new Error("capacity must be an integer between 1 and 1000000");
  }
  if (
    !Number.isInteger(workingSetSize) ||
    workingSetSize < (scenario === "hot-set" ? 2 : 1) ||
    workingSetSize > 1_000_000
  ) {
    throw new Error(
      `workingSetSize must be an integer between ${scenario === "hot-set" ? 2 : 1} and 1000000`,
    );
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4_294_967_295) {
    throw new Error("seed must be an integer between 0 and 4294967295");
  }

  return {
    scenario,
    seed,
    requests,
    capacity,
    workingSetSize,
    model: "GET trace; cache-aside fill after misses; TTL disabled; no concurrency",
    results: ["LRU", "LFU"].map((policy) =>
      simulatePolicy({ scenario, requests, capacity, workingSetSize, seed, policy }),
    ),
  };
}
