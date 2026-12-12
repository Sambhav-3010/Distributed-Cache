package com.cachegrid.gateway;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class ConsistentHashRouter {
    private final NodeRegistry registry;

    public ConsistentHashRouter(NodeRegistry registry) {
        this.registry = registry;
    }

    public List<NodeRegistry.NodeState> ranked(String key) {
        return registry.allNodes().stream()
                .sorted(Comparator.comparing((NodeRegistry.NodeState node) -> score(key, node.nodeId())).reversed())
                .toList();
    }

    public List<NodeRegistry.NodeState> replicas(String key, int factor) {
        return ranked(key).stream().limit(Math.max(0, factor)).toList();
    }

    public List<NodeRegistry.NodeState> healthyRanked(String key, String excludedNodeId) {
        return ranked(key).stream()
                .filter(NodeRegistry.NodeState::isHealthy)
                .filter(node -> excludedNodeId == null || !excludedNodeId.equals(node.nodeId()))
                .toList();
    }

    private static String score(String key, String nodeId) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256")
                    .digest((key + "\0" + nodeId).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte value : hash) hex.append(String.format("%02x", value));
            return hex.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }
}
