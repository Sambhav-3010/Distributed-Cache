package com.cachegrid.cachenode;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.EventStore;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
public class CacheService {
    private final LinkedHashMap<String, StoredEntry> entries = new LinkedHashMap<>();
    private final CacheNodeProperties properties;
    private final CacheMetricsService metrics;
    private final JsonMapper jsonMapper;
    private final EventStore events;
    private final int capacity;
    private final String evictionPolicy;
    private final Path persistencePath;

    public CacheService(CacheNodeProperties properties, CacheMetricsService metrics,
            EventStore events, JsonMapper jsonMapper) {
        this.properties = properties;
        this.metrics = metrics;
        this.jsonMapper = jsonMapper;
        this.events = events;
        this.capacity = Math.max(1, properties.getCapacity());
        this.evictionPolicy = "LFU".equalsIgnoreCase(properties.getEvictionPolicy()) ? "LFU" : "LRU";
        String path = properties.getPersistencePath();
        this.persistencePath = path == null || path.isBlank() ? null : Path.of(path);
        restore();
    }

    public int capacity() { return capacity; }
    public double defaultTtlSeconds() { return Math.max(0, properties.getDefaultTtlSeconds()); }
    public String evictionPolicy() { return evictionPolicy; }

    public synchronized CacheEntry put(String key, String value, Double ttlSeconds) {
        long now = System.currentTimeMillis();
        StoredEntry previous = entries.get(key);
        if (isExpired(previous, now)) {
            entries.remove(key);
            recordExpiration();
            previous = null;
        }

        if (previous == null && entries.size() >= capacity) {
            purgeExpired(now);
            if (entries.size() >= capacity) evictOne();
        }

        double ttl = ttlSeconds == null ? defaultTtlSeconds() : ttlSeconds;
        Long expiresAt = ttl > 0 ? now + Math.round(ttl * 1_000) : null;
        StoredEntry entry = new StoredEntry(
                key,
                value,
                previous == null ? now : previous.createdAt(),
                now,
                expiresAt,
                previous == null ? 1 : previous.frequency() + 1);
        if (previous == null || "LRU".equals(evictionPolicy)) entries.remove(key);
        entries.put(key, entry);
        persist();
        return toPublicEntry(entry);
    }

    public synchronized CacheEntry get(String key) {
        StoredEntry entry = entries.get(key);
        if (entry == null) return null;
        long now = System.currentTimeMillis();
        if (isExpired(entry, now)) {
            entries.remove(key);
            recordExpiration();
            persist();
            return null;
        }
        StoredEntry accessed = new StoredEntry(entry.key(), entry.value(), entry.createdAt(), now,
                entry.expiresAt(), entry.frequency() + 1);
        if ("LRU".equals(evictionPolicy)) entries.remove(key);
        entries.put(key, accessed);
        return toPublicEntry(accessed);
    }

    public synchronized boolean delete(String key) {
        StoredEntry entry = entries.get(key);
        if (entry == null) return false;
        if (isExpired(entry, System.currentTimeMillis())) {
            entries.remove(key);
            recordExpiration();
            persist();
            return false;
        }
        entries.remove(key);
        persist();
        return true;
    }

    public synchronized int size() { return entries.size(); }

    public synchronized int cleanupExpired() {
        long now = System.currentTimeMillis();
        int before = entries.size();
        entries.values().removeIf(entry -> {
            boolean expired = isExpired(entry, now);
            if (expired) recordExpiration();
            return expired;
        });
        int removed = before - entries.size();
        if (removed > 0) persist();
        return removed;
    }

    private boolean isExpired(StoredEntry entry, long now) {
        return entry != null && entry.expiresAt() != null && entry.expiresAt() <= now;
    }

    private void purgeExpired(long now) {
        entries.values().removeIf(entry -> {
            boolean expired = isExpired(entry, now);
            if (expired) recordExpiration();
            return expired;
        });
    }

    private void evictOne() {
        if (entries.isEmpty()) return;
        String victim;
        if ("LRU".equals(evictionPolicy)) {
            victim = entries.keySet().iterator().next();
        } else {
            victim = entries.values().stream()
                    .min(Comparator.comparingLong(StoredEntry::frequency)
                            .thenComparingLong(StoredEntry::lastAccessedAt))
                    .map(StoredEntry::key)
                    .orElseThrow();
        }
        entries.remove(victim);
        metrics.recordEviction();
        events.add("CACHE_EVICTION", "INFO", "cache-node:" + properties.getNodeId(),
                properties.getNodeId(), null, "Entry evicted because the cache reached capacity",
                Map.of("policy", evictionPolicy));
    }

    private void recordExpiration() {
        metrics.recordExpiration();
        events.add("CACHE_TTL_EXPIRED", "INFO", "cache-node:" + properties.getNodeId(),
                properties.getNodeId(), null, "Entry removed after reaching its TTL", Map.of());
    }

    private CacheEntry toPublicEntry(StoredEntry entry) {
        return new CacheEntry(entry.key(), entry.value(), Instant.ofEpochMilli(entry.createdAt()),
                Instant.ofEpochMilli(entry.lastAccessedAt()),
                entry.expiresAt() == null ? null : Instant.ofEpochMilli(entry.expiresAt()),
                entry.frequency());
    }

    private void restore() {
        if (persistencePath == null || !Files.exists(persistencePath)) return;
        try {
            Snapshot snapshot = jsonMapper.readValue(persistencePath.toFile(), Snapshot.class);
            if (snapshot.version() != 1 || snapshot.entries() == null) {
                throw new IOException("unsupported cache snapshot format");
            }
            long now = System.currentTimeMillis();
            for (StoredEntry entry : snapshot.entries()) {
                if (entry.key() == null || entry.value() == null || entry.frequency() < 1) {
                    throw new IOException("cache snapshot contains an invalid entry");
                }
                if (!isExpired(entry, now)) entries.put(entry.key(), entry);
            }
            while (entries.size() > capacity) evictOne();
            persist();
        } catch (IOException error) {
            throw new IllegalStateException("Unable to load cache snapshot: " + persistencePath, error);
        }
    }

    private void persist() {
        if (persistencePath == null) return;
        Path temporary = persistencePath.resolveSibling(
                persistencePath.getFileName() + "." + UUID.randomUUID() + ".tmp");
        try {
            Path parent = persistencePath.getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writeValue(temporary.toFile(), new Snapshot(1, new ArrayList<>(entries.values())));
            try {
                Files.move(temporary, persistencePath, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, persistencePath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException error) {
            try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            throw new IllegalStateException("Unable to persist cache snapshot: " + persistencePath, error);
        }
    }

    private record Snapshot(int version, List<StoredEntry> entries) { }

    private record StoredEntry(
            String key, String value, long createdAt, long lastAccessedAt, Long expiresAt, long frequency) { }
}
