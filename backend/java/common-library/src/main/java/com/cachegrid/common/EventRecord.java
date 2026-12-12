package com.cachegrid.common;

import java.time.Instant;
import java.util.Map;

public record EventRecord(
        String eventId,
        String eventType,
        Instant occurredAt,
        String severity,
        String source,
        String nodeId,
        String requestId,
        String message,
        Map<String, Object> attributes) {
}
