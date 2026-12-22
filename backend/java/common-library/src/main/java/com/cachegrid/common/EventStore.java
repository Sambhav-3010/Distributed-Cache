package com.cachegrid.common;

import java.time.Instant;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
public class EventStore {
    private static final Pattern SECRET_FIELD = Pattern.compile(
            "password|passwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key", Pattern.CASE_INSENSITIVE);
    private final ArrayDeque<EventRecord> events = new ArrayDeque<>();
    private final CopyOnWriteArrayList<Consumer<EventRecord>> listeners = new CopyOnWriteArrayList<>();
    private final int limit;
    private final Path persistencePath;
    private final JsonMapper jsonMapper;

    @Autowired
    public EventStore(@Value("${cachegrid.event-history-limit:500}") int limit,
            @Value("${cachegrid.event-persistence-path:}") String path, JsonMapper jsonMapper) {
        this.limit = Math.max(1, Math.min(limit, 2_000));
        this.persistencePath = path == null || path.isBlank() ? null : Path.of(path);
        this.jsonMapper = jsonMapper;
        restore();
    }

    public EventStore(int limit) {
        this.limit = Math.max(1, Math.min(limit, 2_000));
        this.persistencePath = null;
        this.jsonMapper = null;
    }

    public EventRecord add(String eventType, String severity, String source, String nodeId,
            String requestId, String message, Map<String, ?> attributes) {
        Map<String, Object> cleanAttributes = sanitize(attributes);
        EventRecord event = new EventRecord("evt-" + UUID.randomUUID(), bound(eventType, 160),
                Instant.now(), validSeverity(severity), bound(source, 120), nullableBound(nodeId, 160),
                nullableBound(requestId, 160), bound(message, 500), cleanAttributes);
        synchronized (events) {
            events.addFirst(event);
            while (events.size() > limit) events.removeLast();
            persist();
        }
        for (Consumer<EventRecord> listener : listeners) {
            try { listener.accept(event); } catch (RuntimeException ignored) { }
        }
        return event;
    }

    public List<EventRecord> list(int requestedLimit, String severity, String type, String nodeId) {
        int boundedLimit = Math.max(1, Math.min(requestedLimit, limit));
        synchronized (events) {
            return events.stream()
                    .filter(event -> severity == null || severity.isBlank() || event.severity().equalsIgnoreCase(severity))
                    .filter(event -> type == null || type.isBlank() || event.eventType().equals(type))
                    .filter(event -> nodeId == null || nodeId.isBlank() || nodeId.equals(event.nodeId()))
                    .limit(boundedLimit)
                    .toList();
        }
    }

    public Runnable subscribe(Consumer<EventRecord> listener) {
        listeners.add(listener);
        return () -> listeners.remove(listener);
    }

    private static Map<String, Object> sanitize(Map<String, ?> attributes) {
        if (attributes == null || attributes.isEmpty()) return Map.of();
        Map<String, Object> sanitized = new LinkedHashMap<>();
        attributes.entrySet().stream().limit(30).forEach(entry -> {
            String key = bound(entry.getKey(), 120);
            Object value = SECRET_FIELD.matcher(key).find() ? "[REDACTED]" : sanitizeValue(entry.getValue());
            sanitized.put(key, value);
        });
        return java.util.Collections.unmodifiableMap(sanitized);
    }

    private static Object sanitizeValue(Object value) {
        if (value == null || value instanceof Number || value instanceof Boolean) return value;
        if (value instanceof String string) return bound(string, 300);
        if (value instanceof List<?> list) return list.stream().limit(20).map(EventStore::sanitizeValue).toList();
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> nested = new LinkedHashMap<>();
            map.entrySet().stream().limit(30).forEach(entry -> {
                String key = String.valueOf(entry.getKey());
                nested.put(bound(key, 120), SECRET_FIELD.matcher(key).find()
                        ? "[REDACTED]" : sanitizeValue(entry.getValue()));
            });
            return java.util.Collections.unmodifiableMap(nested);
        }
        return bound(value.toString(), 300);
    }

    private void restore() {
        if (persistencePath == null || !Files.exists(persistencePath)) return;
        try {
            Snapshot snapshot = jsonMapper.readValue(persistencePath.toFile(), Snapshot.class);
            if (snapshot.version() != 1 || snapshot.events() == null) {
                throw new IOException("unsupported event snapshot format");
            }
            synchronized (events) {
                snapshot.events().stream().limit(limit).forEach(events::addLast);
            }
        } catch (IOException | RuntimeException error) {
            throw new IllegalStateException("Unable to restore event history: " + persistencePath, error);
        }
    }

    private void persist() {
        if (persistencePath == null) return;
        Path temporary = persistencePath.resolveSibling(
                persistencePath.getFileName() + "." + UUID.randomUUID() + ".tmp");
        try {
            Path parent = persistencePath.getParent();
            if (parent != null) Files.createDirectories(parent);
            jsonMapper.writeValue(temporary.toFile(), new Snapshot(1, List.copyOf(events)));
            try {
                Files.move(temporary, persistencePath, StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, persistencePath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException error) {
            try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            throw new IllegalStateException("Unable to persist event history: " + persistencePath, error);
        }
    }

    private record Snapshot(int version, List<EventRecord> events) { }

    private static String validSeverity(String severity) {
        String value = severity == null ? "INFO" : severity.toUpperCase(Locale.ROOT);
        return List.of("DEBUG", "INFO", "WARN", "ERROR").contains(value) ? value : "INFO";
    }

    private static String nullableBound(String value, int max) { return value == null || value.isBlank() ? null : bound(value, max); }

    private static String bound(String value, int max) {
        if (value == null || value.isBlank()) return "unknown";
        return value.length() <= max ? value : value.substring(0, max - 3) + "...";
    }
}
