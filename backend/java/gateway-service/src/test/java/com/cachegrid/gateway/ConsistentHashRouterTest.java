package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class ConsistentHashRouterTest {
    @Test
    void replicaRankingIsDeterministicAndContainsDistinctNodes() {
        GatewayProperties properties = new GatewayProperties();
        properties.setCacheNodes("one=http://localhost:8001,two=http://localhost:8002,three=http://localhost:8003");
        NodeRegistry registry = new NodeRegistry(properties, JsonMapper.builder().build());
        ConsistentHashRouter router = new ConsistentHashRouter(registry);

        var first = router.replicas("customer:42", 2).stream().map(NodeRegistry.NodeState::nodeId).toList();
        var second = router.replicas("customer:42", 2).stream().map(NodeRegistry.NodeState::nodeId).toList();

        assertThat(first).hasSize(2).doesNotHaveDuplicates();
        assertThat(second).containsExactlyElementsOf(first);
    }

    @Test
    void healthySelectionExcludesDownNodes() {
        GatewayProperties properties = new GatewayProperties();
        properties.setCacheNodes("one=http://localhost:8001,two=http://localhost:8002");
        NodeRegistry registry = new NodeRegistry(properties, JsonMapper.builder().build());
        registry.markSuccess("one");
        ConsistentHashRouter router = new ConsistentHashRouter(registry);

        assertThat(router.healthyRanked("key", null))
                .extracting(NodeRegistry.NodeState::nodeId)
                .containsExactly("one");
    }
}
