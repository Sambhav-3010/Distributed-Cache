import { hashIdentifier } from "@cachegrid/common/ids";
import { ServiceUnavailableError } from "@cachegrid/common/errors";

function parseResponseBody(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

export class ReplicationWriteError extends Error {
  constructor({ replicaFactor, successfulNodeIds = [], failedNodeIds = [] }) {
    const partial = successfulNodeIds.length > 0;
    super(
      partial
        ? "The write reached only some replicas"
        : "The write could not reach every required replica",
    );
    this.name = "ReplicationWriteError";
    this.replicaFactor = replicaFactor;
    this.successfulNodeIds = successfulNodeIds;
    this.failedNodeIds = failedNodeIds;
    this.partial = partial;
  }
}

export class ReplicationService {
  #router;
  #registry;
  #events;
  #metrics;
  #timeoutMs;
  #fetchImpl;
  #writeTails = new Map();

  constructor({
    router,
    registry,
    events,
    metrics,
    timeoutMs = 3000,
    fetchImpl = globalThis.fetch,
  }) {
    this.#router = router;
    this.#registry = registry;
    this.#events = events;
    this.#metrics = metrics;
    this.#timeoutMs = timeoutMs;
    this.#fetchImpl = fetchImpl;
  }

  get replicaFactor() {
    return this.#router.replicationFactor;
  }

  getReplicaNodes(key) {
    return this.#router.getReplicaNodes(key);
  }

  async read({ key, path, requestId }) {
    const pendingWrite = this.#writeTails.get(String(key));
    if (pendingWrite) await pendingWrite;
    const owners = this.#router.getReplicaNodes(key);
    const replicas = owners.filter((node) => node.status === "UP");
    if (replicas.length === 0) {
      throw new ServiceUnavailableError("No healthy replica can serve this key");
    }

    let failures = 0;
    let lastMiss = null;
    for (const [index, node] of replicas.entries()) {
      try {
        const result = await this.#forward(node, "GET", path, undefined, requestId);
        if (result.ok) {
          if (node.nodeId !== owners[0]?.nodeId) this.#metrics.recordReplicaRead();
          return { node, result, owners };
        }
        if (result.status === 404) {
          lastMiss = { node, result, owners };
          continue;
        }
        if (result.status >= 500) {
          failures += 1;
          this.#registry.markFailure(node.nodeId, `replica returned ${result.status}`);
          continue;
        }
        return { node, result, owners };
      } catch (error) {
        failures += 1;
        this.#registry.markFailure(node.nodeId, error.message);
      }
    }

    if (
      failures > 0 ||
      owners.length < this.replicaFactor ||
      replicas.length < owners.length
    ) {
      throw new ServiceUnavailableError("Could not verify the key across its healthy replicas");
    }
    return lastMiss ?? { node: replicas[0], result: { status: 404, ok: false, body: null }, owners };
  }

  async write(options) {
    const key = String(options.key);
    const previous = this.#writeTails.get(key) ?? Promise.resolve();
    let release;
    const barrier = new Promise((resolve) => { release = resolve; });
    const tail = previous.then(() => barrier);
    this.#writeTails.set(key, tail);
    await previous;
    try {
      return await this.#performWrite(options);
    } finally {
      release();
      if (this.#writeTails.get(key) === tail) this.#writeTails.delete(key);
    }
  }

  async #performWrite({ key, method, path, payload, requestId }) {
    const owners = this.#router.getReplicaNodes(key);
    const required = this.replicaFactor;
    const unavailable = owners.filter((node) => node.status !== "UP");
    if (owners.length < required || unavailable.length > 0) {
      const failedNodeIds = unavailable.map((node) => node.nodeId);
      if (owners.length < required) failedNodeIds.push("replica-capacity");
      this.#metrics.recordReplicationOperation("failed");
      this.#recordFailure({ key, requestId, operation: method, failedNodeIds, successfulNodeIds: [] });
      throw new ReplicationWriteError({ replicaFactor: required, failedNodeIds });
    }

    const settled = await Promise.allSettled(
      owners.map((node) => this.#forward(node, method, path, payload, requestId)),
    );
    const responses = settled.map((result, index) => ({
      node: owners[index],
      result: result.status === "fulfilled" ? result.value : null,
      error: result.status === "rejected" ? result.reason : null,
    }));

    const isDelete = method === "DELETE";
    const failed = responses.filter(({ result, error }) =>
      error ||
      !result ||
      result.status >= 500 ||
      (isDelete ? !result.ok && result.status !== 404 : !result.ok),
    );
    const validationFailure =
      !isDelete &&
      responses.every(
        ({ result, error }) => !error && result && !result.ok && result.status < 500,
      );
    if (failed.length > 0 && !validationFailure) {
      for (const item of failed) {
        if (item.error || item.result?.status >= 500) {
          this.#registry.markFailure(item.node.nodeId, item.error?.message ?? `replica returned ${item.result.status}`);
        }
      }
      const successfulNodeIds = responses
        .filter(({ result, error }) => !error && result && (result.ok || (isDelete && result.status === 404)))
        .map(({ node }) => node.nodeId);
      const failedNodeIds = failed.map(({ node }) => node.nodeId);
      this.#metrics.recordReplicationOperation(successfulNodeIds.length ? "partial" : "failed");
      this.#recordFailure({ key, requestId, operation: method, failedNodeIds, successfulNodeIds });
      throw new ReplicationWriteError({ replicaFactor: required, successfulNodeIds, failedNodeIds });
    }

    if (validationFailure) {
      const invalid = failed[0];
      return { node: invalid.node, result: invalid.result, owners };
    }

    this.#metrics.recordReplicationOperation("succeeded");
    const primary = responses[0];
    return {
      node: primary.node,
      result: primary.result,
      owners,
      deleted: isDelete && responses.some(({ result }) => result?.status === 204),
    };
  }

  async #forward(node, method, path, payload, requestId) {
    const headers = { accept: "application/json", "x-request-id": requestId };
    if (payload !== undefined) headers["content-type"] = "application/json";
    const response = await this.#fetchImpl(`${node.baseUrl}${path}`, {
      method,
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
    const body = parseResponseBody(await response.text());
    return { status: response.status, ok: response.ok, body };
  }

  #recordFailure({ key, requestId, operation, failedNodeIds, successfulNodeIds }) {
    this.#events.add({
      eventType: "REPLICATION_FAILED",
      severity: "ERROR",
      source: "cache-replicator",
      requestId,
      message: successfulNodeIds.length
        ? "A cache mutation reached only some of its replicas"
        : "A cache mutation could not reach every required replica",
      attributes: {
        operation,
        keyHash: hashIdentifier(key),
        replicationFactor: this.replicaFactor,
        successfulNodeIds,
        failedNodeIds,
      },
    });
  }
}
