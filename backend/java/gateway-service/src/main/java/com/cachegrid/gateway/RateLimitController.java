package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.EventStore;
import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/rate-limits")
public class RateLimitController {
    private final TokenBucketRateLimiter limiter;
    private final EventStore events;
    private final GatewayRequestMetrics requestMetrics;

    public RateLimitController(TokenBucketRateLimiter limiter, EventStore events, GatewayRequestMetrics requestMetrics) {
        this.limiter = limiter;
        this.events = events;
        this.requestMetrics = requestMetrics;
    }

    @GetMapping("/status")
    public Map<String, Object> status() { return limiter.snapshot(); }

    @GetMapping("/metrics")
    public Map<String, Object> metrics() { return limiter.snapshot(); }

    @PutMapping("/policies/default")
    public Map<String, Object> update(@Valid @RequestBody PolicyUpdate update, HttpServletRequest request) {
        Map<String, Object> policy = limiter.updatePolicy(update.capacity(), update.refillPerSecond());
        events.add("RATE_LIMIT_POLICY_UPDATED", "INFO", "gateway-rate-limits", null,
                request.getAttribute(RequestIdFilter.ATTRIBUTE).toString(),
                "The gateway rate-limit policy was updated", policy);
        return Map.of("policy", policy,
                "requestId", request.getAttribute(RequestIdFilter.ATTRIBUTE));
    }

    public void requireCapacity(HttpServletRequest request, HttpServletResponse response) {
        TokenBucketRateLimiter.Decision decision = limiter.consume(request.getRemoteAddr());
        requestMetrics.recordRateLimit(decision.allowed());
        response.setHeader("x-ratelimit-limit", Integer.toString(decision.limit()));
        response.setHeader("x-ratelimit-remaining", Integer.toString(decision.remaining()));
        if (!decision.allowed()) {
            response.setHeader("retry-after", Integer.toString(decision.retryAfterSeconds()));
            events.add("RATE_LIMIT_REJECTED", "WARN", "gateway-rate-limits", null,
                    String.valueOf(request.getAttribute(RequestIdFilter.ATTRIBUTE)),
                    "A cache request was rejected by the token bucket",
                    Map.of("limit", decision.limit(), "retryAfterSeconds", decision.retryAfterSeconds()));
            throw new ApiException(429, "RATE_LIMIT_EXCEEDED", "Too many cache requests",
                    Map.of("retryAfterSeconds", decision.retryAfterSeconds(), "limit", decision.limit()));
        }
    }

    public record PolicyUpdate(@Min(1) Integer capacity, @Positive Double refillPerSecond) { }
}
