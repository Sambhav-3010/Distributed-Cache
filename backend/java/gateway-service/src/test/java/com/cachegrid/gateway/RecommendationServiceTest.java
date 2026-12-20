package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import com.cachegrid.common.EventStore;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

class RecommendationServiceTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void approvedRecommendationAndLifecycleSurviveGatewayRestart() {
        GatewayProperties properties = properties(temporaryDirectory.resolve("recommendations.json"));
        RecommendationService first = service(properties);
        Map<String, Object> created = first.create(request(), "request-1");
        String id = (String) created.get("recommendationId");
        first.approve(id, "reviewer-1", "request-2");

        RecommendationService restarted = service(properties);
        Map<String, Object> restored = restarted.list(10).getFirst();

        assertThat(restored.get("recommendationId")).isEqualTo(id);
        assertThat(restored.get("status")).isEqualTo("APPROVED");
        assertThat(restored.get("reviewedBy")).isEqualTo("reviewer-1");
    }

    private static GatewayProperties properties(Path path) {
        GatewayProperties properties = new GatewayProperties();
        properties.setRecommendationPersistencePath(path.toString());
        return properties;
    }

    private static RecommendationService service(GatewayProperties properties) {
        return new RecommendationService(new TokenBucketRateLimiter(60, 1), new EventStore(100),
                properties, JsonMapper.builder().build());
    }

    private static Map<String, Object> request() {
        return Map.of(
                "actionType", "CHANGE_RATE_LIMIT_POLICY",
                "proposedValue", Map.of("capacity", 120, "refillPerSecond", 2.0),
                "rationale", "Observed sustained rejection volume",
                "expectedBenefit", "Reduce requests rejected under normal peak load",
                "confidence", 0.6,
                "risks", List.of("May increase backend traffic"),
                "evidence", List.of("evt-123"),
                "origin", "AI");
    }
}
