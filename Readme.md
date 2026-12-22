# CacheGrid

CacheGrid is a distributed in-memory cache with a Java and Spring Boot backend, a React dashboard and a separate Python AI operations service. The application backend migration to Java is complete.

To launch the application, follow [`start.md`](start.md).

## Project layout

```text
backend/
  java/                   # Spring Boot cache node, gateway, shared contracts and simulator
ai-service/               # Python/FastAPI AI operations service
frontend/                 # React + Vite + TypeScript dashboard
Doc/                      # Design, API contracts, testing strategy and sprints
docker-compose.yml
```

## Requirements

- Java 21 and Maven 3.6.3 or newer, or Docker Compose
- Node.js 22 and npm 10 for the React development server
- Python 3.12 for local AI service development

## Java backend

The Maven reactor under `backend/java/` contains the cache node, gateway, shared
library, and seeded workload simulator. React and the Python AI service remain
separate processes. The default Docker Compose stack runs the Java services.

## Run the cache node

```bash
cd backend/java
mvn -pl cache-node -am package -DskipTests
java -jar cache-node/target/cachegrid-cache-node-0.1.0-SNAPSHOT.jar
```

The node listens on `http://localhost:8000`. Set `CACHE_NODE_ID` to identify
additional nodes and `CACHE_PERSISTENCE_PATH` to persist a node's local snapshot.
The cache supports TTL, count-based capacity and `LRU` or `LFU` eviction.

## Run the gateway

```bash
cd backend/java
mvn -pl gateway-service -am package -DskipTests
java -jar gateway-service/target/cachegrid-gateway-0.1.0-SNAPSHOT.jar
```

The gateway listens on `http://localhost:8001`. Configure `CACHE_NODES` as
comma-separated `node-id=http://host:port` entries and set `REPLICATION_FACTOR`
to choose the synchronous replica count. `RATE_LIMIT_CAPACITY` and
`RATE_LIMIT_REFILL_PER_SECOND` configure the token bucket. Compose uses Redis
for shared policy, bucket, and counter state; individual gateway startup
defaults to process-local state.

## Run the full stack

```bash
docker compose up --build
```

Compose starts three Java cache nodes, the Java gateway, the Python AI service,
and the React dashboard. The dashboard is at `http://localhost:3000`.

## Run the workload simulator

```bash
cd backend/java
mvn -pl workload-simulator -am package
java -jar workload-simulator/target/cachegrid-workload-simulator-0.1.0-SNAPSHOT.jar --scenario hot-set --requests 50000 --capacity 100 --seed 42
```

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
`POST http://localhost:8010/api/v1/ai/investigations` returns and persists an
evidence-linked summary of recorded anomaly alerts. Fetch recent results with
`GET http://localhost:8010/api/v1/ai/investigations?limit=100`.

## Build and verify

```bash
cd backend/java
mvn verify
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

Run a three-node, two-copy cluster with:

```bash
docker compose up --build
```

Each node stores its snapshot on a separate Docker volume. Press `Ctrl+C` or run
`docker compose down` to stop the services.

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

Compose starts Redis, three independent cache nodes, the gateway, the AI evidence
service, and the dashboard. The gateway waits for Redis and all cache nodes to pass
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
A partial write is recorded in the gateway's repair queue and retried after its
target node becomes healthy; reads from a surviving copy also queue repair.
Full-cluster resynchronization and membership rebalance are not implemented.
Inspect replication health at
`http://localhost:8001/api/v1/cluster/replication`. Stop the stack with
`docker compose down`.

The gateway stores recommendation approval/apply state and pending replica
repairs in the `gateway-state` volume. Redis rate-limit state and AI
investigation history use their own volumes. `docker compose down -v` removes
these state volumes along with cache snapshots. Gateway and cache-node bounded
event histories also persist in their service volumes, including operator
policy and recommendation actions.

Compose publishes application ports only on loopback. For a public HTTPS edge,
provide a real `PUBLIC_HOSTNAME`, create the ignored
`secrets/operator-api-keys.json` file from your secret manager, and set
`OPERATOR_API_KEYS_FILE` in `.env`, then run:

```bash
docker compose -f docker-compose.yml -f docker-compose.public.yml --profile public-edge up --build
```

The public overlay requires operator auth and both deployment values. Caddy
obtains and renews the certificate for the configured hostname. The dashboard
has an operator credential field; gateway audit events use the mapped operator
ID.

## Documentation

The design, API contracts, testing strategy and sprint plan live in
[`Doc/`](Doc/README.md).

## Core rule

The Java services own cache correctness. The AI layer analyzes telemetry and recommends
changes, but recommendations require validation, approval and audit before they
are applied.
