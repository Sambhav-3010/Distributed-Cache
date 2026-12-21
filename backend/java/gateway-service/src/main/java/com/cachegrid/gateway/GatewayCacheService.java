package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
public class GatewayCacheService {
    private static final int LOCK_COUNT = 256;
    private final NodeRegistry registry;
    private final ConsistentHashRouter router;
    private final GatewayProperties properties;
    private final GatewayReplicationMetrics replicationMetrics;
    private final GatewayRequestMetrics requestMetrics;
    private final ReplicaRepairQueue repairQueue;
    private final JsonMapper jsonMapper;
    private final HttpClient httpClient;
    private final Object[] keyLocks = new Object[LOCK_COUNT];

    public GatewayCacheService(NodeRegistry registry, ConsistentHashRouter router,
            GatewayProperties properties, JsonMapper jsonMapper, GatewayReplicationMetrics replicationMetrics,
            GatewayRequestMetrics requestMetrics, ReplicaRepairQueue repairQueue) {
        this.registry = registry;
        this.router = router;
        this.properties = properties;
        this.replicationMetrics = replicationMetrics;
        this.requestMetrics = requestMetrics;
        this.repairQueue = repairQueue;
        this.jsonMapper = jsonMapper;
        this.httpClient = HttpClient.newBuilder().build();
        for (int index = 0; index < keyLocks.length; index++) keyLocks[index] = new Object();
    }

    public OperationResult put(String key, String value, Double ttlSeconds, String requestId) {
        synchronized (keyLock(key)) {
            return putLocked(key, value, ttlSeconds, requestId);
        }
    }

    private OperationResult putLocked(String key, String value, Double ttlSeconds, String requestId) {
        List<NodeRegistry.NodeState> owners = writeOwners(key);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("value", value);
        if (ttlSeconds != null) payload.put("ttlSeconds", ttlSeconds);
        List<NodeRegistry.NodeState> succeeded = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        NodeResponse primaryResponse = null;
        for (NodeRegistry.NodeState owner : owners) {
            try {
                NodeResponse response = forward(owner, "PUT", cachePath(key), payload, requestId);
                if (primaryResponse == null) primaryResponse = response;
                if (response.status() >= 200 && response.status() < 300) {
                    succeeded.add(owner);
                } else if (response.status() >= 500) {
                    registry.markFailure(owner.nodeId(), "cache node returned " + response.status());
                    failed.add(owner.nodeId());
                } else {
                    if (!succeeded.isEmpty()) failed.add(owner.nodeId());
                    else return new OperationResult(response.status(), response.body());
                }
            } catch (IOException | InterruptedException error) {
                if (error instanceof InterruptedException) Thread.currentThread().interrupt();
                registry.markFailure(owner.nodeId(), error.getClass().getSimpleName());
                failed.add(owner.nodeId());
            }
        }
        if (!failed.isEmpty()) {
            repairQueue.enqueue(key, "PUT", value, ttlSeconds, Set.copyOf(failed));
            throw replicationFailure(owners, succeeded, failed);
        }
        repairQueue.clear(key);
        if (properties.getReplicationFactor() > 1) replicationMetrics.recordWriteSuccess();
        return withMetadata(primaryResponse, owners, requestId, true, false);
    }

    public OperationResult get(String key, String requestId) {
        synchronized (keyLock(key)) {
            return getLocked(key, requestId);
        }
    }

    private OperationResult getLocked(String key, String requestId) {
        List<NodeRegistry.NodeState> candidates = properties.getReplicationFactor() > 1
                ? router.replicas(key, properties.getReplicationFactor())
                : router.healthyRanked(key, null);
        if (candidates.isEmpty()) throw noHealthyNode();
        boolean sawFailure = false;
        NodeResponse lastMiss = null;
        NodeRegistry.NodeState lastNode = null;
        Set<String> repairNodes = new java.util.LinkedHashSet<>();
        for (NodeRegistry.NodeState node : candidates) {
            if (!node.isHealthy()) {
                sawFailure = true;
                repairNodes.add(node.nodeId());
                continue;
            }
            try {
                NodeResponse response = forward(node, "GET", cachePath(key), null, requestId);
                lastNode = node;
                if (response.status() >= 200 && response.status() < 300) {
                    boolean servedByReplica = !candidates.isEmpty()
                            && !node.nodeId().equals(candidates.getFirst().nodeId());
                    if (servedByReplica) replicationMetrics.recordReplicaRead();
                    if (!repairNodes.isEmpty()) {
                        Double remainingTtl = remainingTtl(response.body());
                        repairQueue.enqueue(key, "PUT", response.body().path("value").asString(),
                                remainingTtl, Set.copyOf(repairNodes));
                    }
                    return withMetadata(response, candidates, requestId, false,
                            servedByReplica);
                }
                if (response.status() == 404) {
                    repairNodes.add(node.nodeId());
                    if (properties.getReplicationFactor() <= 1) {
                        return new OperationResult(404, response.body());
                    }
                    lastMiss = response;
                    continue;
                }
                if (response.status() >= 500) {
                    registry.markFailure(node.nodeId(), "cache node returned " + response.status());
                    sawFailure = true;
                    repairNodes.add(node.nodeId());
                    continue;
                }
                return new OperationResult(response.status(), response.body());
            } catch (IOException | InterruptedException error) {
                if (error instanceof InterruptedException) Thread.currentThread().interrupt();
                registry.markFailure(node.nodeId(), error.getClass().getSimpleName());
                sawFailure = true;
                repairNodes.add(node.nodeId());
            }
        }
        if (sawFailure) throw new ApiException(503, "NO_HEALTHY_NODES", "Could not verify the key across healthy cache nodes");
        if (lastMiss != null) return new OperationResult(404, lastMiss.body());
        if (lastNode == null) throw noHealthyNode();
        return new OperationResult(404, null);
    }

