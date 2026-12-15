package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.EventStore;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
public class RecommendationService {
    private static final int MAX_ITEMS = 500;
    private final LinkedHashMap<String, Recommendation> items = new LinkedHashMap<>();
    private final TokenBucketRateLimiter rateLimiter;
    private final EventStore events;

    public RecommendationService(TokenBucketRateLimiter rateLimiter, EventStore events) {
        this.rateLimiter = rateLimiter;
        this.events = events;
    }

    public synchronized Map<String, Object> create(Map<String, Object> request, String requestId) {
        if (!"CHANGE_RATE_LIMIT_POLICY".equals(request.get("actionType"))) {
            throw badRequest("ACTION_NOT_ALLOWED", "Only CHANGE_RATE_LIMIT_POLICY recommendations are supported");
        }
        Map<String, Object> proposed = policyValue(request.get("proposedValue"));
        String rationale = requiredText(request.get("rationale"), "INVALID_RATIONALE", 1_000);
        String benefit = optionalText(request.get("expectedBenefit"), "INVALID_BENEFIT", 500);
        Object confidenceValue = request.get("confidence");
        Double confidence = confidenceValue == null ? null : finiteNumber(confidenceValue, "INVALID_CONFIDENCE");
        if (confidence != null && (confidence < 0 || confidence > 1)) {
            throw badRequest("INVALID_CONFIDENCE", "confidence must be between 0 and 1");
        }
        List<String> risks = stringList(request.get("risks"), "INVALID_RISKS", 10, 300, false);
        List<String> evidence = stringList(request.get("evidence"), "INVALID_EVIDENCE", 30, 200, false);
        String origin = String.valueOf(request.getOrDefault("origin", "OPERATOR"));
        if (!List.of("AI", "OPERATOR").contains(origin)) {
            throw badRequest("INVALID_ORIGIN", "origin must be AI or OPERATOR");
        }
        makeRoom();
        Map<String, Object> currentPolicy = rateLimiter.policy();
        Map<String, Object> current = Map.of("capacity", currentPolicy.get("capacity"),
                "refillPerSecond", currentPolicy.get("refillPerSecond"));
        String recommendationId = "rec-" + UUID.randomUUID();
        Recommendation item = new Recommendation(recommendationId, origin, current, proposed,
                rationale.trim(), benefit.isBlank() ? "" :
                        (benefit.startsWith("Hypothesis:") ? benefit : "Hypothesis: " + benefit),
                confidence, risks, evidence, Instant.now());
        items.put(recommendationId, item);
        events.add("AI_RECOMMENDATION_CREATED", "INFO", "gateway-recommendations", null,
                requestId, "A rate-limit policy recommendation is awaiting review",
                Map.of("recommendationId", recommendationId, "origin", origin,
                        "proposedValue", proposed, "evidence", evidence));
        return item.toMap();
    }

    public synchronized List<Map<String, Object>> list(int requestedLimit) {
        int limit = Math.max(1, Math.min(requestedLimit, 100));
        List<Recommendation> reverse = new ArrayList<>(items.values());
        java.util.Collections.reverse(reverse);
        return reverse.stream().limit(limit).map(Recommendation::toMap).toList();
    }

    public synchronized Map<String, Object> approve(String id, String reviewer, String requestId) {
        Recommendation item = pending(id);
        item.reviewedBy = reviewer(reviewer);
        item.status = "APPROVED";
        item.approvedAt = Instant.now();
        events.add("AI_RECOMMENDATION_APPROVED", "INFO", "gateway-recommendations", null,
                requestId, "A rate-limit policy recommendation was approved",
                Map.of("recommendationId", id, "reviewedBy", item.reviewedBy));
        return item.toMap();
    }

    public synchronized Map<String, Object> reject(String id, String reviewer, String requestId) {
        Recommendation item = pending(id);
        item.reviewedBy = reviewer(reviewer);
        item.status = "REJECTED";
        item.rejectedAt = Instant.now();
        events.add("AI_RECOMMENDATION_REJECTED", "INFO", "gateway-recommendations", null,
                requestId, "A rate-limit policy recommendation was rejected",
                Map.of("recommendationId", id, "reviewedBy", item.reviewedBy));
        return item.toMap();
    }

    public synchronized Map<String, Object> apply(String id, String requestId) {
        Recommendation item = items.get(id);
        if (item == null) throw new ApiException(404, "RECOMMENDATION_NOT_FOUND", "Recommendation not found: " + id);
        if (!"APPROVED".equals(item.status)) {
            throw new ApiException(409, "APPROVAL_REQUIRED", "Only approved recommendations can be applied");
        }
        Map<String, Object> current = rateLimiter.policy();
        if (!item.currentValue.get("capacity").equals(current.get("capacity"))
                || Math.abs(((Number) item.currentValue.get("refillPerSecond")).doubleValue()
                        - ((Number) current.get("refillPerSecond")).doubleValue()) > 0.0000001) {
            throw new ApiException(409, "STALE_RECOMMENDATION", "The active policy changed after this recommendation was created");
        }
        Map<String, Object> applied = rateLimiter.updatePolicy(
                (Integer) item.proposedValue.get("capacity"),
                ((Number) item.proposedValue.get("refillPerSecond")).doubleValue());
        item.status = "APPLIED";
        item.appliedAt = Instant.now();
        item.appliedValue = Map.of("capacity", applied.get("capacity"),
                "refillPerSecond", applied.get("refillPerSecond"));
        events.add("CONFIG_CHANGE_APPLIED", "INFO", "gateway-recommendations", null,
                requestId, "An approved rate-limit policy was applied",
                Map.of("recommendationId", id, "appliedValue", item.appliedValue,
                        "reviewedBy", item.reviewedBy));
        return item.toMap();
    }

