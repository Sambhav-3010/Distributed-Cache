import { newInvestigationId } from "@cachegrid/common/ids";
import { deriveMetricRates } from "@cachegrid/common/latency";

function sumMetric(nodes, key) {
  return nodes.reduce((sum, node) => sum + (node.metrics?.[key] ?? 0), 0);
}

export class MonitoringService {
  #registry;
  #gatewayMetrics;
  #rateLimiter;
  #events;
  #clusterId;
  #replicationFactor;
  #fetchImpl;
  #timeoutMs;

  constructor({
    registry,
    gatewayMetrics,
    rateLimiter,
    events,
    clusterId,
    replicationFactor = 1,
    timeoutMs = 1500,
    fetchImpl = globalThis.fetch,
  }) {
    this.#registry = registry;
    this.#gatewayMetrics = gatewayMetrics;
    this.#rateLimiter = rateLimiter;
    this.#events = events;
    this.#clusterId = clusterId;
    this.#replicationFactor = replicationFactor;
    this.#timeoutMs = timeoutMs;
    this.#fetchImpl = fetchImpl;
  }

  getClusterStatus() {
    const nodes = this.#registry.getNodes();
    return {
      generatedAt: new Date().toISOString(),
      clusterId: this.#clusterId,
      totalNodes: nodes.length,
      healthyNodes: nodes.filter((node) => node.status === "UP").length,
      nodes: nodes.map((node) => ({
        nodeId: node.nodeId,
        baseUrl: node.baseUrl,
        status: node.status,
        lastHeartbeatAt: node.lastHeartbeatAt,
        consecutiveFailures: node.consecutiveFailures,
        lastError: node.lastError,
        cache: node.cache,
      })),
    };
  }

