package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;

class RedisRateLimitStoreTest {
    @Test
    @EnabledIfSystemProperty(named = "cachegrid.redis.integration-tests", matches = "true")
    void independentGatewaysShareBucketsAndPolicyThroughRedis() {
        LettuceConnectionFactory factory = new LettuceConnectionFactory("localhost", 6379);
        factory.afterPropertiesSet();
        try {
            StringRedisTemplate redis = new StringRedisTemplate(factory);
            redis.afterPropertiesSet();
            String prefix = "cachegrid-test-" + UUID.randomUUID();
            RedisRateLimitStore firstGateway = new RedisRateLimitStore(redis, prefix, "cluster", 1, 0.001);
            RedisRateLimitStore secondGateway = new RedisRateLimitStore(redis, prefix, "cluster", 1, 0.001);

            assertThat(firstGateway.consume("client-hash").allowed()).isTrue();
            assertThat(secondGateway.consume("client-hash").allowed()).isFalse();
            secondGateway.updatePolicy(2, null);

            assertThat(firstGateway.policy().get("capacity")).isEqualTo(2);
            assertThat(firstGateway.consume("client-hash").limit()).isEqualTo(2);
        } finally {
            factory.destroy();
        }
    }
}
