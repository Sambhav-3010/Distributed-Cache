# CacheGrid Implementation Checklist

Progress audit: 2026-12-17. `[x]` means implementation is present in the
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
- [~] Recovery: persisted local copies survive restart, but missed writes are not
  replayed and there is no automatic replica repair or rebalance
- [ ] Replication fault and recovery acceptance criteria verified

## Rate limiting and observability
- [x] Gateway token bucket, configurable default policy, `429` and retry guidance
- [x] In-process policy state, allowed/rejected counters and dashboard display
- [ ] Shared limit state across gateway replicas (current buckets are process-local)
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
- [~] One-shot anomaly alert investigation with evidence references; persistence, incident timeline and evaluation fixtures remain
- [~] Allowlisted in-memory rate-limit recommendations with model generation and pending/approved/rejected/applied lifecycle; persistence and identity authorization remain
- [x] Java gateway validates and revalidates proposals, applies approved values and records lifecycle events

## Delivery and verification
- [x] Cache-node and gateway Dockerfiles; Compose runs a three-node replicated cluster
- [x] Per-node persistent Docker volumes and readiness health checks
- [x] Compose includes gateway, three cache nodes, AI evidence service and frontend
- [x] CI workflow builds Java, builds/lints frontend and checks AI syntax (workflow not yet run)
- [ ] End-to-end demo and measured workload/failure scenarios
- [ ] Run the test suites and verify a clean-checkout setup
- [ ] Authentication, TLS, secret management and durable audit storage for public deployment

## Remaining follow-up beyond backend language migration
1. Add Java service and API contract tests, then run CI and clean-checkout Compose verification.
2. Add replica repair/resync, shared rate-limit state, and durable recommendation/audit storage.
3. Add identity authorization, TLS and secret management before public deployment.
