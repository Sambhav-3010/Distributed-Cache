package com.cachegrid.cachenode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.cachegrid.common.EventStore;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class CacheServiceTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void lruEvictsTheLeastRecentlyUsedEntry() {
        CacheService cache = cache("LRU", 2, "");
        cache.put("first", "one", null);
        cache.put("second", "two", null);
        cache.get("first");

        cache.put("third", "three", null);

        assertThat(cache.get("first")).isNotNull();
        assertThat(cache.get("second")).isNull();
        assertThat(cache.get("third")).isNotNull();
    }

    @Test
    void lfuEvictsTheLeastFrequentlyUsedEntry() {
        CacheService cache = cache("LFU", 2, "");
        cache.put("popular", "one", null);
        cache.put("rare", "two", null);
        cache.get("popular");

        cache.put("new", "three", null);

        assertThat(cache.get("popular")).isNotNull();
        assertThat(cache.get("rare")).isNull();
        assertThat(cache.get("new")).isNotNull();
    }

    @Test
    void overwriteDoesNotConsumeAnotherCapacitySlot() {
        CacheService cache = cache("LRU", 1, "");
        cache.put("key", "first", null);

        cache.put("key", "updated", null);

        assertThat(cache.size()).isEqualTo(1);
        assertThat(cache.get("key").value()).isEqualTo("updated");
    }

    @Test
    void configuredSnapshotIsRestoredAfterServiceRecreation() {
        String snapshot = temporaryDirectory.resolve("cache.json").toString();
        CacheService first = cache("LRU", 2, snapshot);
        first.put("persisted", "value", null);

        CacheService restarted = cache("LRU", 2, snapshot);

        assertThat(restarted.get("persisted").value()).isEqualTo("value");
    }

    private CacheService cache(String policy, int capacity, String persistencePath) {
        CacheNodeProperties properties = new CacheNodeProperties();
        properties.setEvictionPolicy(policy);
        properties.setCapacity(capacity);
        properties.setDefaultTtlSeconds(0);
        properties.setPersistencePath(persistencePath);
        return new CacheService(properties, new CacheMetricsService(), mock(EventStore.class),
                JsonMapper.builder().build());
    }
}
