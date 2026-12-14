package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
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

    public RateLimitController(TokenBucketRateLimiter limiter) { this.limiter = limiter; }

    @GetMapping("/status")
    public Map<String, Object> status() { return limiter.snapshot(); }

    @GetMapping("/metrics")
    public Map<String, Object> metrics() { return limiter.snapshot(); }

    @PutMapping("/policies/default")
    public Map<String, Object> update(@Valid @RequestBody PolicyUpdate update, HttpServletRequest request) {
        return Map.of("policy", limiter.updatePolicy(update.capacity(), update.refillPerSecond()),
                "requestId", request.getAttribute(RequestIdFilter.ATTRIBUTE));
    }

    public void requireCapacity(HttpServletRequest request, HttpServletResponse response) {
        TokenBucketRateLimiter.Decision decision = limiter.consume(request.getRemoteAddr());
        response.setHeader("x-ratelimit-limit", Integer.toString(decision.limit()));
        response.setHeader("x-ratelimit-remaining", Integer.toString(decision.remaining()));
        if (!decision.allowed()) {
            response.setHeader("retry-after", Integer.toString(decision.retryAfterSeconds()));
            throw new ApiException(429, "RATE_LIMIT_EXCEEDED", "Too many cache requests",
                    Map.of("retryAfterSeconds", decision.retryAfterSeconds(), "limit", decision.limit()));
        }
    }

    public record PolicyUpdate(@Min(1) Integer capacity, @Positive Double refillPerSecond) { }
}
