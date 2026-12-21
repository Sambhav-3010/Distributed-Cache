package com.cachegrid.gateway;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

final class RedisRateLimitStore {
    private static final RedisScript<String> CONSUME = RedisScript.of("""
            local capacity = tonumber(redis.call('HGET', KEYS[1], 'capacity')) or tonumber(ARGV[1])
            local refill = tonumber(redis.call('HGET', KEYS[1], 'refillPerSecond')) or tonumber(ARGV[2])
            local nowParts = redis.call('TIME')
            local now = tonumber(nowParts[1]) * 1000 + math.floor(tonumber(nowParts[2]) / 1000)
            local tokens = tonumber(redis.call('HGET', KEYS[2], 'tokens')) or capacity
            local updated = tonumber(redis.call('HGET', KEYS[2], 'updatedAt')) or now
            tokens = math.min(capacity, tokens + math.max(0, now - updated) / 1000 * refill)
            local allowed = 0
            if tokens >= 1 then
              tokens = tokens - 1
              allowed = 1
              redis.call('HINCRBY', KEYS[1], 'allowed', 1)
            else
              redis.call('HINCRBY', KEYS[1], 'rejected', 1)
            end
            redis.call('HSET', KEYS[2], 'tokens', tokens, 'updatedAt', now)
            redis.call('EXPIRE', KEYS[2], ARGV[3])
            local retry = 0
            if allowed == 0 then retry = math.max(1, math.ceil((1 - tokens) / refill)) end
            return tostring(allowed) .. ':' .. tostring(math.floor(tokens)) .. ':' .. tostring(retry) .. ':' .. tostring(capacity)
            """, String.class);
    private static final RedisScript<Long> UPDATE_POLICY = RedisScript.of("""
            if ARGV[1] ~= '' then redis.call('HSET', KEYS[1], 'capacity', ARGV[1]) end
            if ARGV[2] ~= '' then redis.call('HSET', KEYS[1], 'refillPerSecond', ARGV[2]) end
            return 1
            """, Long.class);

    private final StringRedisTemplate redis;
    private final String policyKey;
    private final int defaultCapacity;
    private final double defaultRefill;

    RedisRateLimitStore(StringRedisTemplate redis, String prefix, String clusterId,
            int defaultCapacity, double defaultRefill) {
        this.redis = redis;
        this.policyKey = prefix + ":" + clusterId + ":rate-limits:default";
        this.defaultCapacity = defaultCapacity;
        this.defaultRefill = defaultRefill;
        redis.opsForHash().putIfAbsent(policyKey, "capacity", Integer.toString(defaultCapacity));
        redis.opsForHash().putIfAbsent(policyKey, "refillPerSecond", Double.toString(defaultRefill));
        redis.opsForHash().putIfAbsent(policyKey, "allowed", "0");
        redis.opsForHash().putIfAbsent(policyKey, "rejected", "0");
    }

    TokenBucketRateLimiter.Decision consume(String client) {
        String result = redis.execute(CONSUME, List.of(policyKey, bucketKey(client)),
                Integer.toString(defaultCapacity), Double.toString(defaultRefill),
                Long.toString(bucketTtlSeconds()));
        if (result == null) throw new IllegalStateException("Redis returned no rate-limit decision");
        String[] fields = result.split(":", -1);
        if (fields.length != 4) throw new IllegalStateException("Redis returned an invalid rate-limit decision");
        return new TokenBucketRateLimiter.Decision("1".equals(fields[0]), Integer.parseInt(fields[3]),
                Integer.parseInt(fields[1]), Integer.parseInt(fields[2]));
    }

    Map<String, Object> updatePolicy(Integer capacity, Double refillPerSecond) {
        redis.execute(UPDATE_POLICY, List.of(policyKey),
                capacity == null ? "" : capacity.toString(),
                refillPerSecond == null ? "" : refillPerSecond.toString());
        return policy();
    }

    Map<String, Object> policy() {
        Map<Object, Object> values = redis.opsForHash().entries(policyKey);
        int capacity = parseInt(values.get("capacity"), defaultCapacity);
        double refill = parseDouble(values.get("refillPerSecond"), defaultRefill);
        return Map.of("id", "default", "capacity", capacity,
                "refillPerSecond", refill, "storage", "redis");
    }

    Map<String, Object> snapshot() {
        Map<Object, Object> values = redis.opsForHash().entries(policyKey);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("policy", policy());
        result.put("clients", Map.of());
        result.put("allowed", parseLong(values.get("allowed")));
        result.put("rejected", parseLong(values.get("rejected")));
        return result;
    }

    private String bucketKey(String client) {
        return policyKey + ":bucket:" + sha256(client);
    }

    private long bucketTtlSeconds() {
        Map<String, Object> current = policy();
        double fullRefill = ((Number) current.get("capacity")).doubleValue()
                / ((Number) current.get("refillPerSecond")).doubleValue();
        return Math.max(60, Math.min(Integer.MAX_VALUE, (long) Math.ceil(fullRefill * 2)));
    }

    private static String sha256(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }

    private static int parseInt(Object value, int fallback) {
        try { return Integer.parseInt(String.valueOf(value)); }
        catch (NumberFormatException error) { return fallback; }
    }

    private static long parseLong(Object value) {
        try { return Long.parseLong(String.valueOf(value)); }
        catch (NumberFormatException error) { return 0; }
    }

    private static double parseDouble(Object value, double fallback) {
        try { return Double.parseDouble(String.valueOf(value)); }
        catch (NumberFormatException error) { return fallback; }
    }
}
