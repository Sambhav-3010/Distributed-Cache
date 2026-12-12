package com.cachegrid.cachenode;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping({"/cache", "/api/v1/cache"})
public class CacheController {
    private final CacheService cache;
    private final CacheMetricsService metrics;
    private final CacheNodeProperties properties;

    public CacheController(CacheService cache, CacheMetricsService metrics, CacheNodeProperties properties) {
        this.cache = cache;
        this.metrics = metrics;
        this.properties = properties;
    }

    @PostMapping
    public ResponseEntity<CacheEntryResponse> legacyPut(
            @RequestParam String key,
            @RequestParam String value,
            @RequestParam(required = false) Double ttlSeconds,
            HttpServletRequest request) {
        return putEntry(key, value, ttlSeconds, request);
    }

    @PutMapping("/{key}")
    public ResponseEntity<CacheEntryResponse> put(
            @PathVariable String key,
            @Valid @RequestBody CacheWriteRequest body,
            HttpServletRequest request) {
        return putEntry(key, body.value(), body.ttlSeconds(), request);
    }

    @GetMapping("/{key}")
    public CacheEntryResponse get(@PathVariable String key, HttpServletRequest request) {
        long started = System.nanoTime();
        try {
            CacheEntry entry = cache.get(validateKey(key));
            if (entry == null) {
                metrics.recordRequest("get", "miss", elapsedMs(started));
                throw new ApiException(404, "CACHE_KEY_NOT_FOUND", "Key not found: " + key);
            }
            metrics.recordRequest("get", "hit", elapsedMs(started));
            return response(entry, request);
        } catch (ApiException error) {
            if (!"CACHE_KEY_NOT_FOUND".equals(error.code())) {
                metrics.recordRequest("get", "error", elapsedMs(started));
            }
            throw error;
        } catch (RuntimeException error) {
            metrics.recordRequest("get", "error", elapsedMs(started));
            throw error;
        }
    }

    @DeleteMapping("/{key}")
    public ResponseEntity<Void> delete(@PathVariable String key) {
        long started = System.nanoTime();
        try {
            boolean deleted = cache.delete(validateKey(key));
            metrics.recordRequest("delete", deleted ? "deleted" : "miss", elapsedMs(started));
            if (!deleted) throw new ApiException(404, "CACHE_KEY_NOT_FOUND", "Key not found: " + key);
            return ResponseEntity.noContent().build();
        } catch (ApiException error) {
            if (!"CACHE_KEY_NOT_FOUND".equals(error.code())) {
                metrics.recordRequest("delete", "error", elapsedMs(started));
            }
            throw error;
        } catch (RuntimeException error) {
            metrics.recordRequest("delete", "error", elapsedMs(started));
            throw error;
        }
    }

    private ResponseEntity<CacheEntryResponse> putEntry(
            String key, String value, Double ttlSeconds, HttpServletRequest request) {
        long started = System.nanoTime();
        try {
            String normalizedKey = validateKey(key);
            if (value == null) throw new ApiException(400, "INVALID_INPUT", "Value must not be null");
            if (ttlSeconds != null && (!Double.isFinite(ttlSeconds) || ttlSeconds <= 0)) {
                throw new ApiException(400, "INVALID_TTL", "ttlSeconds must be a positive number");
            }
            CacheEntry entry = cache.put(normalizedKey, value, ttlSeconds);
            metrics.recordRequest("put", "stored", elapsedMs(started));
            return ResponseEntity.status(HttpStatus.CREATED).body(response(entry, request));
        } catch (RuntimeException error) {
            metrics.recordRequest("put", "error", elapsedMs(started));
            throw error;
        }
    }

    private static String validateKey(String key) {
        if (key == null || key.isBlank()) throw new ApiException(400, "INVALID_INPUT", "Key must not be null or empty");
        return key.trim();
    }

    private CacheEntryResponse response(CacheEntry entry, HttpServletRequest request) {
        Object requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        return new CacheEntryResponse(entry.key(), entry.value(), entry.createdAt(), entry.lastAccessedAt(),
                entry.expiresAt(), entry.frequency(), properties.getNodeId(),
                requestId == null ? null : requestId.toString());
    }

    private static double elapsedMs(long started) { return (System.nanoTime() - started) / 1_000_000.0; }

    public record CacheWriteRequest(@NotNull String value, @Positive Double ttlSeconds) { }

    public record CacheEntryResponse(
            String key, String value, java.time.Instant createdAt, java.time.Instant lastAccessedAt,
            java.time.Instant expiresAt, long frequency, String nodeId, String requestId) { }
}
