# 03 - Backend Modules and API Contracts

## npm workspaces
```text
backend/
├── package.json
├── common-library/
├── cache-node/
├── cache-router-service/
├── gateway-service/
├── rate-limiter-service/     # may start inside gateway
└── monitoring-service/       # may start embedded
```
Keep the current `cache-node` runnable first. `common-library` should contain only shared DTOs, error envelopes and request-ID utilities - not business logic or application startup.

The backend root `package.json` defines the npm workspace and shared scripts. Each service is an ES module package with its own `package.json`, dependencies and tests. Pin dependency versions and verify they are released and compatible with the supported Node.js LTS at implementation time. Avoid duplicating utility code across workspaces.

## Cache node structure
```text
cache-node/
├── package.json
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config.js
│   ├── errors.js
│   ├── middleware/
│   ├── routes/
│   └── services/
└── test/
```
`app.js` builds the Express application without opening a port, which keeps route tests fast. `server.js` starts the HTTP listener, logs the node identity and handles graceful shutdown.

## Public API base
`/api/v1`

### Cache
`PUT /api/v1/cache/{key}`
```json
{"value":"Sambhav","ttlSeconds":300}
```
Returns key, status, expiry, node ID and request ID.

`GET /api/v1/cache/{key}` returns key/value/node/request ID. Missing or expired key: `404`, code `CACHE_KEY_NOT_FOUND`.

`DELETE /api/v1/cache/{key}` returns `deleted: true|false`. Recommended idempotent delete: missing key returns `deleted:false` with `200`.

### Cluster and metrics
- `GET /api/v1/cluster/status`
- `GET /api/v1/cluster/nodes`
- `GET /api/v1/cluster/metrics`
- `GET /api/v1/cluster/events?limit=100`
- `GET /api/v1/nodes/{nodeId}/metrics`
- `GET /api/v1/nodes/{nodeId}/health`

### Rate limits
- `GET /api/v1/rate-limits/status`
- `GET /api/v1/rate-limits/metrics`
- Admin: `PUT /api/v1/rate-limits/policies/{policyId}`

Rejected requests return `429` and a stable error code; include `Retry-After` if known.

### AI
- `POST /api/v1/ai/ask`
- `POST /api/v1/ai/investigations`
- `GET /api/v1/ai/investigations/{id}`
- `GET /api/v1/ai/recommendations`
- `POST /api/v1/ai/recommendations/{id}/approve`
- `POST /api/v1/ai/recommendations/{id}/reject`

## Error envelope
```json
{
  "timestamp":"2026-10-22T10:00:00Z",
  "status":404,
  "code":"CACHE_KEY_NOT_FOUND",
  "message":"The requested key was not found.",
  "path":"/api/v1/cache/user:123",
  "requestId":"req-..."
}
```

Use UTC ISO-8601 timestamps, explicit metric units, separate DTOs from internal models and version breaking contracts. Do not expose stack traces or internal hostnames. Protect admin endpoints, validate payload sizes, configure timeouts/CORS and redact secrets.

## Sprint 1 compatibility routes
The implemented cache node currently exposes the Sprint 1 surface on port
`8000`: `POST /cache?key=&value=`, `GET /cache/{key}`, `DELETE /cache/{key}`,
`GET /health` and `GET /actuator/health`. Move these under `/api/v1` when the
gateway is introduced.