    public OperationResult delete(String key, String requestId) {
        synchronized (keyLock(key)) {
            return deleteLocked(key, requestId);
        }
    }

    private OperationResult deleteLocked(String key, String requestId) {
        List<NodeRegistry.NodeState> owners = properties.getReplicationFactor() > 1
                ? router.replicas(key, properties.getReplicationFactor())
                : router.healthyRanked(key, null).stream().limit(1).toList();
        if (owners.isEmpty()) throw noHealthyNode();
        List<NodeRegistry.NodeState> succeeded = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        boolean deleted = false;
        NodeRegistry.NodeState primary = owners.getFirst();
        for (NodeRegistry.NodeState owner : owners) {
            if (!owner.isHealthy()) {
                failed.add(owner.nodeId());
                continue;
            }
            try {
                NodeResponse response = forward(owner, "DELETE", cachePath(key), null, requestId);
                if (response.status() == 204) {
                    deleted = true;
                    succeeded.add(owner);
                } else if (response.status() == 404) {
                    succeeded.add(owner);
                } else if (response.status() >= 500) {
                    registry.markFailure(owner.nodeId(), "cache node returned " + response.status());
                    failed.add(owner.nodeId());
                } else {
                    return new OperationResult(response.status(), response.body());
                }
            } catch (IOException | InterruptedException error) {
                if (error instanceof InterruptedException) Thread.currentThread().interrupt();
                registry.markFailure(owner.nodeId(), error.getClass().getSimpleName());
                failed.add(owner.nodeId());
            }
        }
        if (!failed.isEmpty()) {
            repairQueue.enqueue(key, "DELETE", null, null, Set.copyOf(failed));
            throw replicationFailure(owners, succeeded, failed);
        }
        repairQueue.clear(key);
        if (properties.getReplicationFactor() > 1) replicationMetrics.recordWriteSuccess();
        return new OperationResult(200, Map.of("key", key, "deleted", deleted,
                "nodeId", primary.nodeId(), "requestId", requestId));
    }

    private List<NodeRegistry.NodeState> writeOwners(String key) {
        int factor = Math.max(1, properties.getReplicationFactor());
        List<NodeRegistry.NodeState> owners = factor > 1
                ? router.replicas(key, factor)
                : router.healthyRanked(key, null).stream().limit(1).toList();
        List<String> unavailable = owners.stream().filter(node -> !node.isHealthy())
                .map(NodeRegistry.NodeState::nodeId).toList();
        if (owners.size() < factor || !unavailable.isEmpty()) {
            throw new ApiException(503, "REPLICATION_UNAVAILABLE", "Required cache replicas are not healthy",
                    Map.of("replicationFactor", factor, "unavailableNodeIds", unavailable));
        }
        return owners;
    }

    @Scheduled(fixedDelayString = "${cachegrid.replica-repair-interval-ms:5000}")
    public void repairPendingReplicas() {
        for (ReplicaRepairQueue.PendingRepair repair : repairQueue.pending()) {
            synchronized (keyLock(repair.key())) {
                if (!repairQueue.isCurrent(repair)) continue;
                for (String nodeId : repair.nodeIds()) {
                    NodeRegistry.NodeState node = registry.find(nodeId);
                    if (node == null || !node.isHealthy()) continue;
                    String method = repair.method();
                    Object payload = null;
                    if ("PUT".equals(method)) {
                        double remainingTtl = repair.ttlSeconds() == null ? 0
                                : repair.ttlSeconds() - Duration.between(repair.createdAt(), Instant.now()).toMillis() / 1000.0;
                        if (repair.ttlSeconds() != null && remainingTtl <= 0) {
                            method = "DELETE";
                        } else {
                            Map<String, Object> value = new LinkedHashMap<>();
                            value.put("value", repair.value());
                            if (repair.ttlSeconds() != null) value.put("ttlSeconds", remainingTtl);
                            payload = value;
                        }
                    }
                    try {
                        NodeResponse response = forward(node, method, cachePath(repair.key()), payload,
                                "replica-repair-" + repair.operationId());
                        boolean completed = "PUT".equals(method)
                                ? response.status() >= 200 && response.status() < 300
                                : response.status() == 204 || response.status() == 404;
                        if (completed) repairQueue.repaired(repair.key(), repair.operationId(), nodeId);
                        else if (response.status() >= 500) {
                            registry.markFailure(nodeId, "replica repair returned " + response.status());
                        }
                    } catch (IOException | InterruptedException error) {
                        if (error instanceof InterruptedException) Thread.currentThread().interrupt();
                        registry.markFailure(nodeId, error.getClass().getSimpleName());
                    }
                }
            }
        }
    }

