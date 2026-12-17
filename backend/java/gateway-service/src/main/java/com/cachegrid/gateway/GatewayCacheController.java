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
        GatewayCacheService.OperationResult result = measure("put", requestId(request), () -> cache.put(
                validateKey(key), body.value(), body.ttlSeconds(), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @GetMapping("/{key}")
    public ResponseEntity<Object> get(@PathVariable String key, HttpServletRequest request, HttpServletResponse response) {
        rateLimits.requireCapacity(request, response);
        GatewayCacheService.OperationResult result = measure("get", requestId(request),
                () -> cache.get(validateKey(key), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @DeleteMapping("/{key}")
    public ResponseEntity<Object> delete(@PathVariable String key, HttpServletRequest request, HttpServletResponse response) {
        rateLimits.requireCapacity(request, response);
        GatewayCacheService.OperationResult result = measure("delete", requestId(request),
                () -> cache.delete(validateKey(key), requestId(request)));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    private static String validateKey(String key) {
        if (key == null || key.isBlank()) {
            throw new ApiException(400, "INVALID_INPUT", "Key must not be null or empty");
        }
        return key.trim();
    }

    private GatewayCacheService.OperationResult measure(String operationName, String requestId,
            Supplier<GatewayCacheService.OperationResult> operation) {
        long started = System.nanoTime();
        boolean success = false;
        try {
            GatewayCacheService.OperationResult result = operation.get();
            success = result.status() < 400 || result.status() == 404;
            recordEvent(operationName, success, result.status(), requestId);
            return result;
        } catch (RuntimeException error) {
            int status = error instanceof ApiException apiError ? apiError.status() : 500;
            recordEvent(operationName, false, status, requestId);
            throw error;
        } finally {
            metrics.recordRequest(operationName, success ? "success" : "error",
                    (System.nanoTime() - started) / 1_000_000.0);
        }
    }

    private void recordEvent(String operation, boolean succeeded, int status, String requestId) {
        events.add("CACHE_" + operation.toUpperCase() + (succeeded ? "_SUCCEEDED" : "_FAILED"),
                succeeded ? "INFO" : "WARN", "gateway-cache", null, requestId,
                "Cache " + operation + (succeeded ? " completed" : " failed"),
                java.util.Map.of("httpStatus", status));
    }

    private static String requestId(HttpServletRequest request) {
        Object requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        return requestId == null ? "unknown" : requestId.toString();
    }

    public record CacheWriteRequest(@NotNull String value, @Positive Double ttlSeconds) { }
}
