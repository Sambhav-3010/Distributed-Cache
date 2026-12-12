# CacheGrid

CacheGrid is a distributed in-memory cache with a Java and Spring Boot backend, a React dashboard and a separate Python AI operations service. The backend migration from Node.js is in progress.

## Project layout

```text
backend/
  java/                   # Spring Boot cache-node, gateway and shared Maven modules (migration target)
  package.json            # npm workspace root
  common-library/         # Shared errors, events, IDs and latency helpers
  cache-node/             # Express cache node (port 8000)
  gateway-service/        # Routing, rate limiting and cluster monitoring (port 8001)
ai-service/               # Python/FastAPI read-only AI operations foundation
frontend/                 # React + Vite + TypeScript dashboard
Doc/                      # Design, API contracts, testing strategy and sprints
docker-compose.yml
```

## Requirements

- Node.js 22 or newer
- npm 10 or newer
- Java 21 and Maven 3.6.3+ for the new Spring Boot modules
- Docker only if you want to run the container image

## Java backend migration

The Maven project under `backend/java/` is being added in stages. Its health
endpoints are scaffolding; the existing Node.js services remain the active
runtime until their cache, routing, observability and recommendation behavior
has been migrated. React and the Python AI service remain separate.

## Run the cache node

```bash
cd backend
npm install
npm start
```

For development with automatic restarts:

```bash
cd backend
npm run dev
```

The node listens on `http://localhost:8000` by default. Override it with `PORT`
and set a node identity with `CACHE_NODE_ID`:

```bash
PORT=8002 CACHE_NODE_ID=node-2 npm start
```

The cache supports TTL, count-based capacity and `LRU` or `LFU` eviction.
An omitted TTL uses `CACHE_DEFAULT_TTL_SECONDS` (default `300`); zero disables
expiry. LFU writes count as accesses, and ties evict the least recently used
entry.

## Run the gateway

```bash
cd backend
npm run start:gateway
```

The gateway listens on `http://localhost:8001` and routes keys to healthy nodes
from `CACHE_NODES` (default `node-1=http://localhost:8000`). Deterministic
rendezvous hashing keeps each key on the same node while the healthy node set is
unchanged. `REPLICATION_FACTOR` defaults to `1` (single copy). Set it to `2` to
synchronously write each key to its two deterministic owners; writes then
require both owners healthy, while reads can fall back to the surviving copy.
Cache nodes can persist snapshots when `CACHE_PERSISTENCE_PATH` is set. The
local cluster launcher and Compose enable per-node persistence; a standalone
node remains in-memory unless configured. Persistence preserves entries and
their remaining TTL across restarts, but does not automatically copy data to a
different node. The gateway also performs
bounded health checks, retries only idempotent reads, applies token-bucket rate
limiting and returns `503` when required replicas are unavailable.

## Run the AI operations foundation

The Python service exposes health and bounded, read-only gateway evidence. It
uses deterministic evidence-only summaries by default. Optional
OpenAI-compatible model-backed asks require `CACHEGRID_AI_MODEL_URL`,
`CACHEGRID_AI_MODEL`, and `CACHEGRID_AI_API_KEY` together; model findings are
validated against evidence IDs before returning. It does not change cache
configuration directly. Optional model-backed recommendations can only create
pending rate-limit proposals; the gateway requires separate approval and apply
requests and revalidates the value before changing the live policy.

```bash
cd ai-service
python -m venv .venv
# Activate the virtual environment, then:
pip install -r requirements.txt
```

On macOS/Linux, start it with:

```bash
PYTHONPATH=src CACHEGRID_GATEWAY_URL=http://localhost:8001 \
  .venv/bin/uvicorn cachegrid_ai.main:app --reload --port 8010
```

On Windows PowerShell, set `$env:PYTHONPATH = "src"` and
`$env:CACHEGRID_GATEWAY_URL = "http://localhost:8001"`, then run
`.venv\\Scripts\\uvicorn.exe cachegrid_ai.main:app --reload --port 8010`.
Check `http://localhost:8010/health` and
`http://localhost:8010/api/v1/ai/evidence` after starting the gateway.
`POST http://localhost:8010/api/v1/ai/ask` accepts a question and
`timeRangeMinutes`; its current `EVIDENCE_ONLY` response summarizes observed
metrics/events and lists limitations. When model settings are configured, ask
responses use `MODEL_BACKED` with evidence citation validation; no model is
called otherwise. Both modes report evidence limitations.
`POST http://localhost:8010/api/v1/ai/investigations` returns a one-shot,
evidence-linked summary of recorded anomaly alerts; results are not persisted.

## Test

```bash
cd backend
npm test
```

