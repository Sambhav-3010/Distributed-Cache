package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import com.cachegrid.common.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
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

@RestController
@RequestMapping("/api/v1/cache")
public class GatewayCacheController {
    private final GatewayCacheService cache;

    public GatewayCacheController(GatewayCacheService cache) {
        this.cache = cache;
    }

    @PutMapping("/{key}")
    public ResponseEntity<Object> put(@PathVariable String key,
            @Valid @RequestBody CacheWriteRequest body, HttpServletRequest request) {
        GatewayCacheService.OperationResult result = cache.put(
                validateKey(key), body.value(), body.ttlSeconds(), requestId(request));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @GetMapping("/{key}")
    public ResponseEntity<Object> get(@PathVariable String key, HttpServletRequest request) {
        GatewayCacheService.OperationResult result = cache.get(validateKey(key), requestId(request));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    @DeleteMapping("/{key}")
    public ResponseEntity<Object> delete(@PathVariable String key, HttpServletRequest request) {
        GatewayCacheService.OperationResult result = cache.delete(validateKey(key), requestId(request));
        return ResponseEntity.status(result.status()).body(result.body());
    }

    private static String validateKey(String key) {
        if (key == null || key.isBlank()) {
            throw new ApiException(400, "INVALID_INPUT", "Key must not be null or empty");
        }
        return key.trim();
    }

    private static String requestId(HttpServletRequest request) {
        Object requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        return requestId == null ? "unknown" : requestId.toString();
    }

    public record CacheWriteRequest(@NotNull String value, @Positive Double ttlSeconds) { }
}
