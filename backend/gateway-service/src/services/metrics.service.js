import {
  deriveMetricRates,
  summarizeLatencies,
} from "@cachegrid/common/latency";

const MAX_LATENCY_SAMPLES = 2000;
const MAX_ROUTE_LATENCY_SAMPLES = 500;

function emptyOperationBreakdown() {
  return {
    put: { stored: 0, error: 0 },
    get: { hit: 0, miss: 0, error: 0 },
    delete: { deleted: 0, miss: 0, error: 0 },
  };
}

export class GatewayMetricsService {
  #counters = {
    requestsTotal: 0,
    routedTotal: 0,
    routeFailuresTotal: 0,
    rateLimitAllowedTotal: 0,
    rateLimitRejectedTotal: 0,
    errorsTotal: 0,
    putsTotal: 0,
    getsTotal: 0,
    deletesTotal: 0,
    replicationWritesSucceededTotal: 0,
    replicationWritesFailedTotal: 0,
    replicationPartialWritesTotal: 0,
    replicaReadsTotal: 0,
  };

  #requestsByOperation = emptyOperationBreakdown();
  #routesByNode = new Map();
  #latencies = [];
  #startedAt = Date.now();

  recordRequest({ operation, result, durationMs }) {
    this.#counters.requestsTotal += 1;
    this.#counters.errorsTotal += result === "error" ? 1 : 0;
    this.#counters.routedTotal += result === "error" ? 0 : 1;

    if (operation === "put") {
      this.#counters.putsTotal += 1;
    } else if (operation === "get") {
      this.#counters.getsTotal += 1;
    } else if (operation === "delete") {
      this.#counters.deletesTotal += 1;
    }

    const operationCounters = this.#requestsByOperation[operation];
    if (operationCounters) {
      operationCounters[result] = (operationCounters[result] ?? 0) + 1;
    }

    if (Number.isFinite(durationMs)) {
      this.#latencies.push(durationMs);
      if (this.#latencies.length > MAX_LATENCY_SAMPLES) {
        this.#latencies.shift();
      }
    }
  }

  recordRoute({ nodeId, result, durationMs }) {
    if (!nodeId) {
      return;
    }
    const route = this.#routesByNode.get(nodeId) ?? {
      nodeId,
      total: 0,
      success: 0,
      failure: 0,
      latencies: [],
    };

    route.total += 1;
    route[result === "success" ? "success" : "failure"] += 1;
    if (Number.isFinite(durationMs)) {
      route.latencies.push(durationMs);
      if (route.latencies.length > MAX_ROUTE_LATENCY_SAMPLES) {
        route.latencies.shift();
      }
    }
    this.#routesByNode.set(nodeId, route);
  }

  recordRouteFailure(nodeId, durationMs) {
    this.#counters.routeFailuresTotal += 1;
    this.recordRoute({ nodeId, result: "failure", durationMs });
  }

  recordRateLimit(allowed) {
    if (allowed) {
      this.#counters.rateLimitAllowedTotal += 1;
    } else {
      this.#counters.rateLimitRejectedTotal += 1;
    }
  }

  recordReplicationOperation(outcome) {
    if (outcome === "succeeded") {
      this.#counters.replicationWritesSucceededTotal += 1;
    } else {
      this.#counters.replicationWritesFailedTotal += 1;
      if (outcome === "partial") {
        this.#counters.replicationPartialWritesTotal += 1;
      }
    }
  }

  recordReplicaRead() {
    this.#counters.replicaReadsTotal += 1;
  }

  snapshot() {
    const routesByNode = {};
    for (const [nodeId, route] of this.#routesByNode) {
      routesByNode[nodeId] = {
        nodeId,
        total: route.total,
        success: route.success,
        failure: route.failure,
        latency: summarizeLatencies(route.latencies),
      };
    }

    return {
      ...this.#counters,
      ...deriveMetricRates(this.#counters),
      uptimeSeconds: Math.round((Date.now() - this.#startedAt) / 1000),
      latency: summarizeLatencies(this.#latencies),
      requestsByOperation: {
        put: { ...this.#requestsByOperation.put },
        get: { ...this.#requestsByOperation.get },
        delete: { ...this.#requestsByOperation.delete },
      },
      routesByNode,
    };
  }
}
