package com.cachegrid.gateway;

import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
public class EvidencePackageController {
    private static final List<String> LIMITATIONS = List.of(
            "Metrics are point-in-time counter snapshots; historical windows are not reconstructed.",
            "This endpoint returns observed evidence only and does not generate hypotheses.");

    private final ClusterStatusController clusterStatus;
    private final ClusterMetricsController clusterMetrics;
    private final ClusterEventsController clusterEvents;
    private final GatewayProperties properties;
    private final TokenBucketRateLimiter rateLimiter;

    public EvidencePackageController(ClusterStatusController clusterStatus,
            ClusterMetricsController clusterMetrics, ClusterEventsController clusterEvents,
            GatewayProperties properties, TokenBucketRateLimiter rateLimiter) {
        this.clusterStatus = clusterStatus;
        this.clusterMetrics = clusterMetrics;
        this.clusterEvents = clusterEvents;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
    }

    @GetMapping("/api/v1/ai/evidence")
    public Map<String, Object> evidence(
            @RequestParam(required = false) String investigationId,
            @RequestParam(name = "from", required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "200") int limit) {
        if (investigationId != null && investigationId.length() > 128) {
            throw new com.cachegrid.common.ApiException(400, "INVALID_INVESTIGATION_ID",
                    "investigationId must be at most 128 characters");
        }
        Instant generatedAt = Instant.now();
        Instant end = parseOr(to, generatedAt);
        Instant start = parseOr(from, end.minus(Duration.ofMinutes(15)));
        if (start.isAfter(end)) {
            throw new com.cachegrid.common.ApiException(400, "INVALID_TIME_RANGE",
                    "The from time must not be after the to time");
        }
        int boundedLimit = Math.max(1, Math.min(limit, 500));
        @SuppressWarnings("unchecked")
        List<JsonNode> matchingEvents = ((List<JsonNode>) clusterEvents
                .list(boundedLimit, null, null, null).get("events")).stream()
                .filter(event -> inRange(event.path("occurredAt").asString(""), start, end))
                .toList();
        Map<String, Object> status = clusterStatus.status();
        Map<String, Object> metrics = clusterMetrics.metrics();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> nodes = (List<Map<String, Object>>) status.get("nodes");
        List<Map<String, Object>> heartbeats = nodes.stream().map(node -> Map.<String, Object>of(
                "nodeId", node.get("nodeId"), "status", node.get("status"),
                "lastHeartbeatAt", node.get("lastHeartbeatAt") == null ? "" : node.get("lastHeartbeatAt")))
                .toList();
        return Map.of(
                "investigationId", investigationId == null || investigationId.isBlank()
                        ? "inv-" + UUID.randomUUID() : investigationId,
                "generatedAt", generatedAt,
                "timeRange", Map.of("from", start, "to", end),
                "facts", Map.of(
                        "cluster", status,
                        "metrics", metrics,
                        "events", matchingEvents,
                        "configuration", Map.of(
                                "clusterId", properties.getClusterId(),
                                "rateLimit", rateLimiter.policy(),
                                "replicationFactor", properties.getReplicationFactor()),
                        "freshness", Map.of("generatedAt", generatedAt, "nodeHeartbeats", heartbeats)),
                "limitations", LIMITATIONS);
    }

    private static Instant parseOr(String value, Instant fallback) {
        if (value == null || value.isBlank()) return fallback;
        try {
            return Instant.parse(value);
        } catch (DateTimeParseException error) {
            throw new com.cachegrid.common.ApiException(400, "INVALID_TIME_RANGE",
                    "Time values must use ISO-8601 format");
        }
    }

    private static boolean inRange(String timestamp, Instant start, Instant end) {
        try {
            Instant occurredAt = Instant.parse(timestamp);
            return !occurredAt.isBefore(start) && !occurredAt.isAfter(end);
        } catch (DateTimeParseException error) {
            return false;
        }
    }
}
