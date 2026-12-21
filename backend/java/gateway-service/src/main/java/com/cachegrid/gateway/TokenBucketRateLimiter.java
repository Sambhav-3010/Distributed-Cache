package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.dao.DataAccessException;

@Service
public class TokenBucketRateLimiter {
    private static final int MAX_CLIENT_BUCKETS = 10_000;
    private final Map<String, Bucket> buckets = new LinkedHashMap<>();
    private int capacity;
    private double refillPerSecond;
    private long allowed;
    private long rejected;
    private final RedisRateLimitStore redisStore;

    @Autowired
    public TokenBucketRateLimiter(
            @Value("${cachegrid.rate-limit-capacity:60}") int capacity,
            @Value("${cachegrid.rate-limit-refill-per-second:1}") double refillPerSecond,
            GatewayProperties properties, ObjectProvider<StringRedisTemplate> redisProvider) {
        this.capacity = Math.max(1, capacity);
        this.refillPerSecond = Math.max(0.001, refillPerSecond);
        if ("redis".equalsIgnoreCase(properties.getRateLimitStore())) {
            StringRedisTemplate redis = redisProvider.getIfAvailable();
            if (redis == null) throw new IllegalStateException("Redis rate limiting is enabled without a Redis client");
            this.redisStore = new RedisRateLimitStore(redis, properties.getRateLimitRedisPrefix(),
                    properties.getClusterId(), this.capacity, this.refillPerSecond);
        } else {
            this.redisStore = null;
        }
    }

    public TokenBucketRateLimiter(int capacity, double refillPerSecond) {
        this.capacity = Math.max(1, capacity);
        this.refillPerSecond = Math.max(0.001, refillPerSecond);
        this.redisStore = null;
    }

    public Decision consume(String client) {
        if (redisStore != null) {
            try { return redisStore.consume(client); }
            catch (DataAccessException error) { throw storeUnavailable(); }
        }
        synchronized (this) {
            long now = System.currentTimeMillis();
            Bucket bucket = buckets.computeIfAbsent(client, ignored -> new Bucket(capacity, now));
            while (buckets.size() > MAX_CLIENT_BUCKETS) {
                String oldestClient = buckets.keySet().iterator().next();
                if (!oldestClient.equals(client) || buckets.size() > 1) buckets.remove(oldestClient);
                else break;
            }
            double elapsed = Math.max(0, now - bucket.updatedAt) / 1000.0;
            bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerSecond);
            bucket.updatedAt = now;
            boolean accepted = bucket.tokens >= 1;
            if (accepted) {
                bucket.tokens -= 1;
                allowed++;
            } else {
                rejected++;
            }
            int retryAfter = accepted ? 0 : Math.max(1, (int) Math.ceil((1 - bucket.tokens) / refillPerSecond));
            return new Decision(accepted, capacity, (int) bucket.tokens, retryAfter);
        }
    }

    public Map<String, Object> updatePolicy(Integer nextCapacity, Double nextRefill) {
        if (redisStore != null) {
            try { return redisStore.updatePolicy(nextCapacity, nextRefill); }
            catch (DataAccessException error) { throw storeUnavailable(); }
        }
        synchronized (this) {
            if (nextCapacity != null) capacity = nextCapacity;
            if (nextRefill != null) refillPerSecond = nextRefill;
            buckets.values().forEach(bucket -> bucket.tokens = Math.min(bucket.tokens, capacity));
            return policy();
        }
    }

    public Map<String, Object> policy() {
        if (redisStore != null) {
            try { return redisStore.policy(); }
            catch (DataAccessException error) { throw storeUnavailable(); }
        }
        synchronized (this) {
            return Map.of("id", "default", "capacity", capacity,
                    "refillPerSecond", refillPerSecond, "storage", "process-local");
        }
    }

    public Map<String, Object> snapshot() {
        if (redisStore != null) {
            try { return redisStore.snapshot(); }
            catch (DataAccessException error) { throw storeUnavailable(); }
        }
        synchronized (this) {
            Map<String, Object> clients = new LinkedHashMap<>();
            buckets.forEach((client, bucket) -> clients.put(client, Map.of(
                    "remaining", (int) bucket.tokens,
                    "lastRefillAt", Instant.ofEpochMilli(bucket.updatedAt))));
            return Map.of("policy", policy(), "clients", clients,
                    "allowed", allowed, "rejected", rejected);
        }
    }

    public record Decision(boolean allowed, int limit, int remaining, int retryAfterSeconds) { }

    private static ApiException storeUnavailable() {
        return new ApiException(503, "RATE_LIMIT_STORE_UNAVAILABLE",
                "The shared rate-limit store is unavailable");
    }

    private static final class Bucket {
        private double tokens;
        private long updatedAt;

        private Bucket(double tokens, long updatedAt) {
            this.tokens = tokens;
            this.updatedAt = updatedAt;
        }
    }
}
