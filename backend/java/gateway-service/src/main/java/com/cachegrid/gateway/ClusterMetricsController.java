package com.cachegrid.gateway;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
public class ClusterMetricsController {
    private final NodeRegistry registry;
    private final GatewayProperties properties;
    private final GatewayRequestMetrics requestMetrics;
    private final TokenBucketRateLimiter rateLimiter;

    public ClusterMetricsController(NodeRegistry registry, GatewayProperties properties,
            GatewayRequestMetrics requestMetrics, TokenBucketRateLimiter rateLimiter) {
        this.registry = registry;
        this.properties = properties;
        this.requestMetrics = requestMetrics;
        this.rateLimiter = rateLimiter;
    }

    @GetMapping("/api/v1/cluster/metrics")
    public Map<String, Object> metrics() {
        List<NodeRegistry.NodeState> nodes = registry.allNodes();
        List<JsonNode> availableMetrics = nodes.stream().map(NodeRegistry.NodeState::metrics)
                .filter(metrics -> metrics != null && !metrics.isMissingNode()).toList();
        long requests = total(availableMetrics, "requestsTotal");
        long hits = total(availableMetrics, "hitsTotal");
        long misses = total(availableMetrics, "missesTotal");
        long lookups = hits + misses;
        int healthy = (int) nodes.stream().filter(NodeRegistry.NodeState::isHealthy).count();
        Map<String, Object> cluster = new LinkedHashMap<>();
        cluster.put("totalNodes", nodes.size());
        cluster.put("healthyNodes", healthy);
        cluster.put("nodeUp", healthy);
        cluster.put("entries", total(availableMetrics, "entries"));
        cluster.put("requestsTotal", requests);
        cluster.put("hitsTotal", hits);
        cluster.put("missesTotal", misses);
        cluster.put("errorsTotal", total(availableMetrics, "errorsTotal"));
        cluster.put("evictionsTotal", total(availableMetrics, "evictionsTotal"));
        cluster.put("expirationsTotal", total(availableMetrics, "expirationsTotal"));
        cluster.put("hitRate", lookups == 0 ? 0 : round(hits * 100.0 / lookups));
        cluster.put("latency", requestMetrics.snapshot().get("latency"));
        cluster.put("staleNodes", nodes.size() - availableMetrics.size());

        Map<String, Object> gateway = new LinkedHashMap<>(requestMetrics.snapshot());
        Map<String, Object> rateLimitSnapshot = rateLimiter.snapshot();
        gateway.put("rateLimitRejectedTotal", rateLimitSnapshot.get("rejected"));
        return Map.of("generatedAt", Instant.now(), "clusterId", properties.getClusterId(),
                "cluster", cluster, "gateway", gateway,
                "rateLimits", Map.of("allowed", rateLimitSnapshot.get("allowed"),
                        "rejected", rateLimitSnapshot.get("rejected"),
                        "policy", rateLimitSnapshot.get("policy")),
                "nodes", nodes.stream().map(node -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("nodeId", node.nodeId());
                    item.put("baseUrl", node.baseUrl());
                    item.put("status", node.status());
                    item.put("nodeUp", node.isHealthy() ? 1 : 0);
                    item.put("metrics", node.metrics() == null || node.metrics().isMissingNode()
                            ? null : node.metrics());
                    return item;
                }).toList());
    }

    private static long total(List<JsonNode> metrics, String field) {
        return metrics.stream().mapToLong(value -> value.path(field).asLong()).sum();
    }

    private static double round(double value) { return Math.round(value * 100.0) / 100.0; }
}
