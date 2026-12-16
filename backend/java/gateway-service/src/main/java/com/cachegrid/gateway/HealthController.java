package com.cachegrid.gateway;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final String clusterId;
    private final NodeRegistry registry;

    public HealthController(@Value("${cachegrid.cluster-id:cachegrid-local}") String clusterId,
            NodeRegistry registry) {
        this.clusterId = clusterId;
        this.registry = registry;
    }

    @GetMapping("/health")
    public String health() {
        return "Cache Gateway is running";
    }

    @GetMapping("/actuator/health")
    public Map<String, Object> actuatorHealth() {
        int total = registry.allNodes().size();
        int healthy = registry.healthyNodes().size();
        return Map.of("status", "UP", "gateway", "UP", "clusterId", clusterId,
                "healthyNodes", healthy, "totalNodes", total);
    }
}
