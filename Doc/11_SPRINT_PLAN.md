# 11 — Sprint Plan

Build a working vertical slice first; every sprint should end with a tested increment.

Progress audit: 2026-12-12. `[x]` means implementation is present, `[~]` is
partial, and `[ ]` is not present. Tests were not run during this audit; the
sprint `Done` criteria therefore remain unverified even where tasks are checked.

This sprint plan describes the initial Node.js implementation and is retained
as history. The Java migration status is tracked in `IMPLEMENTATION_CHECKLIST.md`.

## Sprint 0 — Baseline
- [x] Cache node implementation and local run instructions are present (runtime not verified in this audit).
- [x] Add README, `.gitignore`, `.env.example` and npm workspace scripts.
- [x] `/health` and `/actuator/health` endpoints are implemented (runtime not verified in this audit).
- [x] Add baseline tests (present; not run in this audit).
- [x] Baseline and feature increments are represented by Git commits.
**Done:** fresh checkout builds and health test passes.

## Sprint 1 — Single-node cache
- [x] Put/get/delete contracts.
- [x] Input validation and error envelope.
- [x] Request IDs and route/service tests (present; not run in this audit).
- [x] Document examples.
**Done:** operations and edge cases are tested.

## Sprint 2 — TTL and LRU
- [x] Expiry metadata and read-time expiry.
- [x] Optional bounded cleanup.
- [x] LRU and capacity.
- [x] Separate expiry and eviction metrics.
**Done:** TTL/LRU edge cases pass.

## Sprint 3 — LFU and workload simulator
- [x] LFU with deterministic tie-break.
- [x] Hot-set, uniform and high-cardinality workloads.
- [x] Seeded reproducible policy comparison with hit rate, evictions and sampled latency.
**Done:** measured hit rate/latency can be compared.

## Sprint 4 — Multi-node routing
- [x] Local cluster launcher starts three independent cache nodes.
- [x] Registry and health checks.
- [x] Rendezvous-hash routing and bounded timeouts.
- [x] No-healthy-node handling and integration tests (tests present; not run in this audit).
**Done:** stopped node is excluded from new routing.

## Sprint 5 — Gateway and rate limiting
- [x] Token bucket with injectable clock.
- [x] Gateway API and `429`.
- [~] Allowed/rejected counters are exposed; buckets are process-local and are not shared across gateway replicas.
**Done:** boundaries are covered by tests.

## Sprint 6 — Metrics/events
- [x] Node/cluster metrics.
- [x] Event envelope and bounded event history.
- [x] Cluster endpoints and deterministic threshold alerts.
- [x] Metric aggregation tests (present; not run in this audit).
**Done:** real workload changes API metrics.

## Sprint 7 — React dashboard
- [x] React + TypeScript dashboard with typed API client.
- [x] Overview, cache explorer, cluster/node metrics and event timeline.
- [x] Node health cards, route distribution topology, session-only charts and rate-limit policy editing.
- [~] Evidence-only ask/investigation UI exists; recommendation approval UI waits for guarded backend endpoints.
- [x] Loading, empty and error states; displayed metrics come from gateway APIs.
**Done:** dashboard reflects backend behavior.

## Sprint 8 — Replication and recovery
- [x] Synchronous two-copy writes and replica read fallback; partial writes are reported.
- [~] Per-node snapshots persist, but missed writes are not replayed and replicas are not repaired/rebalanced.
- [x] Replication state appears in API and dashboard; recovery behavior is not yet measured.
**Done:** behavior matches tests and documentation. Defer rather than fake it if time is short.

## Sprint 9 — AI service foundation
- [x] FastAPI service, health endpoint and typed evidence schema.
- [~] Bounded read-only gateway evidence client; broader telemetry tools remain.
- [~] Timeouts and request validation are implemented; fake-tool tests have not been added or run.
- [ ] Configurable model integration.
**Done:** one question can be answered using actual telemetry.

## Sprint 10 — LangGraph workflows
- [~] Evidence-only operator ask summary exists; model-backed intent analysis remains.
- [~] One-shot summary of observed anomaly alerts exists; persisted investigations and causal analysis remain.
- [ ] Incident timeline/summary.
- [ ] Evidence references and limitations.
- [ ] Scenario evaluation fixtures.
**Done:** known cases are grounded and missing evidence is handled honestly.

## Sprint 11 — Guarded recommendations
- [x] Allowlisted rate-limit proposal schema and Node.js policy validation.
- [x] Pending/approved/rejected/applied states and lifecycle audit events.
- [x] Approved changes are revalidated and rejected if the active policy changed.
- [~] Model can generate allowlisted rate-limit proposals and dashboard exposes approve/reject/apply; persistence and identity authorization remain.
- [ ] Authorization before public deployment.
**Done:** no configuration change without explicit approval and Node.js validation.

## Sprint 12 — Delivery
- [x] Dockerfiles and Compose include gateway, three cache nodes, AI service and frontend.
- [x] CI workflow covers backend tests, frontend lint/build and AI syntax (not yet run).
- [ ] End-to-end demo scripts and performance measurements.
- [~] README and known limitations updated; diagrams and final verification remain.
**Done:** clean-checkout setup works and tests pass.

**Prioritization:** correctness, metrics, routing and a real dashboard come before complex replication or multiple AI agents.

## Current status after the Java migration

The sprint entries above preserve the original delivery sequence and their
Node.js references are historical. The Java implementation is now the active
backend; use `IMPLEMENTATION_CHECKLIST.md` as the current source of truth for
what is present and what remains.

The next work is ordered by the current checklist: first obtain a clean Java
build and add/run service and API behavior coverage; then verify the documented
individual-service startup and the full Compose path. After those correctness
checks, design replica repair and shared rate-limit state, then add durable
recommendation/investigation history and deployment security controls.
