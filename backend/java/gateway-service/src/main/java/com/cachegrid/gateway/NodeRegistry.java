package com.cachegrid.gateway;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class NodeRegistry {
    private final GatewayProperties properties;
    private final HttpClient httpClient;
    private final JsonMapper jsonMapper;
    private final List<NodeState> nodes;

    public NodeRegistry(GatewayProperties properties, JsonMapper jsonMapper) {
        this.properties = properties;
        this.jsonMapper = jsonMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofMillis(properties.getHealthTimeoutMs()))
                .build();
        this.nodes = parseNodes(properties.getCacheNodes());
    }

    @EventListener(ApplicationReadyEvent.class)
    public void checkNodesAfterStartup() {
        refreshHealth();
    }

    @Scheduled(fixedDelayString = "${cachegrid.health-interval-ms:5000}")
    public void refreshHealth() {
        for (NodeState node : nodes) checkHealth(node);
    }

    public synchronized List<NodeState> allNodes() {
        return List.copyOf(nodes);
    }

    public synchronized List<NodeState> healthyNodes() {
        return nodes.stream().filter(NodeState::isHealthy).toList();
    }

    public synchronized NodeState find(String nodeId) {
        return nodes.stream().filter(node -> node.nodeId().equals(nodeId)).findFirst().orElse(null);
    }

    public synchronized void markFailure(String nodeId, String reason) {
        NodeState node = find(nodeId);
        if (node == null) return;
        node.consecutiveFailures++;
        node.lastError = reason;
        if (node.consecutiveFailures >= Math.max(1, properties.getFailureThreshold())) node.status = "DOWN";
    }

    public synchronized void markSuccess(String nodeId) {
        NodeState node = find(nodeId);
        if (node == null) return;
        node.status = "UP";
        node.consecutiveFailures = 0;
        node.lastError = null;
        node.lastHeartbeatAt = Instant.now();
    }

    private void checkHealth(NodeState node) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(node.baseUrl() + "/api/v1/status"))
                    .timeout(Duration.ofMillis(properties.getHealthTimeoutMs()))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                JsonNode status = jsonMapper.readTree(response.body());
                synchronized (this) {
                    node.cache = status.path("cache");
                    node.metrics = status.path("metrics");
                    node.lastStatusAt = Instant.now();
                    markSuccess(node.nodeId());
                }
            } else {
                markFailure(node.nodeId(), "health endpoint returned " + response.statusCode());
            }
        } catch (Exception error) {
            markFailure(node.nodeId(), error.getClass().getSimpleName());
        }
    }

    private static List<NodeState> parseNodes(String configuredNodes) {
        List<NodeState> parsed = new ArrayList<>();
        String[] entries = configuredNodes == null ? new String[0] : configuredNodes.split(",");
        for (int index = 0; index < entries.length; index++) {
            String entry = entries[index].trim();
            if (entry.isEmpty()) continue;
            int separator = entry.indexOf('=');
            String nodeId = separator < 0 ? "node-" + (index + 1) : entry.substring(0, separator).trim();
            String baseUrl = (separator < 0 ? entry : entry.substring(separator + 1).trim()).replaceAll("/+$", "");
            if (nodeId.isBlank() || baseUrl.isBlank()) continue;
            parsed.add(new NodeState(nodeId, baseUrl));
        }
        return parsed;
    }

    public static class NodeState {
        private final String nodeId;
        private final String baseUrl;
        private volatile String status = "UNKNOWN";
        private volatile int consecutiveFailures;
        private volatile Instant lastHeartbeatAt;
        private volatile String lastError;
        private volatile JsonNode cache;
        private volatile JsonNode metrics;
        private volatile Instant lastStatusAt;

        private NodeState(String nodeId, String baseUrl) {
            this.nodeId = nodeId;
            this.baseUrl = baseUrl;
        }

        public String nodeId() { return nodeId; }
        public String baseUrl() { return baseUrl; }
        public String status() { return status; }
        public int consecutiveFailures() { return consecutiveFailures; }
        public Instant lastHeartbeatAt() { return lastHeartbeatAt; }
        public String lastError() { return lastError; }
        public JsonNode cache() { return cache; }
        public JsonNode metrics() { return metrics; }
        public Instant lastStatusAt() { return lastStatusAt; }
        public boolean isHealthy() { return "UP".equals(status); }
    }
}
