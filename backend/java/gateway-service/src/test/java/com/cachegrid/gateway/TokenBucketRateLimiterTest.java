package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TokenBucketRateLimiterTest {
    @Test
    void eachClientStartsWithCapacityAndRequestsBeyondItAreRejected() {
        TokenBucketRateLimiter limiter = new TokenBucketRateLimiter(2, 0.001);

        assertThat(limiter.consume("client-a").allowed()).isTrue();
        assertThat(limiter.consume("client-a").allowed()).isTrue();
        TokenBucketRateLimiter.Decision rejected = limiter.consume("client-a");

        assertThat(rejected.allowed()).isFalse();
        assertThat(rejected.retryAfterSeconds()).isGreaterThanOrEqualTo(1);
        assertThat(limiter.consume("client-b").allowed()).isTrue();
        assertThat(limiter.snapshot().get("allowed")).isEqualTo(3L);
        assertThat(limiter.snapshot().get("rejected")).isEqualTo(1L);
    }

    @Test
    void loweringCapacityClampsExistingBuckets() {
        TokenBucketRateLimiter limiter = new TokenBucketRateLimiter(5, 0.001);
        limiter.consume("client-a");

        limiter.updatePolicy(1, 0.001);

        assertThat(limiter.policy().get("capacity")).isEqualTo(1);
        assertThat(limiter.consume("client-a").limit()).isEqualTo(1);
    }
}