    private Recommendation pending(String id) {
        Recommendation item = items.get(id);
        if (item == null) throw new ApiException(404, "RECOMMENDATION_NOT_FOUND", "Recommendation not found: " + id);
        if (!"PENDING_APPROVAL".equals(item.status)) {
            throw new ApiException(409, "INVALID_RECOMMENDATION_STATE", "Recommendation is " + item.status);
        }
        return item;
    }

    private void makeRoom() {
        if (items.size() < MAX_ITEMS) return;
        var iterator = items.entrySet().iterator();
        while (iterator.hasNext()) {
            String status = iterator.next().getValue().status;
            if ("APPLIED".equals(status) || "REJECTED".equals(status)) iterator.remove();
            if (items.size() < MAX_ITEMS) return;
        }
        throw new ApiException(503, "RECOMMENDATION_CAPACITY", "Recommendation history is full of pending items");
    }

    private static Map<String, Object> policyValue(Object value) {
        if (!(value instanceof Map<?, ?> proposed) || proposed.size() != 2
                || !proposed.containsKey("capacity") || !proposed.containsKey("refillPerSecond")) {
            throw badRequest("INVALID_POLICY", "proposedValue must contain only capacity and refillPerSecond");
        }
        double rawCapacity = finiteNumber(proposed.get("capacity"), "INVALID_POLICY");
        double refill = finiteNumber(proposed.get("refillPerSecond"), "INVALID_POLICY");
        if (rawCapacity < 1 || rawCapacity > 1_000_000 || rawCapacity != Math.floor(rawCapacity)
                || refill < 0.001 || refill > 10_000) {
            throw badRequest("INVALID_POLICY", "capacity or refillPerSecond is outside the allowed range");
        }
        return Map.of("capacity", (int) rawCapacity, "refillPerSecond", refill);
    }

    private static List<String> stringList(Object value, String code, int limit, int maxLength, boolean required) {
        if (value == null && !required) return List.of();
        if (!(value instanceof List<?> list) || list.size() > limit || (required && list.isEmpty())) {
            throw badRequest(code, "Expected a list containing at most " + limit + " items");
        }
        List<String> result = new ArrayList<>();
        for (Object element : list) {
            if (!(element instanceof String text) || text.isBlank() || text.length() > maxLength) {
                throw badRequest(code, "List items must be non-empty strings up to " + maxLength + " characters");
            }
            result.add(text.trim());
        }
        return result.stream().distinct().toList();
    }

    private static String requiredText(Object value, String code, int max) {
        if (!(value instanceof String text) || text.isBlank() || text.length() > max) {
            throw badRequest(code, "Text is required and must be at most " + max + " characters");
        }
        return text;
    }

    private static String optionalText(Object value, String code, int max) {
        if (value == null) return "";
        if (!(value instanceof String text) || text.length() > max) {
            throw badRequest(code, "Text must be at most " + max + " characters");
        }
        return text.trim();
    }

    private static String reviewer(String value) {
        if (value == null || value.isBlank() || value.length() > 80) {
            throw badRequest("INVALID_REVIEWER", "Reviewer must be 1 to 80 characters");
        }
        return value.trim();
    }

    private static double finiteNumber(Object value, String code) {
        if (!(value instanceof Number number) || !Double.isFinite(number.doubleValue())) {
            throw badRequest(code, "Expected a finite number");
        }
        return number.doubleValue();
    }

    private static ApiException badRequest(String code, String message) { return new ApiException(400, code, message); }

    private static final class Recommendation {
        private final String recommendationId;
        private final String origin;
        private final Map<String, Object> currentValue;
        private final Map<String, Object> proposedValue;
        private final String rationale;
        private final String expectedBenefit;
        private final Double confidence;
        private final List<String> risks;
        private final List<String> evidence;
        private final Instant createdAt;
        private String status = "PENDING_APPROVAL";
        private Instant approvedAt;
        private Instant rejectedAt;
        private Instant appliedAt;
        private String reviewedBy;
        private Map<String, Object> appliedValue;

        private Recommendation(String id, String origin, Map<String, Object> currentValue,
                Map<String, Object> proposedValue, String rationale, String expectedBenefit,
                Double confidence, List<String> risks, List<String> evidence, Instant createdAt) {
            this.recommendationId = id;
            this.origin = origin;
            this.currentValue = currentValue;
            this.proposedValue = proposedValue;
            this.rationale = rationale;
            this.expectedBenefit = expectedBenefit;
            this.confidence = confidence;
            this.risks = risks;
            this.evidence = evidence;
            this.createdAt = createdAt;
        }

        private Map<String, Object> toMap() {
            Map<String, Object> value = new LinkedHashMap<>();
            value.put("recommendationId", recommendationId);
            value.put("actionType", "CHANGE_RATE_LIMIT_POLICY");
            value.put("origin", origin);
            value.put("status", status);
            value.put("currentValue", currentValue);
            value.put("proposedValue", proposedValue);
            value.put("appliedValue", appliedValue);
            value.put("rationale", rationale);
            value.put("expectedBenefit", expectedBenefit);
            value.put("confidence", confidence);
            value.put("risks", risks);
            value.put("evidence", evidence);
            value.put("createdAt", createdAt);
            value.put("approvedAt", approvedAt);
            value.put("rejectedAt", rejectedAt);
            value.put("appliedAt", appliedAt);
            value.put("reviewedBy", reviewedBy);
            return value;
        }
    }
}
