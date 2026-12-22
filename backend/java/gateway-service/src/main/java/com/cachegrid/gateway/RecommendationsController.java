package com.cachegrid.gateway;

import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/recommendations")
public class RecommendationsController {
    private final RecommendationService recommendations;

    public RecommendationsController(RecommendationService recommendations) {
        this.recommendations = recommendations;
    }

    @GetMapping
    public Map<String, Object> list(@RequestParam(defaultValue = "100") int limit, HttpServletRequest request) {
        return Map.of("recommendations", recommendations.list(limit), "requestId", requestId(request));
    }

    @PostMapping
    public Map<String, Object> create(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        return withRequestId(recommendations.create(body, requestId(request)), requestId(request));
    }

    @PostMapping("/{recommendationId}/approve")
    public Map<String, Object> approve(@PathVariable String recommendationId,
            @RequestBody(required = false) Map<String, Object> body, HttpServletRequest request) {
        return withRequestId(recommendations.approve(recommendationId,
                reviewer(body, request), requestId(request)), requestId(request));
    }

    @PostMapping("/{recommendationId}/reject")
    public Map<String, Object> reject(@PathVariable String recommendationId,
            @RequestBody(required = false) Map<String, Object> body, HttpServletRequest request) {
        return withRequestId(recommendations.reject(recommendationId,
                reviewer(body, request), requestId(request)), requestId(request));
    }

    @PostMapping("/{recommendationId}/apply")
    public Map<String, Object> apply(@PathVariable String recommendationId, HttpServletRequest request) {
        return withRequestId(recommendations.apply(recommendationId, requestId(request)), requestId(request));
    }

    private static String reviewer(Map<String, Object> body, HttpServletRequest request) {
        Object authenticated = request.getAttribute(OperatorAuthorizationInterceptor.OPERATOR_ID_ATTRIBUTE);
        if (authenticated instanceof String operatorId) return operatorId;
        Object value = body == null ? null : body.get("reviewer");
        return value instanceof String name ? name : "operator";
    }

    private static String requestId(HttpServletRequest request) {
        Object value = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        return value == null ? "unknown" : value.toString();
    }

    private static Map<String, Object> withRequestId(Map<String, Object> item, String requestId) {
        Map<String, Object> response = new LinkedHashMap<>(item);
        response.put("requestId", requestId);
        return response;
    }
}
