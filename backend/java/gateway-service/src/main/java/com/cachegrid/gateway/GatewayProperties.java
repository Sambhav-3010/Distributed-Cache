package com.cachegrid.gateway;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "cachegrid")
public class GatewayProperties {
    private String clusterId = "cachegrid-local";
    private String cacheNodes = "node-1=http://localhost:8000";
    private int replicationFactor = 1;
    private int healthIntervalMs = 5_000;
    private int healthTimeoutMs = 1_500;
    private int failureThreshold = 3;
    private int routerTimeoutMs = 3_000;
    private String recommendationPersistencePath = "data/recommendations.json";
    private String replicaRepairPersistencePath = "data/repairs.json";
    private int replicaRepairIntervalMs = 5_000;
    private String rateLimitStore = "local";
    private String rateLimitRedisPrefix = "cachegrid";

    public String getClusterId() {
        return clusterId;
    }

    public void setClusterId(String clusterId) {
        this.clusterId = clusterId;
    }

    public String getCacheNodes() {
        return cacheNodes;
    }

    public void setCacheNodes(String cacheNodes) {
        this.cacheNodes = cacheNodes;
    }

    public int getReplicationFactor() {
        return replicationFactor;
    }

    public void setReplicationFactor(int replicationFactor) {
        this.replicationFactor = replicationFactor;
    }

    public int getHealthIntervalMs() {
        return healthIntervalMs;
    }

    public void setHealthIntervalMs(int healthIntervalMs) {
        this.healthIntervalMs = healthIntervalMs;
    }

    public int getHealthTimeoutMs() {
        return healthTimeoutMs;
    }

    public void setHealthTimeoutMs(int healthTimeoutMs) {
        this.healthTimeoutMs = healthTimeoutMs;
    }

    public int getFailureThreshold() {
        return failureThreshold;
    }

    public void setFailureThreshold(int failureThreshold) {
        this.failureThreshold = failureThreshold;
    }

    public int getRouterTimeoutMs() {
        return routerTimeoutMs;
    }

    public void setRouterTimeoutMs(int routerTimeoutMs) {
        this.routerTimeoutMs = routerTimeoutMs;
    }

    public String getRecommendationPersistencePath() {
        return recommendationPersistencePath;
    }

    public void setRecommendationPersistencePath(String recommendationPersistencePath) {
        this.recommendationPersistencePath = recommendationPersistencePath;
    }

    public String getReplicaRepairPersistencePath() {
        return replicaRepairPersistencePath;
    }

    public void setReplicaRepairPersistencePath(String replicaRepairPersistencePath) {
        this.replicaRepairPersistencePath = replicaRepairPersistencePath;
    }

    public int getReplicaRepairIntervalMs() {
        return replicaRepairIntervalMs;
    }

    public void setReplicaRepairIntervalMs(int replicaRepairIntervalMs) {
        this.replicaRepairIntervalMs = replicaRepairIntervalMs;
    }

    public String getRateLimitStore() {
        return rateLimitStore;
    }

    public void setRateLimitStore(String rateLimitStore) {
        this.rateLimitStore = rateLimitStore;
    }

    public String getRateLimitRedisPrefix() {
        return rateLimitRedisPrefix;
    }

    public void setRateLimitRedisPrefix(String rateLimitRedisPrefix) {
        this.rateLimitRedisPrefix = rateLimitRedisPrefix;
    }
}
