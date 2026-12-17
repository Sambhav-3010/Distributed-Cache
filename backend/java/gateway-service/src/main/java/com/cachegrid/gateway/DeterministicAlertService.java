package com.cachegrid.gateway;

import com.cachegrid.common.EventStore;
import java.util.HashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class DeterministicAlertService {
    private final ClusterMetricsController metricsController;
    private final NodeRegistry registry;
    private final EventStore events;
    private final int minimumSamples;
    private final double minimumHitRate;
    private final double maximumP95Ms;
    private final int sustainedSamples;
    private final long evictionSpikeCount;
    private final long rateLimitSpikeCount;
    private final Map<String, Integer> breachSamples = new HashMap<>();
    private final Map<String, Boolean> activeRules = new HashMap<>();
    private Long previousEvictions;
    private Long previousRejections;

    public DeterministicAlertService(ClusterMetricsController metricsController, NodeRegistry registry,
            EventStore events,
            @Value("${cachegrid.alert-minimum-samples:20}") int minimumSamples,
            @Value("${cachegrid.alert-minimum-hit-rate-percent:50}") double minimumHitRate,
            @Value("${cachegrid.alert-maximum-p95-ms:100}") double maximumP95Ms,
            @Value("${cachegrid.alert-sustained-samples:3}") int sustainedSamples,
            @Value("${cachegrid.alert-eviction-spike-count:50}") long evictionSpikeCount,
            @Value("${cachegrid.alert-rate-limit-spike-count:20}") long rateLimitSpikeCount) {
        this.metricsController = metricsController;
        this.registry = registry;
        this.events = events;
        this.minimumSamples = Math.max(1, minimumSamples);
        this.minimumHitRate = Math.max(0, Math.min(100, minimumHitRate));
        this.maximumP95Ms = Math.max(1, maximumP95Ms);
        this.sustainedSamples = Math.max(1, sustainedSamples);
        this.evictionSpikeCount = Math.max(1, evictionSpikeCount);
        this.rateLimitSpikeCount = Math.max(1, rateLimitSpikeCount);
    }

    @Scheduled(fixedDelayString = "${cachegrid.alert-interval-ms:10000}",
            initialDelayString = "${cachegrid.alert-interval-ms:10000}")
    public synchronized void evaluate() {
        Map<String, Object> snapshot = metricsController.metrics();
        Map<?, ?> cluster = (Map<?, ?>) snapshot.get("cluster");
        long hits = number(cluster.get("hitsTotal"));
        long misses = number(cluster.get("missesTotal"));
        long lookups = hits + misses;
        double hitRate = decimal(cluster.get("hitRate"));
        Map<?, ?> latency = (Map<?, ?>) cluster.get("latency");
        long latencySamples = number(latency.get("samples"));
        double p95 = decimal(latency.get("p95Ms"));

        sustained("hit-rate-low", lookups >= minimumSamples && hitRate < minimumHitRate,
                "Cache hit rate is below the configured threshold",
                Map.of("observed", hitRate, "threshold", minimumHitRate, "samples", lookups));
        sustained("p95-latency-high", latencySamples >= minimumSamples && p95 > maximumP95Ms,
                "P95 gateway latency is above the configured threshold",
                Map.of("observed", p95, "threshold", maximumP95Ms, "samples", latencySamples));

        long evictions = number(cluster.get("evictionsTotal"));
        long rejected = number(((Map<?, ?>) snapshot.get("rateLimits")).get("rejected"));
        if (previousEvictions != null) {
            transition("eviction-spike", evictions - previousEvictions >= evictionSpikeCount,
                    "Cache evictions spiked above the configured threshold",
                    Map.of("observed", Math.max(0, evictions - previousEvictions), "threshold", evictionSpikeCount));
            transition("rate-limit-rejection-spike", rejected - previousRejections >= rateLimitSpikeCount,
                    "Rate-limit rejections spiked above the configured threshold",
                    Map.of("observed", Math.max(0, rejected - previousRejections), "threshold", rateLimitSpikeCount));
        }
        previousEvictions = evictions;
        previousRejections = rejected;

        registry.allNodes().forEach(node -> transition("node-down:" + node.nodeId(),
                "DOWN".equals(node.status()), "Node " + node.nodeId() + " is down",
                Map.of("nodeId", node.nodeId(), "status", node.status(),
                        "consecutiveFailures", node.consecutiveFailures())));
    }

    private void sustained(String ruleId, boolean breach, String message, Map<String, ?> attributes) {
        int count = breach ? breachSamples.getOrDefault(ruleId, 0) + 1 : 0;
        breachSamples.put(ruleId, count);
        transition(ruleId, breach && count >= sustainedSamples, message,
                with(attributes, "consecutiveBreaches", count));
    }

    private void transition(String ruleId, boolean breached, String message, Map<String, ?> attributes) {
        boolean wasActive = activeRules.getOrDefault(ruleId, false);
        if (breached && !wasActive) {
            activeRules.put(ruleId, true);
            events.add("ANOMALY_DETECTED", "WARN", "gateway-alerts", null, null,
                    message, with(attributes, "ruleId", ruleId));
        } else if (!breached && wasActive) {
            activeRules.put(ruleId, false);
        }
    }

    private static Map<String, Object> with(Map<String, ?> values, String key, Object value) {
        Map<String, Object> result = new HashMap<>();
        values.forEach((name, item) -> result.put(name, item));
        result.put(key, value);
        return result;
    }

    private static long number(Object value) {
        return value instanceof Number number ? number.longValue() : 0;
    }

    private static double decimal(Object value) {
        return value instanceof Number number ? number.doubleValue() : 0;
    }
}
