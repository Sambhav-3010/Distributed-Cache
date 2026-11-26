import { Router } from "express";
import {
  errorEnvelope,
  ServiceUnavailableError,
} from "@cachegrid/common/errors";
import { hashIdentifier } from "@cachegrid/common/ids";
import { ReplicationWriteError } from "../services/replication.service.js";

function parseResponseBody(text) {
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

export function createCacheProxyRouter({
  router,
  replication,
  registry,
  metrics,
  events,
  rateLimiter,
  timeoutMs = 3000,
  fetchImpl = globalThis.fetch,
}) {
  const api = Router();

  api.use((req, res, next) => {
    const apiKey = req.get("x-api-key");
    const client = apiKey || req.ip || "anonymous";
    const clientHash = hashIdentifier(client);
    const decision = rateLimiter.consume(client);
    req.rateLimit = decision;
    req.rateLimitClient = client;

    res.setHeader("x-ratelimit-limit", decision.limit);
    res.setHeader("x-ratelimit-remaining", decision.remaining);

    metrics.recordRateLimit(decision.allowed);

    if (!decision.allowed) {
      res.setHeader("retry-after", decision.retryAfterSeconds);
      events.add({
        eventType: "RATE_LIMIT_REJECTED",
        severity: "WARN",
        source: "rate-limiter",
        nodeId: null,
        requestId: req.requestId,
        message: "Request rejected by the token bucket",
        attributes: {
          clientHash,
          clientType: apiKey ? "api-key" : "ip",
          retryAfterSeconds: decision.retryAfterSeconds,
        },
      });
      return res.status(429).json(
        errorEnvelope({
          status: 429,
          code: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests",
          path: req.originalUrl,
          requestId: req.requestId,
          details: { retryAfterSeconds: decision.retryAfterSeconds },
        }),
      );
    }

    return next();
  });

  async function forward(node, method, path, payload, requestId) {
    const headers = {
      accept: "application/json",
      "x-request-id": requestId,
    };
    if (payload !== undefined) {
      headers["content-type"] = "application/json";
    }

    const response = await fetchImpl(`${node.baseUrl}${path}`, {
      method,
      headers,
      body: payload === undefined ? undefined : JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      body: parseResponseBody(text),
    };
  }

  async function routeWithRetry({
    req,
    key = req.params.key.trim(),
    method,
    path,
    payload,
    allowRetry,
    operation,
  }) {
    const startedAt = performance.now();
    let lastError = null;
    let excludedNodeId = null;
    let attempts = allowRetry ? 2 : 1;
    let node = null;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        node = router.selectNode({
          key,
          excludeNodeId: excludedNodeId,
        });
        const result = await forward(
          node,
          method,
          path,
          payload,
          req.requestId,
        );
        metrics.recordRoute({
          nodeId: node.nodeId,
          result: "success",
          durationMs: performance.now() - startedAt,
        });
        return { node, result, startedAt };
      } catch (error) {
        lastError = error;
        if (error instanceof ServiceUnavailableError) {
          break;
        }
        if (node) {
          metrics.recordRouteFailure(
            node.nodeId,
            performance.now() - startedAt,
          );
          registry.markFailure(node.nodeId, error.message);
          events.add({
            eventType: "ROUTE_FAILED",
            severity: "ERROR",
            source: "cache-router",
            nodeId: node.nodeId,
            requestId: req.requestId,
            message: "Router could not complete a request against a node",
            attributes: {
              operation,
              reason: error.name || "Error",
            },
          });
          excludedNodeId = node.nodeId;
        }
      }
    }

    const unavailable =
      lastError instanceof ServiceUnavailableError
        ? lastError
        : new ServiceUnavailableError("No cache node could serve the request");

    throw unavailable;
  }

  function sendFailure(req, res, error, operation, startedAt) {
    metrics.recordRequest({
      operation,
      result: "error",
      durationMs: performance.now() - startedAt,
    });
    if (error instanceof ServiceUnavailableError) {
      return res.status(503).json(
        errorEnvelope({
          status: 503,
          code: error.code,
          message: error.message,
          path: req.originalUrl,
          requestId: req.requestId,
        }),
      );
    }
    return res.status(502).json(
      errorEnvelope({
        status: 502,
        code: "BAD_GATEWAY",
        message: "Cache node request failed",
        path: req.originalUrl,
        requestId: req.requestId,
      }),
    );
  }

  function sendReplicationFailure(req, res, error, operation, startedAt) {
    metrics.recordRequest({
      operation,
      result: "error",
      durationMs: performance.now() - startedAt,
    });
    const partial = error instanceof ReplicationWriteError && error.partial;
    const details = error instanceof ReplicationWriteError
      ? {
          replicationFactor: error.replicaFactor,
          successfulReplicaIds: error.successfulNodeIds,
          failedReplicaIds: error.failedNodeIds,
          partialWrite: error.partial,
        }
      : undefined;
    return res.status(503).json(
      errorEnvelope({
        status: 503,
        code: partial ? "PARTIAL_REPLICATION_FAILURE" : "REPLICATION_UNAVAILABLE",
        message: error.message,
        path: req.originalUrl,
        requestId: req.requestId,
        details,
      }),
    );
  }

  function rejectBlankKey(req, res, operation) {
    if (req.params.key.trim()) return false;
    metrics.recordRequest({ operation, result: "error", durationMs: 0 });
    res.status(400).json(
      errorEnvelope({
        status: 400,
        code: "INVALID_INPUT",
        message: "Key must not be null or empty",
        path: req.originalUrl,
        requestId: req.requestId,
      }),
    );
    return true;
  }

  api.put("/:key", async (req, res) => {
    const startedAt = performance.now();
    if (rejectBlankKey(req, res, "put")) return;
    const key = req.params.key.trim();
    if (replication?.replicaFactor > 1) {
      try {
        const { node, result, owners } = await replication.write({
          key,
          method: "PUT",
          path: `/api/v1/cache/${encodeURIComponent(key)}`,
          payload: req.body,
          requestId: req.requestId,
        });
        metrics.recordRequest({
          operation: "put",
          result: result.ok ? "stored" : "error",
          durationMs: performance.now() - startedAt,
        });
        if (!result.ok) return res.status(result.status).json(result.body);
        return res.status(result.status).json({
          ...result.body,
          nodeId: result.body?.nodeId ?? node.nodeId,
          requestId: req.requestId,
          replication: {
            mode: "SYNCHRONOUS",
            replicaFactor: owners.length,
            replicaNodeIds: owners.map((owner) => owner.nodeId),
          },
        });
      } catch (error) {
        if (error instanceof ReplicationWriteError || error instanceof ServiceUnavailableError) {
          return sendReplicationFailure(req, res, error, "put", startedAt);
        }
        return sendFailure(req, res, error, "put", startedAt);
      }
    }
    try {
      const { node, result } = await routeWithRetry({
        req,
        method: "PUT",
        key,
        path: `/api/v1/cache/${encodeURIComponent(key)}`,
        payload: req.body,
        allowRetry: false,
        operation: "put",
      });

      metrics.recordRequest({
        operation: "put",
        result: result.ok ? "stored" : "error",
        durationMs: performance.now() - startedAt,
      });

      if (!result.ok) {
        return res.status(result.status).json(result.body);
      }

      return res.status(result.status).json({
        ...result.body,
        nodeId: result.body?.nodeId ?? node.nodeId,
        requestId: req.requestId,
      });
    } catch (error) {
      return sendFailure(req, res, error, "put", startedAt);
    }
  });

  api.get("/:key", async (req, res) => {
    const startedAt = performance.now();
    if (rejectBlankKey(req, res, "get")) return;
    const key = req.params.key.trim();
    if (replication?.replicaFactor > 1) {
      try {
        const { node, result, owners } = await replication.read({
          key,
          path: `/api/v1/cache/${encodeURIComponent(key)}`,
          requestId: req.requestId,
        });
        metrics.recordRequest({
          operation: "get",
          result: result.ok ? "hit" : result.status === 404 ? "miss" : "error",
          durationMs: performance.now() - startedAt,
        });
        if (!result.ok) return res.status(result.status).json(result.body);
        return res.status(result.status).json({
          ...result.body,
          nodeId: result.body?.nodeId ?? node.nodeId,
          requestId: req.requestId,
          replication: {
            mode: "SYNCHRONOUS",
            replicaFactor: owners.length,
            servedByReplica: node.nodeId !== owners[0]?.nodeId,
          },
        });
      } catch (error) {
        if (error instanceof ServiceUnavailableError) {
          return sendReplicationFailure(req, res, error, "get", startedAt);
        }
        return sendFailure(req, res, error, "get", startedAt);
      }
    }
    try {
      const { node, result } = await routeWithRetry({
        req,
        method: "GET",
        key,
        path: `/api/v1/cache/${encodeURIComponent(key)}`,
        allowRetry: true,
        operation: "get",
      });

      if (result.ok) {
        metrics.recordRequest({
          operation: "get",
          result: "hit",
          durationMs: performance.now() - startedAt,
        });
        return res.status(result.status).json({
          ...result.body,
          nodeId: result.body?.nodeId ?? node.nodeId,
          requestId: req.requestId,
        });
      }

      metrics.recordRequest({
        operation: "get",
        result: result.status === 404 ? "miss" : "error",
        durationMs: performance.now() - startedAt,
      });

      return res.status(result.status).json(result.body);
    } catch (error) {
      return sendFailure(req, res, error, "get", startedAt);
    }
  });

  api.delete("/:key", async (req, res) => {
    const startedAt = performance.now();
    if (rejectBlankKey(req, res, "delete")) return;
    const key = req.params.key.trim();
    if (replication?.replicaFactor > 1) {
      try {
        const { node, result, owners, deleted } = await replication.write({
          key,
          method: "DELETE",
          path: `/api/v1/cache/${encodeURIComponent(key)}`,
          requestId: req.requestId,
        });
        metrics.recordRequest({
          operation: "delete",
          result: result.ok || result.status === 404 ? deleted ? "deleted" : "miss" : "error",
          durationMs: performance.now() - startedAt,
        });
        if (!result.ok && result.status !== 404) return res.status(result.status).json(result.body);
        return res.status(200).json({
          key,
          deleted,
          nodeId: node.nodeId,
          requestId: req.requestId,
          replication: {
            mode: "SYNCHRONOUS",
            replicaFactor: owners.length,
            replicaNodeIds: owners.map((owner) => owner.nodeId),
          },
        });
      } catch (error) {
        if (error instanceof ReplicationWriteError || error instanceof ServiceUnavailableError) {
          return sendReplicationFailure(req, res, error, "delete", startedAt);
        }
        return sendFailure(req, res, error, "delete", startedAt);
      }
    }
    try {
      const { node, result } = await routeWithRetry({
        req,
        method: "DELETE",
        key,
        path: `/api/v1/cache/${encodeURIComponent(key)}`,
        allowRetry: false,
        operation: "delete",
      });

      if (result.status === 404) {
        metrics.recordRequest({
          operation: "delete",
          result: "miss",
          durationMs: performance.now() - startedAt,
        });
        return res.status(200).json({
          key,
          deleted: false,
          nodeId: node.nodeId,
          requestId: req.requestId,
        });
      }

      metrics.recordRequest({
        operation: "delete",
        result: result.ok ? "deleted" : "error",
        durationMs: performance.now() - startedAt,
      });

      if (!result.ok) {
        return res.status(result.status).json(result.body);
      }

      return res.status(200).json({
        key,
        deleted: true,
        nodeId: node.nodeId,
        requestId: req.requestId,
      });
    } catch (error) {
      return sendFailure(req, res, error, "delete", startedAt);
    }
  });

  return api;
}
