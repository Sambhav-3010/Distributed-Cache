package com.cachegrid.cachenode;

import java.time.Instant;

public record CacheEntry(
        String key,
        String value,
        Instant createdAt,
        Instant lastAccessedAt,
        Instant expiresAt,
        long frequency) {
}
