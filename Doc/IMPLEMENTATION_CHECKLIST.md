# CacheGrid Implementation Checklist

Progress audit: 2026-12-09. `[x]` means implementation is present in the
repository; `[~]` means partial; `[ ]` means not implemented. Tests may exist
without having been run in this audit, so a checked item does not claim that
its acceptance criteria have been verified.

## Foundation and cache engine
- [x] Repository README, npm workspace and setup instructions
- [x] Cache node, health endpoints, put/get/delete and input validation
- [x] TTL, capacity, LRU and LFU eviction
- [x] Cache-node metrics, events and request IDs
- [x] Seeded hot-set, uniform and high-cardinality LRU/LFU simulator

## Distributed behavior
- [x] Node registry, health checks, timeouts and deterministic rendezvous routing
- [x] Local launcher for three independent nodes and one gateway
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
- [x] Cluster overview, cache explorer and real-time polling
- [x] Node health cards, replication summary, traffic/rate-limit counters and event timeline
- [x] Loading, empty, gateway error and operation error states
- [x] Session-only historical charts, route distribution topology and rate-limit policy editor
- [~] Evidence-only ask and anomaly investigation screens; recommendation approval waits for its backend lifecycle

## AI operations
- [x] Python/FastAPI service, typed evidence schema and health endpoint
- [~] Bounded read-only gateway evidence client and evidence-only ask summary; model-backed analysis remains
- [~] One-shot anomaly alert investigation with evidence references; persistence, incident timeline and evaluation fixtures remain
- [ ] Allowlisted recommendations with pending/approved/rejected/applied lifecycle
- [ ] Node.js validation, audit and apply endpoint for approved recommendations

## Delivery and verification
- [x] Cache-node and gateway Dockerfiles; Compose runs a three-node replicated cluster
- [x] Per-node persistent Docker volumes and readiness health checks
- [~] AI service Dockerfile exists; Python AI and frontend are not in Compose
- [ ] CI for backend, frontend and AI service
- [ ] End-to-end demo and measured workload/failure scenarios
- [ ] Run the test suites and verify a clean-checkout setup
- [ ] Authentication, TLS, secret management and durable audit storage for public deployment

## Next implementation slices
1. AI service foundation: FastAPI app, health endpoint, typed schemas and bounded
   read-only gateway client. Do not return generated answers until a model/tool
   workflow can ground them in evidence.
2. Evidence-backed ask and anomaly investigation workflows with fixed fixtures.
3. Guarded recommendations, Node.js validation/audit and dashboard approval UI.
4. Historical charts/topology, Compose integration, CI and end-to-end verification.
