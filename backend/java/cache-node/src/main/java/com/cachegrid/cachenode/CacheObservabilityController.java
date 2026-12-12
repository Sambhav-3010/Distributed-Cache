package com.cachegrid.cachenode;

import java.time.Instant;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class CacheObservabilityController {
    private final CacheService cache;
    private final CacheMetricsService metrics;
    private final CacheNodeProperties properties;

    public CacheObservabilityController(CacheService cache, CacheMetricsService metrics, CacheNodeProperties properties) {
        this.cache = cache;
        this.metrics = metrics;
        this.properties = properties;
    }

    @GetMapping({"/status", "/metrics"})
    public Map<String, Object> snapshot() {
        return Map.of(
                "generatedAt", Instant.now(),
                "nodeId", properties.getNodeId(),
                "status", "UP",
                "cache", Map.of("capacity", cache.capacity(),
                        "defaultTtlSeconds", cache.defaultTtlSeconds(),
                        "evictionPolicy", cache.evictionPolicy()),
                "metrics", metrics.snapshot(cache.size()));
    }

}
