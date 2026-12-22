# 02 — System Architecture

## Principles
1. Java and Spring Boot own correctness-critical behavior.
2. Python hosts AI workflows separately.
3. Build telemetry before AI.
4. Use explicit versioned HTTP/JSON contracts first.
5. Add distribution incrementally.
6. Require human approval for operational changes.
7. Propagate request IDs and expose metrics/events.

## Logical architecture
```text
React Dashboard ───────┬────────────── AI Operations API
                       │                       │
                       ▼                       ▼
                  API Gateway             Python AI Service
                       │                       │
              ┌────────┴────────┐           LangGraph
              ▼                 ▼              │
        Rate Limiter       Cache Router     Analytics /
                                │           Anomaly /
                         ┌──────┼──────┐    Optimization /
                         ▼      ▼      ▼    Incident nodes
                       Node 1 Node 2 Node 3
                         │      │      │
                         └──────┴──────┘
                                ▼
                       Metrics + Events
```
This is the current service layout. Rate limiting, routing and monitoring are
modules inside the gateway process; cache nodes are independent processes.

## Responsibilities
- **Gateway:** public API, validation, request ID, routing and error mapping; no cache algorithm logic.
- **Rate limiter:** deterministic request policy. Initially can be a gateway module.
- **Router:** node registry/health, node selection, timeouts and routing events.
- **Cache node:** local store, TTL, eviction, health and local statistics.
- **Monitoring:** aggregate metrics, recent events and incident timeline; initially can be embedded.
- **AI service:** bounded read-only tools, LangGraph workflows, evidence-backed answers; no direct cache mutation.
- **Frontend:** actual cluster state, metrics, events, cache explorer and AI console.

## Runtime model
Each cache node is a Java 21 Spring Boot process. Cache state is held in a
process-local map. Cache operations are synchronized and deterministic; no
shared mutable global state is exposed across processes.

## Communication
Services communicate over HTTP/JSON. The gateway exposes SSE for events. Redis
stores shared rate-limit policy, buckets and counters when gateways are
configured for Redis mode; local development defaults to in-process buckets.

## Failure boundaries
- AI outage must not affect cache requests.
- Model timeout must not block cache operations.
- Missing metrics produce “insufficient evidence.”
- Node restart restores its local snapshot when persistence is configured.
- Partial replica writes/deletes are stored by the gateway and retried when the
  target becomes healthy; a read from a surviving replica queues a repair.
  Repair state is local to one gateway and does not scan or rebalance the full
  cluster after membership changes.
- If no nodes are healthy, return a clear `503`.
- Approved changes pass gateway validation and are recorded as bounded events.
  Operator credentials can be required for policy updates and recommendation
  review/apply. Compose persists sanitized event history to local volumes.

## Security boundaries
AI tools may call specific read-only telemetry APIs. Never grant arbitrary shell, unrestricted SQL, arbitrary URL-fetch or direct mutation access. Treat event text and telemetry as untrusted data. The optional public Compose overlay requires an operator credential map and places Caddy in front of loopback-bound application services for TLS termination.