## Cache node API

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/cache?key=user:101&value=Sambhav&ttlSeconds=60` | Store or replace a value |
| `PUT` | `/api/v1/cache/user:101` | Store with `{ "value": "...", "ttlSeconds": 60 }` |
| `GET` | `/api/v1/cache/user:101` | Retrieve an entry and its metadata |
| `DELETE` | `/api/v1/cache/user:101` | Delete a value |
| `GET` | `/health` | Plain-text liveness check |
| `GET` | `/actuator/health` | JSON health status |
| `GET` | `/api/v1/status` | Node, cache and metrics status |
| `GET` | `/api/v1/metrics` | Node counters, rates and latency summary |
| `GET` | `/api/v1/events` | Recent bounded, sanitized node events |
| `GET` | `/api/v1/events/stream` | Server-sent event stream for live events |

```bash
curl -X PUT "http://localhost:8001/api/v1/cache/user:101" \
  -H "content-type: application/json" \
  -d '{"value":"Sambhav","ttlSeconds":60}'
curl "http://localhost:8001/api/v1/cache/user:101"
curl -X DELETE "http://localhost:8001/api/v1/cache/user:101"
```

Missing keys return `404`; blank keys, missing values and `ttlSeconds <= 0`
return `400`.

## Gateway API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/cluster/status` | Node health and cluster status |
| `GET` | `/api/v1/cluster/replication` | Replication mode, health and operation counters |
| `GET` | `/api/v1/nodes/:nodeId/metrics` | Last observed metrics for one node |
| `GET` | `/api/v1/nodes/:nodeId/health` | Last observed health for one node |
| `GET` | `/api/v1/cluster/metrics` | Aggregated metrics, rates and per-node route stats |
| `GET` | `/api/v1/cluster/events` | Merged cluster events |
| `GET` | `/api/v1/cluster/events/stream` | Live merged cluster event stream |
| `GET` | `/api/v1/ai/evidence` | Observed evidence package for AI investigations |
| `GET` | `/api/v1/rate-limits/status` | Token-bucket policy and state |
| `GET` | `/api/v1/rate-limits/metrics` | Allowed/rejected counters |
| `PUT` | `/api/v1/rate-limits/policies/default` | Update `capacity` or `refillPerSecond` |
| `GET` | `/api/v1/recommendations` | List recent rate-limit recommendations |
| `POST` | `/api/v1/recommendations` | Create a pending rate-limit policy proposal |
| `POST` | `/api/v1/recommendations/:id/approve` | Approve a pending proposal |
| `POST` | `/api/v1/recommendations/:id/reject` | Reject a pending proposal |
| `POST` | `/api/v1/recommendations/:id/apply` | Apply an approved proposal after revalidation |

## Run a local replicated cluster

You can run a three-node, two-copy cluster without Docker:

```bash
cd backend
npm run start:cluster
```

The launcher starts three cache processes, waits for each health check, then
starts the gateway with `REPLICATION_FACTOR=2`. Each node stores its snapshot in
`backend/.cachegrid-data/`, so entries survive process restarts. The dashboard
and API use the same local URLs as the Compose setup. Press `Ctrl+C` to stop all
four processes.

Inspect the replication state with:

```bash
curl "http://localhost:8001/api/v1/cluster/replication"
```

## Observability

Node and cluster metrics include total requests, hits, misses, errors, evictions,
expirations, hit/miss/error rates, latency summaries and per-operation counts.
Event history is bounded, attribute values are size-limited, and secret-named
attributes are redacted. Deterministic alerts emit `ANOMALY_DETECTED` events for
sustained low hit rate, high P95 latency, eviction spikes, rate-limit rejection
spikes and node-down transitions. Thresholds are configurable through the
`ALERT_*` environment variables.

```bash
curl "http://localhost:8001/api/v1/cluster/metrics"
curl "http://localhost:8001/api/v1/cluster/events?limit=20"
curl "http://localhost:8001/api/v1/ai/evidence?from=2026-10-22T10:00:00Z"
```

## Docker

```bash
docker compose up --build
```

Compose starts three independent cache nodes, the gateway, the AI evidence
service, and the dashboard. The gateway waits for all cache nodes to pass
health checks; the AI service and dashboard wait for their upstream services.
The local endpoints are `http://localhost:3000` (dashboard),
`http://localhost:8001` (gateway), `http://localhost:8010` (AI service),
`http://localhost:8000` (node 1), `http://localhost:8002` (node 2), and
`http://localhost:8003` (node 3). The AI service runs in evidence-only mode
unless model integration is configured. Check the live cluster with:

```bash
curl "http://localhost:8001/api/v1/cluster/status"
```

Compose enables synchronous two-copy replication. Each key has two deterministic
owners; writes require both owners to be healthy, and reads fall back to the
other owner if one copy is unavailable. A failed write can still leave a partial
copy if a node fails during the operation; the gateway returns `503` and records
the failure. Each node stores data in its own Docker volume, so its local copy
survives a container restart. Volumes are removed by `docker compose down -v`.
A node still does not automatically fetch writes missed while it was down;
reads can use the surviving copy. Inspect replication health at
`http://localhost:8001/api/v1/cluster/replication`. Stop the stack with
`docker compose down`.

## Documentation

The design, API contracts, testing strategy and sprint plan live in
[`Doc/`](Doc/README.md).

## Core rule

Node.js owns cache correctness. The AI layer analyzes telemetry and recommends
changes, but recommendations require validation, approval and audit before they
are applied.