    private static Double remainingTtl(JsonNode entry) {
        JsonNode expiry = entry == null ? null : entry.get("expiresAt");
        if (expiry == null || expiry.isNull()) return null;
        try {
            return Math.max(0, Duration.between(Instant.now(), Instant.parse(expiry.asString())).toMillis() / 1000.0);
        } catch (RuntimeException error) {
            return null;
        }
    }

    private ApiException replicationFailure(List<NodeRegistry.NodeState> owners,
            List<NodeRegistry.NodeState> succeeded, List<String> failed) {
        boolean partial = !succeeded.isEmpty();
        if (properties.getReplicationFactor() > 1) replicationMetrics.recordWrite(partial);
        return new ApiException(503, partial ? "PARTIAL_REPLICATION_FAILURE" : "REPLICATION_UNAVAILABLE",
                partial ? "The write reached only some replicas" : "The write could not reach every required replica",
                Map.of("replicationFactor", owners.size(),
                        "successfulReplicaIds", succeeded.stream().map(NodeRegistry.NodeState::nodeId).toList(),
                        "failedReplicaIds", List.copyOf(failed), "partialWrite", partial));
    }

    private NodeResponse forward(NodeRegistry.NodeState node, String method, String path,
            Object payload, String requestId) throws IOException, InterruptedException {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(node.baseUrl() + path))
                .timeout(Duration.ofMillis(properties.getRouterTimeoutMs()))
                .header("accept", "application/json")
                .header("x-request-id", requestId);
        if (payload == null) {
            request.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("content-type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(jsonMapper.writeValueAsString(payload)));
        }
        long started = System.nanoTime();
        try {
            HttpResponse<String> response = httpClient.send(request.build(), HttpResponse.BodyHandlers.ofString());
            JsonNode body = response.body().isBlank() ? null : parseBody(response.body());
            requestMetrics.recordRoute(node.nodeId(), response.statusCode() < 500,
                    (System.nanoTime() - started) / 1_000_000.0);
            return new NodeResponse(response.statusCode(), body);
        } catch (IOException | InterruptedException error) {
            requestMetrics.recordRoute(node.nodeId(), false, (System.nanoTime() - started) / 1_000_000.0);
            throw error;
        }
    }

    private JsonNode parseBody(String content) {
        try { return jsonMapper.readTree(content); }
        catch (RuntimeException error) { return jsonMapper.createObjectNode().put("message", content); }
    }

    private OperationResult withMetadata(NodeResponse response, List<NodeRegistry.NodeState> owners,
            String requestId, boolean includeReplicas, boolean servedByReplica) {
        if (response == null) throw new ApiException(502, "BAD_GATEWAY", "Cache node returned no response");
        ObjectNode body = response.body() instanceof ObjectNode object
                ? object.deepCopy() : jsonMapper.createObjectNode();
        if (!body.hasNonNull("nodeId")) body.put("nodeId", owners.getFirst().nodeId());
        body.put("requestId", requestId);
        if (includeReplicas && properties.getReplicationFactor() > 1) {
            body.set("replication", jsonMapper.valueToTree(Map.of("mode", "SYNCHRONOUS",
                    "replicaFactor", owners.size(), "replicaNodeIds", owners.stream().map(NodeRegistry.NodeState::nodeId).toList())));
        } else if (!includeReplicas && properties.getReplicationFactor() > 1) {
            body.set("replication", jsonMapper.valueToTree(Map.of("mode", "SYNCHRONOUS",
                    "replicaFactor", owners.size(), "servedByReplica", servedByReplica)));
        }
        return new OperationResult(response.status(), body);
    }

    private static String cachePath(String key) {
        String encoded = URLEncoder.encode(key, StandardCharsets.UTF_8).replace("+", "%20");
        return "/api/v1/cache/" + encoded;
    }

    private static ApiException noHealthyNode() {
        return new ApiException(503, "NO_HEALTHY_NODES", "No healthy cache nodes are available");
    }

    private Object keyLock(String key) {
        int hash = key.hashCode() & Integer.MAX_VALUE;
        return keyLocks[hash % LOCK_COUNT];
    }

    private record NodeResponse(int status, JsonNode body) { }
    public record OperationResult(int status, Object body) { }
}
