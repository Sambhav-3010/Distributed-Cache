package com.cachegrid.gateway;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final String clusterId;

    public HealthController(@Value("${cachegrid.cluster-id:cachegrid-local}") String clusterId) {
        this.clusterId = clusterId;
    }

    @GetMapping("/health")
    public String health() {
        return "Cache Gateway is running";
    }

    @GetMapping("/actuator/health")
    public Map<String, Object> actuatorHealth() {
        return Map.of("status", "UP", "gateway", "UP", "clusterId", clusterId,
                "healthyNodes", 0, "totalNodes", 0);
    }
}