  getReplicationStatus() {
    const nodes = this.#registry.getNodes();
    const healthyNodes = nodes.filter((node) => node.status === "UP").length;
    const effectiveFactor = Math.min(this.#replicationFactor, nodes.length);
    const gateway = this.#gatewayMetrics.snapshot();

    return {
      generatedAt: new Date().toISOString(),
      mode: effectiveFactor > 1 ? "SYNCHRONOUS" : "SINGLE_COPY",
      configuredFactor: this.#replicationFactor,
      effectiveFactor,
      totalNodes: nodes.length,
      healthyNodes,
      state:
        nodes.length < this.#replicationFactor
          ? "INSUFFICIENT_NODES"
          : healthyNodes < nodes.length
            ? "DEGRADED"
            : "HEALTHY",
      writesSucceeded: gateway.replicationWritesSucceededTotal,
      writesFailed: gateway.replicationWritesFailedTotal,
      partialWrites: gateway.replicationPartialWritesTotal,
      readsServedFromReplica: gateway.replicaReadsTotal,
      semantics: {
        writes: "A write succeeds only after every owner accepts it.",
        reads: "Reads try healthy owners in deterministic order and fall back to a replica.",
        recovery: "A returning in-memory node is not fully resynchronized automatically; reads can continue from its surviving replica.",
      },
    };
  }

  getClusterMetrics() {
    const nodes = this.#registry.getNodes();
    const nodesWithMetrics = nodes.filter((node) => node.metrics);
    const hitsTotal = sumMetric(nodesWithMetrics, "hitsTotal");
    const missesTotal = sumMetric(nodesWithMetrics, "missesTotal");
    const requestsTotal = sumMetric(nodesWithMetrics, "requestsTotal");
    const errorsTotal = sumMetric(nodesWithMetrics, "errorsTotal");
    const rates = deriveMetricRates({
      requestsTotal,
      hitsTotal,
      missesTotal,
      errorsTotal,
    });
    const gateway = this.#gatewayMetrics.snapshot();
    const healthyNodes = nodes.filter((node) => node.status === "UP").length;

    return {
      generatedAt: new Date().toISOString(),
      clusterId: this.#clusterId,
      cluster: {
        totalNodes: nodes.length,
        healthyNodes,
        nodeUp: healthyNodes,
        entries: sumMetric(nodesWithMetrics, "entries"),
        requestsTotal,
        hitsTotal,
        missesTotal,
        errorsTotal,
        evictionsTotal: sumMetric(nodesWithMetrics, "evictionsTotal"),
        expirationsTotal: sumMetric(nodesWithMetrics, "expirationsTotal"),
        ...rates,
        latency: gateway.latency,
        staleNodes: nodes.length - nodesWithMetrics.length,
      },
      gateway,
      rateLimits: {
        allowed: gateway.rateLimitAllowedTotal,
        rejected: gateway.rateLimitRejectedTotal,
        policy: this.#rateLimiter.policy,
      },
      nodes: nodes.map((node) => ({
        ...node,
        nodeUp: node.status === "UP" ? 1 : 0,
        metrics: node.metrics ?? null,
      })),
    };
  }

  async getEvents({
    limit = 100,
    severity,
    type,
    nodeId,
  } = {}) {
    const boundedLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
    const nodeEvents = await Promise.all(
      this.#registry
        .getNodes()
        .filter((node) => node.status === "UP")
        .map((node) => this.#fetchNodeEvents(node, boundedLimit)),
    );

    const merged = [...this.#events.list({ limit: 500 }), ...nodeEvents.flat()]
      .filter((event) => !severity || event.severity === severity)
      .filter((event) => !type || event.eventType === type)
      .filter((event) => !nodeId || event.nodeId === nodeId)
      .sort(
        (left, right) =>
          new Date(right.occurredAt).getTime() -
          new Date(left.occurredAt).getTime(),
      )
      .slice(0, boundedLimit);

    return {
      generatedAt: new Date().toISOString(),
      events: merged,
    };
  }

  subscribe(listener) {
    return this.#events.subscribe(listener);
  }

  async getEvidencePackage({
    investigationId,
    from,
    to,
    limit = 200,
  } = {}) {
    const eventResponse = await this.getEvents({ limit });
    const now = Date.now();
    const parsedTo = Date.parse(to);
    const parsedFrom = Date.parse(from);
    const toMs = Number.isFinite(parsedTo) ? parsedTo : now;
    const fromMs = Number.isFinite(parsedFrom)
      ? parsedFrom
      : toMs - 15 * 60 * 1000;
    const generatedAt = new Date().toISOString();
    const events = eventResponse.events.filter((event) => {
      const occurredAt = Date.parse(event.occurredAt);
      return Number.isFinite(occurredAt)
        ? occurredAt >= fromMs && occurredAt <= toMs
        : false;
    });
    const cluster = this.getClusterStatus();
    const metrics = this.getClusterMetrics();

    return {
      investigationId: investigationId || newInvestigationId(),
      generatedAt,
      timeRange: {
        from: new Date(fromMs).toISOString(),
        to: new Date(toMs).toISOString(),
      },
      facts: {
        cluster,
        metrics,
        events,
        configuration: {
          clusterId: this.#clusterId,
          rateLimit: { ...this.#rateLimiter.policy },
          replicationFactor: this.#replicationFactor,
        },
        freshness: {
          generatedAt,
          nodeHeartbeats: cluster.nodes.map((node) => ({
            nodeId: node.nodeId,
            status: node.status,
            lastHeartbeatAt: node.lastHeartbeatAt,
          })),
        },
      },
      limitations: [
        "Metrics are point-in-time counter snapshots; historical windows are not reconstructed.",
        "This endpoint returns observed evidence only and does not generate hypotheses.",
      ],
    };
  }

  getRateLimitMetrics() {
    const snapshot = this.#gatewayMetrics.snapshot();
    return {
      allowed: snapshot.rateLimitAllowedTotal,
      rejected: snapshot.rateLimitRejectedTotal,
      ...this.#rateLimiter.snapshot(),
    };
  }

  getNodeMetrics(nodeId) {
    return (
      this.#registry.getNodes().find((item) => item.nodeId === nodeId) ?? null
    );
  }

  getNodeHealth(nodeId) {
    const node = this.#registry.getNode(nodeId);
    if (!node) {
      return null;
    }
    return {
      nodeId: node.nodeId,
      status: node.status,
      lastHeartbeatAt: node.lastHeartbeatAt,
      consecutiveFailures: node.consecutiveFailures,
      lastError: node.lastError,
    };
  }

  async #fetchNodeEvents(node, limit) {
    try {
      const response = await this.#fetchImpl(
        `${node.baseUrl}/api/v1/events?limit=${limit}`,
        {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(this.#timeoutMs),
        },
      );
      if (!response.ok) {
        return [];
      }
      const body = await response.json();
      return Array.isArray(body.events) ? body.events : [];
    } catch {
      return [];
    }
  }
}
