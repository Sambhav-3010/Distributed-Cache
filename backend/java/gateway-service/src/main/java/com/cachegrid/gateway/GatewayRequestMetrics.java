package com.cachegrid.gateway;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

@Service
public class GatewayRequestMetrics {
    private static final int SAMPLE_LIMIT = 1_000;
    private final ArrayDeque<Double> latencySamples = new ArrayDeque<>();
    private long requests;
    private long errors;

    public synchronized void record(double durationMs, boolean success) {
        requests++;
        if (!success) errors++;
        latencySamples.addLast(durationMs);
        while (latencySamples.size() > SAMPLE_LIMIT) latencySamples.removeFirst();
    }

    public synchronized Map<String, Object> snapshot() {
        List<Double> sorted = new ArrayList<>(latencySamples);
        sorted.sort(Comparator.naturalOrder());
        double average = sorted.stream().mapToDouble(Double::doubleValue).average().orElse(0);
        double p95 = sorted.isEmpty() ? 0 : sorted.get((int) Math.ceil(sorted.size() * 0.95) - 1);
        return Map.of("requestsTotal", requests, "errorsTotal", errors,
                "rateLimitRejectedTotal", 0,
                "latency", Map.of("avgMs", round(average), "p95Ms", round(p95)),
                "routesByNode", Map.of());
    }

    private static double round(double value) { return Math.round(value * 100.0) / 100.0; }
}
