package com.cachegrid.cachenode;

import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private final String nodeId;

    public HealthController(@Value("${cachegrid.node-id:cache-node}") String nodeId) {
        this.nodeId = nodeId;
    }

    @GetMapping("/health")
    public String health() {
        return "Cache Node is running";
    }

    @GetMapping("/api/v1/health")
    public Map<String, String> apiHealth() {
        return Map.of("status", "UP", "nodeId", nodeId);
    }
}
