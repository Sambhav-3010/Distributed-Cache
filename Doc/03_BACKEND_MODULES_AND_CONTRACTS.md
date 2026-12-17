# 03 - Backend Modules and API Contracts

## Maven reactor

```text
backend/java/
├── common-library/       shared errors, request IDs and bounded events
├── cache-node/           Spring Boot cache node (port 8000)
├── gateway-service/      routing, replication, monitoring and admin APIs (8001)
└── workload-simulator/  seeded LRU/LFU CLI
```

Build the reactor from `backend/java/` with `mvn verify`. React remains under
`frontend/` and uses npm; AI operations remain under `ai-service/` and use
Python/FastAPI.

## Service responsibilities

- **Cache node:** cache API, TTL, capacity, LRU/LFU, local snapshots, node metrics and bounded events.
- **Gateway:** validation, request IDs, token bucket, node health, rendezvous routing, replica operations, cluster telemetry, alerts, evidence and reviewed recommendations.
- **AI service:** read-only evidence collection, investigations, optional model-backed answers and recommendation proposals.
- **Frontend:** cache explorer, cluster dashboard, event timeline, AI operations and recommendation approval.

## Public API base

All Java gateway endpoints use `/api/v1`.

### Cache

- `PUT /cache/{key}` with `{"value":"...","ttlSeconds":300}`
- `GET /cache/{key}` returns entry metadata; missing keys return `404`.
- `DELETE /cache/{key}` returns a gateway deletion result.

### Cluster and monitoring

- `GET /cluster/status`, `GET /cluster/nodes`, `GET /cluster/replication`
- `GET /cluster/metrics`, `GET /cluster/events`, `GET /cluster/events/stream`
- `GET /nodes/{nodeId}/metrics`, `GET /nodes/{nodeId}/health`
- `GET /ai/evidence?investigationId=...&from=...&to=...&limit=200`

### Rate limits and recommendations

- `GET /rate-limits/status`, `GET /rate-limits/metrics`
- `PUT /rate-limits/policies/default` with `capacity` and/or `refillPerSecond`
- `GET /recommendations`, `POST /recommendations`
- `POST /recommendations/{id}/approve`, `/reject`, or `/apply`

Rejected cache requests return `429`, a stable error code and `Retry-After`.
Recommendation apply requires a prior approval and rejects stale policy values.

## Error and security contracts

Errors include timestamp, HTTP status, code, message, path and request ID. APIs
use UTC ISO-8601 timestamps and explicit metric units. Event attributes are
bounded and secret-named fields are redacted. Admin routes still require
authentication and authorization before public deployment.
