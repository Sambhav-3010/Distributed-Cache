package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ClusterStatusController {
    private final NodeRegistry registry;
    private final GatewayProperties properties;
    private final GatewayReplicationMetrics replicationMetrics;

    public ClusterStatusController(NodeRegistry registry, GatewayProperties properties,
            GatewayReplicationMetrics replicationMetrics) {
        this.registry = registry;
        this.properties = properties;
        this.replicationMetrics = replicationMetrics;
    }

    @GetMapping("/api/v1/cluster/status")
    public Map<String, Object> status() {
        List<NodeRegistry.NodeState> nodes = registry.allNodes();
        int healthy = (int) nodes.stream().filter(NodeRegistry.NodeState::isHealthy).count();
        return Map.of(
                "generatedAt", Instant.now(),
                "clusterId", properties.getClusterId(),
                "totalNodes", nodes.size(),
                "healthyNodes", healthy,
                "nodes", nodes.stream().map(node -> {
                    Map<String, Object> details = new LinkedHashMap<>();
                    details.put("nodeId", node.nodeId());
                    details.put("baseUrl", node.baseUrl());
                    details.put("status", node.status());
                    details.put("lastHeartbeatAt", node.lastHeartbeatAt());
                    details.put("consecutiveFailures", node.consecutiveFailures());
                    details.put("lastError", node.lastError());
                    details.put("cache", node.cache());
                    details.put("metrics", node.metrics());
                    return details;
                }).toList());
    }

    @GetMapping("/api/v1/cluster/nodes")
    public Map<String, Object> nodes() {
        return Map.of("nodes", registry.allNodes().stream().map(this::nodeDetails).toList());
    }

    @GetMapping("/api/v1/nodes/{nodeId}/metrics")
    public Map<String, Object> nodeMetrics(@PathVariable String nodeId) {
        NodeRegistry.NodeState node = requiredNode(nodeId);
        return nodeDetails(node);
    }

    @GetMapping("/api/v1/nodes/{nodeId}/health")
    public Map<String, Object> nodeHealth(@PathVariable String nodeId) {
        NodeRegistry.NodeState node = requiredNode(nodeId);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("nodeId", node.nodeId());
        details.put("status", node.status());
        details.put("lastHeartbeatAt", node.lastHeartbeatAt());
        details.put("consecutiveFailures", node.consecutiveFailures());
        details.put("lastError", node.lastError());
        return details;
    }

    private NodeRegistry.NodeState requiredNode(String nodeId) {
        NodeRegistry.NodeState node = registry.find(nodeId);
        if (node == null) throw new ApiException(404, "NODE_NOT_FOUND", "Node not found: " + nodeId);
        return node;
    }

    private Map<String, Object> nodeDetails(NodeRegistry.NodeState node) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("nodeId", node.nodeId());
        details.put("baseUrl", node.baseUrl());
        details.put("status", node.status());
        details.put("lastHeartbeatAt", node.lastHeartbeatAt());
        details.put("consecutiveFailures", node.consecutiveFailures());
        details.put("lastError", node.lastError());
        details.put("cache", node.cache());
        details.put("metrics", node.metrics());
        return details;
    }

    @GetMapping("/api/v1/cluster/replication")
    public Map<String, Object> replication() {
        List<NodeRegistry.NodeState> nodes = registry.allNodes();
        int healthy = (int) nodes.stream().filter(NodeRegistry.NodeState::isHealthy).count();
        int configuredFactor = Math.max(1, properties.getReplicationFactor());
        int effectiveFactor = Math.min(configuredFactor, nodes.size());
        String state = nodes.size() < configuredFactor ? "INSUFFICIENT_NODES"
                : healthy < nodes.size() ? "DEGRADED" : "HEALTHY";
        Map<String, Object> metrics = replicationMetrics.snapshot();
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("generatedAt", Instant.now());
        response.put("mode", effectiveFactor > 1 ? "SYNCHRONOUS" : "SINGLE_COPY");
        response.put("configuredFactor", configuredFactor);
        response.put("effectiveFactor", effectiveFactor);
        response.put("totalNodes", nodes.size());
        response.put("healthyNodes", healthy);
        response.put("state", state);
        response.put("writesSucceeded", metrics.get("writesSucceeded"));
        response.put("writesFailed", metrics.get("writesFailed"));
        response.put("partialWrites", metrics.get("partialWrites"));
        response.put("readsServedFromReplica", metrics.get("readsServedFromReplica"));
        return response;
    }
}
