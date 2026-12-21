package com.cachegrid.gateway;

import com.cachegrid.common.EventStore;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
public class ReplicaRepairQueue {
    private static final int MAX_PENDING_KEYS = 20_000;
    private final Map<String, PendingRepair> pending = new LinkedHashMap<>();
    private final JsonMapper jsonMapper;
    private final Path persistencePath;
    private final EventStore events;

    public ReplicaRepairQueue(GatewayProperties properties, JsonMapper jsonMapper, EventStore events) {
        this.jsonMapper = jsonMapper;
        this.events = events;
        String configuredPath = properties.getReplicaRepairPersistencePath();
        this.persistencePath = configuredPath == null || configuredPath.isBlank()
                ? null : Path.of(configuredPath);
        restore();
    }

    public synchronized void enqueue(String key, String method, String value, Double ttlSeconds,
            Set<String> failedNodeIds) {
        if (failedNodeIds.isEmpty()) {
            pending.remove(key);
        } else {
            if (!pending.containsKey(key) && pending.size() >= MAX_PENDING_KEYS) {
                throw new IllegalStateException("Replica repair queue is full");
            }
            pending.put(key, new PendingRepair(UUID.randomUUID().toString(), key, method, value,
                    ttlSeconds, Instant.now(), List.copyOf(failedNodeIds)));
            events.add("REPLICA_REPAIR_QUEUED", "WARN", "gateway-replication", null, null,
                    "A cache operation is waiting for replica repair",
                    Map.of("operation", method, "nodeIds", List.copyOf(failedNodeIds)));
        }
        persist();
    }

    public synchronized void clear(String key) {
        if (pending.remove(key) != null) persist();
    }

    public synchronized List<PendingRepair> pending() {
        return List.copyOf(pending.values());
    }

    public synchronized boolean isCurrent(PendingRepair repair) {
        PendingRepair current = pending.get(repair.key());
        return current != null && current.operationId().equals(repair.operationId());
    }

    public synchronized void repaired(String key, String operationId, String nodeId) {
        PendingRepair current = pending.get(key);
        if (current == null || !current.operationId().equals(operationId)) return;
        List<String> remaining = current.nodeIds().stream().filter(id -> !id.equals(nodeId)).toList();
        if (remaining.isEmpty()) pending.remove(key);
        else pending.put(key, new PendingRepair(current.operationId(), current.key(), current.method(),
                current.value(), current.ttlSeconds(), current.createdAt(), remaining));
        persist();
        if (remaining.isEmpty()) {
            events.add("REPLICA_REPAIR_COMPLETED", "INFO", "gateway-replication", null, null,
                    "A pending cache replica repair completed", Map.of("nodeId", nodeId));
        }
    }

    private void restore() {
        if (persistencePath == null || !Files.exists(persistencePath)) return;
        try {
            Snapshot snapshot = jsonMapper.readValue(persistencePath.toFile(), Snapshot.class);
            if (snapshot.version() != 1 || snapshot.items() == null || snapshot.items().size() > MAX_PENDING_KEYS) {
                throw new IOException("unsupported or oversized replica repair snapshot");
            }
            for (PendingRepair repair : snapshot.items()) {
                if (repair.key() == null || repair.operationId() == null
                        || !List.of("PUT", "DELETE").contains(repair.method())) {
                    throw new IOException("replica repair snapshot contains an invalid operation");
                }
                pending.put(repair.key(), repair);
            }
        } catch (IOException | RuntimeException error) {
            throw new IllegalStateException("Unable to load replica repair queue: " + persistencePath, error);
        }
    }

    private void persist() {
        if (persistencePath == null) return;
        Path temporary = persistencePath.resolveSibling(
                persistencePath.getFileName() + "." + UUID.randomUUID() + ".tmp");
        try {
            Path parent = persistencePath.getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writeValue(temporary.toFile(), new Snapshot(1, new ArrayList<>(pending.values())));
            try {
                Files.move(temporary, persistencePath, StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, persistencePath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException error) {
            try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            throw new IllegalStateException("Unable to persist replica repair queue: " + persistencePath, error);
        }
    }

    public record PendingRepair(String operationId, String key, String method, String value,
            Double ttlSeconds, Instant createdAt, List<String> nodeIds) { }

    private record Snapshot(int version, List<PendingRepair> items) { }
}
