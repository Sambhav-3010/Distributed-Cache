# 08 — Data Model and Configuration

## Ownership
| Data | Owner | Initial storage | Later option |
|---|---|---|---|
| Cache entries | Cache node | In-memory | Replication/persistence if justified |
| Node membership | Router | Config/in-memory | Shared registry if needed |
| Rate-limit buckets | Rate limiter | In-memory | Shared store for global limits |
| Metrics | Node/gateway | Counters/health endpoint | Prometheus |
| Recent events | Monitoring | Bounded memory | Database/broker |
| AI investigations | AI service | Memory prototype | PostgreSQL |
| Recommendation/audit | Clearly assigned Node.js/AI owner | Prototype memory | PostgreSQL |
| Secrets | Deployment environment | Environment variables | Secret manager |

## Core DTOs
- **Cache entry:** key, value, createdAt, lastAccessedAt, expiresAt, frequency, optional approximateSize.
- **Node status:** nodeId, baseUrl, status, lastHeartbeatAt, consecutiveFailures, metrics timestamp.
- **Metric window:** start/end, node/cluster scope, request/hit/miss/error counts, evictions/expirations, latency distribution, sample count, freshness.
- **Investigation:** ID, status, timestamps, question/trigger, time window, evidence references, findings, limitations, workflow/model metadata.
- **Recommendation:** ID, action type, current/proposed value, rationale, evidence IDs, confidence, risks, status and lifecycle timestamps.

## Configuration
Configure node IDs/URLs, health timeout/failure threshold, cache capacity/default TTL/eviction policy, rate-limit capacity/refill, metric retention, AI provider/model/timeouts/concurrency and frontend API URL.

Example environment configuration:
```properties
PORT=8000
CACHE_NODE_ID=node-1
CACHE_CAPACITY=10000
CACHE_DEFAULT_TTL_SECONDS=300
CACHE_EVICTION_POLICY=LRU
```

Load local values with Node's built-in env-file support, for example
`node --env-file=.env src/server.js`. Read configuration once in `config.js`
and pass it into services rather than scattering `process.env` lookups through
routes. Do not expose debug or metrics endpoints publicly without protection.

## Environment variables
`PORT`, `CACHE_NODE_ID`, `CACHE_NODE_URLS`, `CACHE_CAPACITY`, `CACHE_DEFAULT_TTL_SECONDS`, `CACHE_EVICTION_POLICY`, `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_REQUEST_TIMEOUT_SECONDS`, `FRONTEND_API_BASE_URL`.

Commit `.env.example` with placeholders, never real credentials. Bound event/investigation retention, avoid raw values in logs/prompts and define retention before persistent incident storage.
