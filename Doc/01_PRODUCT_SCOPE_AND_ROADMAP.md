# 01 — Product Scope and Roadmap

## Product statement
CacheGrid is a distributed in-memory cache with an AI operations layer for telemetry analysis, anomaly investigation, incident summaries and guarded optimization recommendations.

## Main use cases
- Store, retrieve and delete key/value entries.
- Expire entries using TTL and compare LRU/LFU.
- Route requests across healthy nodes.
- Enforce per-client/API-key rate limits.
- Inspect cluster and per-node metrics.
- Observe node failures and recovery.
- Ask AI questions grounded in real telemetry.
- Review and approve/reject recommendations.
- Inspect incident timelines.

## Functional requirements
### Cache
- Put/get/delete; capacity and TTL configuration.
- LRU and LFU eviction.
- Consistent errors for invalid, missing and expired keys.
- Per-node statistics.

### Cluster
- Multiple independent nodes.
- Health checks and membership state.
- Documented deterministic routing strategy.
- Unhealthy nodes excluded from new requests.
- Replication/failover added only after routing works, with explicit consistency guarantees.

### Rate limiting
- Token bucket initially.
- Configurable policy, `429` response, retry guidance and counters.
- Document that local in-memory limits are not globally consistent across gateway replicas.

### Observability
- Requests, hits/misses, latency, evictions, expirations, entry count and node health.
- Structured events, dashboard charts and timeline.
- No raw keys as metric labels.

### AI
- Natural-language questions over real metrics/events.
- Evidence-backed investigation and incident summaries.
- Workload recommendations with uncertainty.
- Human approval and audit trail for changes.

## Non-functional requirements
- Correctness before novelty.
- Validated APIs and consistent error envelopes.
- No committed secrets.
- Health endpoint per service.
- Tests for edge cases and failures.
- UI loading, empty, stale and error states.
- Missing telemetry must produce uncertainty, not invented explanations.

## Non-goals for first release
- Redis protocol compatibility, multi-region deployment, consensus/strong consistency, unrestricted autonomous changes, guaranteed AI performance predictions, Kubernetes before Compose, RAG before a useful corpus exists.

## Success criteria
1. Run three nodes and route requests.
2. Display actual metrics and node health.
3. Demonstrate TTL and LRU/LFU differences.
4. Inject a node failure and show routing behavior.
5. Enforce rate limits.
6. Trigger an anomaly from real workload/failure.
7. Ask AI for an evidence-grounded explanation.
8. Require approval for recommendations.
9. Run tests and launch from documented instructions.

See `11_SPRINT_PLAN.md` for the ordered plan.
