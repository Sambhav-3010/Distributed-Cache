package com.cachegrid.gateway;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class GatewayRequestMetrics {
    private static final int SAMPLE_LIMIT = 1_000;
    private final ArrayDeque<Double> latencySamples = new ArrayDeque<>();
    private long requests;
    private long errors;
    private long allowed;
    private long rejected;
    private final Map<String, RouteCounters> routes = new LinkedHashMap<>();
    private final Map<String, Map<String, Long>> byOperation = new LinkedHashMap<>();

    public synchronized void record(double durationMs, boolean success) {
        requests++;
        if (!success) errors++;
        latencySamples.addLast(durationMs);
        while (latencySamples.size() > SAMPLE_LIMIT) latencySamples.removeFirst();
    }

    public synchronized void recordRequest(String operation, String result, double durationMs) {
        boolean success = !"error".equals(result);
        record(durationMs, success);
        Map<String, Long> outcomes = byOperation.computeIfAbsent(operation, ignored -> new LinkedHashMap<>());
        outcomes.merge(result, 1L, Long::sum);
    }

    public synchronized void recordRoute(String nodeId, boolean success, double durationMs) {
        RouteCounters route = routes.computeIfAbsent(nodeId, ignored -> new RouteCounters());
        route.total++;
        if (success) route.success++;
        else route.failure++;
        route.samples.addLast(durationMs);
        while (route.samples.size() > 500) route.samples.removeFirst();
    }

    public synchronized void recordRateLimit(boolean isAllowed) {
        if (isAllowed) {
            allowed++;
        } else {
            rejected++;
            requests++;
            errors++;
        }
    }

    public synchronized Map<String, Object> snapshot() {
        List<Double> sorted = new ArrayList<>(latencySamples);
        sorted.sort(Comparator.naturalOrder());
        double average = sorted.stream().mapToDouble(Double::doubleValue).average().orElse(0);
        double p95 = sorted.isEmpty() ? 0 : sorted.get((int) Math.ceil(sorted.size() * 0.95) - 1);
        Map<String, Object> routesByNode = new LinkedHashMap<>();
        routes.forEach((nodeId, route) -> {
            List<Double> routeSorted = new ArrayList<>(route.samples);
            routeSorted.sort(Comparator.naturalOrder());
            double routeAverage = routeSorted.stream().mapToDouble(Double::doubleValue).average().orElse(0);
            double routeP95 = routeSorted.isEmpty() ? 0
                    : routeSorted.get((int) Math.ceil(routeSorted.size() * 0.95) - 1);
            routesByNode.put(nodeId, Map.of("nodeId", nodeId, "total", route.total,
                    "success", route.success, "failure", route.failure,
                    "latency", Map.of("avgMs", round(routeAverage), "p95Ms", round(routeP95))));
        });
        return Map.of("requestsTotal", requests, "errorsTotal", errors,
                "rateLimitRejectedTotal", rejected, "rateLimitAllowedTotal", allowed,
                "latency", Map.of("samples", sorted.size(), "avgMs", round(average), "p95Ms", round(p95)),
                "routesByNode", routesByNode, "requestsByOperation", copyOperations());
    }

    private Map<String, Map<String, Long>> copyOperations() {
        Map<String, Map<String, Long>> copy = new LinkedHashMap<>();
        byOperation.forEach((operation, counts) -> copy.put(operation, Map.copyOf(counts)));
        return Map.copyOf(copy);
    }

    private static final class RouteCounters {
        private long total;
        private long success;
        private long failure;
        private final ArrayDeque<Double> samples = new ArrayDeque<>();
    }

    private static double round(double value) { return Math.round(value * 100.0) / 100.0; }
}
