package com.cachegrid.gateway;

import com.cachegrid.common.EventRecord;
import com.cachegrid.common.EventStore;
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
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.scheduling.TaskScheduler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
public class ClusterEventsController {
    private static final Semaphore STREAM_SLOTS = new Semaphore(100);
    private final NodeRegistry registry;
    private final EventStore events;
    private final GatewayProperties properties;
    private final JsonMapper jsonMapper;
    private final TaskScheduler taskScheduler;
    private final HttpClient httpClient = HttpClient.newBuilder().build();

    public ClusterEventsController(NodeRegistry registry, EventStore events,
            GatewayProperties properties, JsonMapper jsonMapper, TaskScheduler taskScheduler) {
        this.registry = registry;
        this.events = events;
        this.properties = properties;
        this.jsonMapper = jsonMapper;
        this.taskScheduler = taskScheduler;
    }

    @GetMapping("/api/v1/cluster/events")
    public Map<String, Object> list(
            @RequestParam(defaultValue = "100") int limit,
            @RequestParam(required = false) String severity,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) String nodeId) {
        int boundedLimit = Math.max(1, Math.min(limit, 500));
        List<JsonNode> combined = new ArrayList<>();
        for (NodeRegistry.NodeState node : registry.healthyNodes()) {
            combined.addAll(fetchNodeEvents(node, boundedLimit, severity, type));
        }
        for (EventRecord event : events.list(500, severity, type, nodeId)) {
            combined.add(jsonMapper.valueToTree(event));
        }
        List<JsonNode> filtered = combined.stream()
                .filter(event -> nodeId == null || nodeId.isBlank()
                        || nodeId.equals(event.path("nodeId").asString(null)))
                .sorted(Comparator.comparing(event -> event.path("occurredAt").asString(""),
                        Comparator.reverseOrder()))
                .limit(boundedLimit).toList();
        return Map.of("generatedAt", Instant.now(), "events", filtered);
    }

    @GetMapping(value = "/api/v1/cluster/events/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        if (!STREAM_SLOTS.tryAcquire()) {
            throw new com.cachegrid.common.ApiException(503, "EVENT_STREAM_CAPACITY",
                    "The gateway has reached its event stream limit");
        }
        SseEmitter emitter = new SseEmitter(0L);
        Set<String> seen = new LinkedHashSet<>();
        AtomicLong lastKeepalive = new AtomicLong(System.currentTimeMillis());
        for (JsonNode event : events(50, null, null, null).reversed()) {
            seen.add(event.path("eventId").asString(""));
            send(emitter, event);
        }
        ScheduledFuture<?> poll = taskScheduler.scheduleAtFixedRate(() -> {
            boolean sentEvent = false;
            for (JsonNode event : events(100, null, null, null).reversed()) {
                String id = event.path("eventId").asString("");
                if (!id.isBlank() && seen.add(id)) {
                    send(emitter, event);
                    sentEvent = true;
                }
            }
            while (seen.size() > 2_000) {
                Iterator<String> oldest = seen.iterator();
                oldest.next();
                oldest.remove();
            }
            long now = System.currentTimeMillis();
            if (!sentEvent && now - lastKeepalive.get() >= 15_000) {
                try {
                    emitter.send(SseEmitter.event().comment("keepalive"));
                    lastKeepalive.set(now);
                } catch (Exception error) {
                    emitter.completeWithError(error);
                }
            } else if (sentEvent) {
                lastKeepalive.set(now);
            }
        }, Duration.ofSeconds(2));
        AtomicBoolean released = new AtomicBoolean();
        Runnable cleanup = () -> {
            if (poll != null) poll.cancel(false);
            if (released.compareAndSet(false, true)) STREAM_SLOTS.release();
        };
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            cleanup.run();
            emitter.complete();
        });
        emitter.onError(error -> cleanup.run());
        return emitter;
    }

    private static void send(SseEmitter emitter, JsonNode event) {
        try {
            String id = event.path("eventId").asString("evt-" + UUID.randomUUID());
            String type = event.path("eventType").asString("cluster-event");
            emitter.send(SseEmitter.event().id(id).name(type).data(event));
        } catch (Exception error) {
            emitter.completeWithError(error);
        }
    }

    private List<JsonNode> events(int limit, String severity, String type, String nodeId) {
        @SuppressWarnings("unchecked")
        List<JsonNode> result = (List<JsonNode>) list(limit, severity, type, nodeId).get("events");
        return result;
    }

    private List<JsonNode> fetchNodeEvents(NodeRegistry.NodeState node, int limit,
            String severity, String type) {
        StringBuilder path = new StringBuilder(node.baseUrl())
                .append("/api/v1/events?limit=").append(limit);
        addFilter(path, "severity", severity);
        addFilter(path, "type", type);
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(path.toString()))
                    .timeout(Duration.ofMillis(properties.getHealthTimeoutMs()))
                    .header("accept", "application/json").GET().build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) return List.of();
            JsonNode body = jsonMapper.readTree(response.body());
            List<JsonNode> result = new ArrayList<>();
            JsonNode nodeEvents = body.path("events");
            if (nodeEvents.isArray()) nodeEvents.forEach(result::add);
            return result;
        } catch (IOException error) {
            return List.of();
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return List.of();
        }
    }

    private static void addFilter(StringBuilder path, String key, String value) {
        if (value != null && !value.isBlank()) {
            path.append('&').append(key).append('=')
                    .append(URLEncoder.encode(value, StandardCharsets.UTF_8));
        }
    }
}
