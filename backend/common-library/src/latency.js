export function percentile(sortedValues, percentileValue) {
  if (sortedValues.length === 0) {
    return 0;
  }
  const index = Math.ceil((percentileValue / 100) * sortedValues.length) - 1;
  return sortedValues[Math.min(Math.max(index, 0), sortedValues.length - 1)];
}

export function summarizeLatencies(values) {
  if (values.length === 0) {
    return { samples: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0 };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const total = sorted.reduce((sum, value) => sum + value, 0);

  return {
    samples: sorted.length,
    avgMs: round(total / sorted.length),
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    p99Ms: round(percentile(sorted, 99)),
  };
}

export function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function deriveMetricRates({
  requestsTotal = 0,
  hitsTotal = 0,
  missesTotal = 0,
  errorsTotal = 0,
} = {}) {
  const lookups = hitsTotal + missesTotal;

  return {
    hitRate: lookups === 0 ? 0 : round((hitsTotal / lookups) * 100),
    missRate: lookups === 0 ? 0 : round((missesTotal / lookups) * 100),
    errorRate:
      requestsTotal === 0 ? 0 : round((errorsTotal / requestsTotal) * 100),
  };
}
