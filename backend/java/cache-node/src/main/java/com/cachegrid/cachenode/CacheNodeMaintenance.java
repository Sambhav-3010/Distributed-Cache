package com.cachegrid.cachenode;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class CacheNodeMaintenance {
    private final CacheService cache;

    public CacheNodeMaintenance(CacheService cache) {
        this.cache = cache;
    }

    @Scheduled(fixedDelayString = "${cachegrid.cleanup-interval-ms:60000}")
    public void removeExpiredEntries() {
        cache.cleanupExpired();
    }
}
