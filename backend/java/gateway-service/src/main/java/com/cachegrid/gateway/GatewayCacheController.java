package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.EventStore;
import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.util.function.Supplier;

@RestController
@RequestMapping("/api/v1/cache")
public class GatewayCacheController {
    private final GatewayCacheService cache;
    private final GatewayRequestMetrics metrics;
    private final RateLimitController rateLimits;
    private final EventStore events;

    public GatewayCacheController(GatewayCacheService cache, GatewayRequestMetrics metrics,
            RateLimitController rateLimits, EventStore events) {
        this.cache = cache;
        this.metrics = metrics;
        this.rateLimits = rateLimits;
        this.events = events;
    }

    @PutMapping("/{key}")
    public ResponseEntity<Object> put(@PathVariable String key,
            @Valid @RequestBody CacheWriteRequest body, HttpServletRequest request, HttpServletResponse response) {
        rateLimits.requireCapacity(request, response);
        GatewayCacheService.OperationResult result = measure("put", () -> cache.put(
                validateKey(key), body.value(), body.ttlSeconds(), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @GetMapping("/{key}")
    public ResponseEntity<Object> get(@PathVariable String key, HttpServletRequest request, HttpServletResponse response) {
        rateLimits.requireCapacity(request, response);
        GatewayCacheService.OperationResult result = measure("get", () -> cache.get(validateKey(key), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @DeleteMapping("/{key}")
    public ResponseEntity<Object> delete(@PathVariable String key, HttpServletRequest request, HttpServletResponse response) {
        rateLimits.requireCapacity(request, response);
        GatewayCacheService.OperationResult result = measure("delete", () -> cache.delete(validateKey(key), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    private static String validateKey(String key) {
        if (key == null || key.isBlank()) {
            throw new ApiException(400, "INVALID_INPUT", "Key must not be null or empty");
        }
        return key.trim();
    }

    private GatewayCacheService.OperationResult measure(String operationName,
            Supplier<GatewayCacheService.OperationResult> operation) {
        long started = System.nanoTime();
        boolean success = false;
        try {
            GatewayCacheService.OperationResult result = operation.get();
            success = result.status() < 400;
            recordEvent(operationName, success, result.status());
            return result;
        } catch (RuntimeException error) {
            recordEvent(operationName, false, 500);
            throw error;
        } finally {
            metrics.record((System.nanoTime() - started) / 1_000_000.0, success);
        }
    }

    private void recordEvent(String operation, boolean succeeded, int status) {
        events.add("CACHE_" + operation.toUpperCase() + (succeeded ? "_SUCCEEDED" : "_FAILED"),
                succeeded ? "INFO" : "WARN", "gateway-cache", null, null,
                "Cache " + operation + (succeeded ? " completed" : " failed"),
                java.util.Map.of("httpStatus", status));
    }

    private static String requestId(HttpServletRequest request) {
        Object requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        return requestId == null ? "unknown" : requestId.toString();
    }

    public record CacheWriteRequest(@NotNull String value, @Positive Double ttlSeconds) { }
}
