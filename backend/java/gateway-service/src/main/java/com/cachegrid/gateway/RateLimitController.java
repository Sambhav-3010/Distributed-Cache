package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.EventStore;
import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import java.util.Map;
import java.util.LinkedHashMap;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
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
        Map<String, Object> audit = new LinkedHashMap<>(policy);
        Object operatorId = request.getAttribute(OperatorAuthorizationInterceptor.OPERATOR_ID_ATTRIBUTE);
        if (operatorId != null) audit.put("operatorId", operatorId.toString());
        events.add("RATE_LIMIT_POLICY_UPDATED", "INFO", "gateway-rate-limits", null,
                request.getAttribute(RequestIdFilter.ATTRIBUTE).toString(),
                "The gateway rate-limit policy was updated", audit);
        return Map.of("policy", policy,
                "requestId", request.getAttribute(RequestIdFilter.ATTRIBUTE));
    }

    public void requireCapacity(HttpServletRequest request, HttpServletResponse response) {
        boolean apiKey = request.getHeader("x-api-key") != null && !request.getHeader("x-api-key").isBlank();
        String identity = apiKey ? request.getHeader("x-api-key") : request.getRemoteAddr();
        String clientHash = hashClient(identity == null ? "anonymous" : identity);
        TokenBucketRateLimiter.Decision decision = limiter.consume(clientHash);
        requestMetrics.recordRateLimit(decision.allowed());
        response.setHeader("x-ratelimit-limit", Integer.toString(decision.limit()));
        response.setHeader("x-ratelimit-remaining", Integer.toString(decision.remaining()));
        if (!decision.allowed()) {
            response.setHeader("retry-after", Integer.toString(decision.retryAfterSeconds()));
            events.add("RATE_LIMIT_REJECTED", "WARN", "gateway-rate-limits", null,
                    String.valueOf(request.getAttribute(RequestIdFilter.ATTRIBUTE)),
                    "A cache request was rejected by the token bucket",
                    Map.of("limit", decision.limit(), "retryAfterSeconds", decision.retryAfterSeconds(),
                            "clientType", apiKey ? "api-key" : "ip", "clientHash", clientHash));
            throw new ApiException(429, "RATE_LIMIT_EXCEEDED", "Too many cache requests",
                    Map.of("retryAfterSeconds", decision.retryAfterSeconds(), "limit", decision.limit()));
        }
    }

    private static String hashClient(String identity) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(identity.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 8);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }

    public record PolicyUpdate(@Min(1) @Max(1_000_000) Integer capacity,
            @DecimalMin("0.001") @DecimalMax("10000") Double refillPerSecond) { }
}
