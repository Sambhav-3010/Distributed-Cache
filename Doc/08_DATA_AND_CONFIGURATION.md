# 08 — Data Model and Configuration

## Ownership
| Data | Owner | Initial storage | Later option |
|---|---|---|---|
| Cache entries | Cache node | In-memory with optional local snapshot | Replica repair and membership rebalance |
| Node membership | Router | Config/in-memory | Shared registry if needed |
| Rate-limit buckets | Rate limiter | In-memory locally; Redis in Compose | Shared Redis for gateway replicas |
| Metrics | Node/gateway | Counters/health endpoint | Prometheus |
| Recent events | Monitoring | Bounded in-memory history with optional atomic local snapshot | External tamper-resistant audit storage |
| AI investigations | AI service | Bounded atomic local JSON snapshot | Shared database for AI replicas |
| Recommendation/audit | Java gateway validates and records; Python proposes | Bounded atomic local recommendation snapshot and event history | Shared database and external audit service |
| Operator credentials | Gateway | Per-operator JSON map from a Docker secret file | Deployment secret manager |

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

Spring configuration binds environment variables through `application.yml` and
typed configuration properties. `RATE_LIMIT_STORE=redis` enables shared
gateway buckets and counters. `OPERATOR_AUTH_REQUIRED=true` requires a JSON
operator credential map from `OPERATOR_API_KEYS` or `OPERATOR_API_KEYS_FILE`.
Keep configuration in the application
properties classes rather than reading environment values throughout services.
Do not expose debug or metrics endpoints publicly without protection.

## Environment variables
`PORT`, `CACHE_NODE_ID`, `CACHE_NODES`, `CACHE_CAPACITY`, `CACHE_DEFAULT_TTL_SECONDS`, `CACHE_EVICTION_POLICY`, `RATE_LIMIT_STORE`, `REDIS_HOST`, `OPERATOR_AUTH_REQUIRED`, `OPERATOR_API_KEYS_FILE`, `EVENT_PERSISTENCE_PATH`, `REPLICA_REPAIR_PERSISTENCE_PATH`, `CACHEGRID_INVESTIGATION_STORE_PATH`, and the `CACHEGRID_AI_*` model variables.

Commit `.env.example` with placeholders, never real credentials. Bound event/investigation retention, avoid raw values in logs/prompts and define retention before persistent incident storage.
