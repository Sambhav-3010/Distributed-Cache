package com.cachegrid.cachenode;

import com.cachegrid.common.EventRecord;
import com.cachegrid.common.EventStore;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1/events")
public class CacheEventsController {
    private final EventStore events;
    private final CacheNodeProperties properties;

    public CacheEventsController(EventStore events, CacheNodeProperties properties) {
        this.events = events;
        this.properties = properties;
    }

    @GetMapping
    public Map<String, Object> list(
            @RequestParam(defaultValue = "100") int limit,
            @RequestParam(required = false) String severity,
            @RequestParam(required = false) String type) {
        List<EventRecord> recentEvents = events.list(limit, severity, type, properties.getNodeId());
        return Map.of("generatedAt", Instant.now(), "nodeId", properties.getNodeId(), "events", recentEvents);
    }

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        SseEmitter emitter = new SseEmitter(0L);
        Runnable unsubscribe = events.subscribe(event -> send(emitter, event));
        emitter.onCompletion(unsubscribe::run);
        emitter.onTimeout(() -> {
            unsubscribe.run();
            emitter.complete();
        });
        emitter.onError(error -> unsubscribe.run());
        return emitter;
    }

    private static void send(SseEmitter emitter, EventRecord event) {
        try {
            emitter.send(SseEmitter.event().id(event.eventId()).name(event.eventType()).data(event));
        } catch (Exception error) {
            emitter.completeWithError(error);
        }
    }
}
