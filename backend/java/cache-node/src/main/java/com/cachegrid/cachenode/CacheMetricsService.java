package com.cachegrid.cachenode;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class CacheMetricsService {
    private static final int MAX_LATENCY_SAMPLES = 1_000;
    private final long startedAt = System.currentTimeMillis();
    private final ArrayDeque<Double> latencies = new ArrayDeque<>();
    private long requests;
    private long hits;
    private long misses;
    private long errors;
    private long evictions;
    private long expirations;
    private long puts;
    private long gets;
    private long deletes;
    private final Map<String, Map<String, Long>> breakdown = Map.of(
            "put", counters("stored", "error"),
            "get", counters("hit", "miss", "error"),
            "delete", counters("deleted", "miss", "error"));

    private static Map<String, Long> counters(String... keys) {
        var result = new java.util.LinkedHashMap<String, Long>();
        for (String key : keys) result.put(key, 0L);
        return result;
    }

    public synchronized void recordRequest(String operation, String result, double durationMs) {
        requests++;
        if (result.equals("error")) errors++;
        switch (operation) {
            case "put" -> puts++;
            case "get" -> {
                gets++;
                if (result.equals("hit")) hits++;
                if (result.equals("miss")) misses++;
            }
            case "delete" -> deletes++;
            default -> { }
        }
        Map<String, Long> operationCounters = breakdown.get(operation);
        if (operationCounters != null && operationCounters.containsKey(result)) {
            operationCounters.put(result, operationCounters.get(result) + 1);
        }
        if (Double.isFinite(durationMs)) {
            latencies.addLast(durationMs);
            while (latencies.size() > MAX_LATENCY_SAMPLES) latencies.removeFirst();
        }
    }

    public synchronized void recordEviction() { evictions++; }
    public synchronized void recordExpiration() { expirations++; }

    public synchronized Map<String, Object> snapshot(int entries) {
        double lookups = hits + misses;
        double elapsedSeconds = Math.max(1, (System.currentTimeMillis() - startedAt) / 1000.0);
        List<Double> sorted = new ArrayList<>(latencies);
        sorted.sort(Comparator.naturalOrder());
        Map<String, Object> latency = Map.of(
                "samples", sorted.size(),
                "avgMs", average(sorted),
                "p50Ms", percentile(sorted, 50),
                "p95Ms", percentile(sorted, 95),
                "p99Ms", percentile(sorted, 99));
        Map<String, Object> requestBreakdown = Map.of(
                "put", Map.copyOf(breakdown.get("put")),
                "get", Map.copyOf(breakdown.get("get")),
                "delete", Map.copyOf(breakdown.get("delete")));
        return Map.ofEntries(
                Map.entry("requestsTotal", requests), Map.entry("hitsTotal", hits),
                Map.entry("missesTotal", misses), Map.entry("errorsTotal", errors),
                Map.entry("evictionsTotal", evictions), Map.entry("expirationsTotal", expirations),
                Map.entry("putsTotal", puts), Map.entry("getsTotal", gets),
                Map.entry("deletesTotal", deletes), Map.entry("requestsPerSecond", requests / elapsedSeconds),
                Map.entry("hitRate", lookups == 0 ? 0 : round(hits * 100 / lookups)),
                Map.entry("missRate", lookups == 0 ? 0 : round(misses * 100 / lookups)),
                Map.entry("errorRate", requests == 0 ? 0 : round(errors * 100.0 / requests)),
                Map.entry("entries", entries),
                Map.entry("uptimeSeconds", Math.round((System.currentTimeMillis() - startedAt) / 1000.0)),
                Map.entry("latency", latency), Map.entry("requestsByOperation", requestBreakdown));
    }

    private static double average(List<Double> values) {
        return values.isEmpty() ? 0 : round(values.stream().mapToDouble(Double::doubleValue).average().orElse(0));
    }

    private static double percentile(List<Double> values, int percentile) {
        if (values.isEmpty()) return 0;
        int index = (int) Math.ceil(percentile / 100.0 * values.size()) - 1;
        return round(values.get(Math.max(0, Math.min(index, values.size() - 1))));
    }

    private static double round(double value) { return Math.round(value * 100.0) / 100.0; }
}
