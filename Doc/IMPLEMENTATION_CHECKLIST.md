# CacheGrid Implementation Checklist

Progress audit: 2026-12-22. `[x]` means implementation is present in the
repository; `[~]` means partial; `[ ]` means not implemented. Checked items
describe code presence; they do not imply successful build or behavior
verification.

## Java backend migration (completed 2026-12-17)
- [x] Spring Boot 4.2 / Java 21 Maven modules, cache API, persistence, events and metrics
- [x] Gateway routing, synchronous replica operations, node and cluster monitoring, rate limits, recommendations, alerts, event SSE and AI evidence API
- [x] Java workload simulator replaces the Node-dependent simulator
- [x] Root Compose and CI use the Java backend; Node cache and gateway runtime removed
- [~] Maven/Compose builds and clean-checkout runtime still need to be run in an environment with Java/Maven and Docker

## Foundation and cache engine
- [x] Repository README, Maven reactor and setup instructions
- [x] Cache node, health endpoints, put/get/delete and input validation
- [x] TTL, capacity, LRU and LFU eviction
- [x] Cache-node metrics, events and request IDs
- [x] Seeded hot-set, uniform and high-cardinality LRU/LFU simulator

## Distributed behavior
- [x] Node registry, health checks, timeouts and deterministic rendezvous routing
- [x] Compose launcher for three independent Java nodes and one gateway
- [x] Synchronous replicated writes and replica read fallback
- [x] Replication status, partial-write reporting and persistence across restarts
- [~] Gateway persists partial replica operations and retries them after the
  target node is healthy; reads from a surviving copy also queue read repair.
  Full-cluster reconciliation and ownership rebalance are not implemented.
- [ ] Replication fault and recovery acceptance criteria verified

## Rate limiting and observability
- [x] Gateway token bucket, configurable default policy, `429` and retry guidance
- [x] Process-local policy state, allowed/rejected counters and dashboard display
- [x] Redis-backed shared rate-limit policy, buckets and counters in Compose;
  individually started gateways default to process-local buckets
- [x] Node and cluster metrics, bounded event history and deterministic alerts
- [x] Sanitized evidence package endpoint for future AI investigations

## Frontend
- [x] React + TypeScript dashboard with typed `fetch` API client
- [x] Tailwind utility styling across the dashboard and its operations panels
- [x] Cluster overview, cache explorer and real-time polling
- [x] Node health cards, replication summary, traffic/rate-limit counters and event timeline
- [x] Loading, empty, gateway error and operation error states
- [x] Session-only historical charts, route distribution topology and rate-limit policy editor
- [x] Evidence-only/model-backed ask and anomaly screens plus recommendation review, approval and apply actions

## AI operations
- [x] Python/FastAPI service, typed evidence schema and health endpoint
- [~] Bounded evidence client and optional model client with strict schema/citation checks; provider runtime and evaluation remain unverified
- [~] Evidence-linked anomaly investigations with bounded local persistence;
  incident timeline and evaluation fixtures remain
- [~] Allowlisted model-generated rate-limit recommendations with a complete
  review lifecycle and local persistence; shared lifecycle storage across
  gateways and model evaluation remain
- [x] Java gateway validates and revalidates proposals, applies approved values and records lifecycle events

## Delivery and verification
- [x] Cache-node and gateway Dockerfiles; Compose runs a three-node replicated cluster
- [x] Per-node persistent Docker volumes and readiness health checks
- [x] Compose includes gateway, three cache nodes, AI evidence service and frontend
- [x] Frontend lint and production build pass locally on 2026-12-22
- [x] CI workflow is configured for Java, frontend and AI checks (workflow run not verified)
- [ ] End-to-end demo and measured workload/failure scenarios
- [ ] Run the test suites and verify a clean-checkout setup
- [~] Operator authentication, optional Caddy TLS edge and bounded persistent
  event audit are implemented; external secret management, tamper-resistant
  audit storage and runtime deployment verification remain

## Remaining work, in priority order

The Java migration and current feature code are present, but a successful build
or runtime is not claimed until it has been run. Treat this section as the
current backlog; older sprint entries are historical planning notes.

### P0 — Build and behavioral verification
- [ ] Run the full Java Maven reactor on Java 21, including the cache-node and
  gateway modules, and fix every compilation or packaging failure.
- [~] Add Java unit and API integration coverage for cache TTL/eviction,
  routing, replica partial failures, rate-limit boundaries, and error contracts.
  Cache eviction/snapshot and gateway routing/rate-limit unit cases now exist;
  replication and HTTP contract coverage remains.
- [ ] Run the frontend lint/build and Python service checks in CI; confirm the
  GitHub Actions workflow passes on a clean checkout.
- [ ] Follow `start.md` from a clean checkout and verify node, gateway, AI
  service, and dashboard health endpoints plus one cache put/get/delete flow.

### P1 — Runtime recovery and state
- [~] Persist and retry partial writes/deletes and repair a missing replica
  after fallback reads. Full-cluster reconciliation, node membership changes,
  and multi-gateway coordination remain.
- [x] Share rate-limit bucket state through Redis for gateways configured with
  `RATE_LIMIT_STORE=redis`; Compose runs Redis with a persistent volume.
- [x] Persist gateway recommendation lifecycle in an atomic local snapshot;
  Compose mounts a gateway state volume and retains the existing 500-item cap.
- [x] Persist AI investigation records in a bounded atomic local snapshot;
  Compose mounts a dedicated AI state volume.

### P2 — Public deployment safeguards
- [x] Gateway supports mapped operator credentials for policy changes,
  recommendation review and apply; the mapped identity is recorded with events.
- [x] Public Compose overlay forces operator auth and requires a hostname and
  read-only Docker secret with identity-to-credential map; Caddy terminates TLS.
- [~] Compose persists sanitized bounded event history, including operator
  action records, to service volumes. External tamper-resistant audit storage
  and secret-manager integration remain deployment tasks.
- [ ] Add repeatable end-to-end failure and workload scenarios with measured
  results before making performance or recovery guarantees.

### Current limitations
- Replica writes are synchronous. If an operation reaches only some owners,
  the gateway persists a repair task and retries when the failed node is
  healthy. The repair queue is local to one gateway, and there is no complete
  inventory scan or rebalance when cluster membership changes.
- In Compose, bounded event histories persist to local service volumes.
  Recommendation and investigation history use separate local snapshots and
  are not shared across replicas. Rate-limit state is shared through Redis.
  Node cache snapshots are local to each node.
- Java unit tests cover cache eviction/snapshot restore, router selection,
  token-bucket limits, recommendation/repair persistence, operator auth, and
  event-history restore. A Redis integration test is enabled in CI. These tests
  have not been executed in this environment; HTTP contract and full replication
  failure coverage remains. CI configuration exists, but a successful workflow
  run and clean-checkout runtime have not been verified in this audit.
- Operator auth and a Caddy TLS edge are configured for the public Compose
  overlay; secret-manager integration and external tamper-resistant audit
  remain. TLS issuance and deployment identity credentials have not been
  runtime-verified.
