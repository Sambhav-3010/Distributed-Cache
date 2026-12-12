package com.cachegrid.cachenode;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final String nodeId;
    private final CacheService cache;
    private final CacheMetricsService metrics;

    public HealthController(
            @Value("${cachegrid.node-id:node-1}") String nodeId,
            CacheService cache,
            CacheMetricsService metrics) {
        this.nodeId = nodeId;
        this.cache = cache;
        this.metrics = metrics;
    }

    @GetMapping("/health")
    public String health() {
        return "Cache Node is running";
    }

    @GetMapping("/api/v1/health")
    public Map<String, String> apiHealth() {
        return Map.of("status", "UP", "nodeId", nodeId, "entries", cache.size(),
                "uptimeSeconds", metrics.snapshot(cache.size()).get("uptimeSeconds"));
    }
}
