# 05 — Events, Metrics, and Observability

## Minimum metrics
| Metric | Type | Meaning |
|---|---|---|
| `cache_requests_total` | Counter | Operations by operation/result |
| `cache_hits_total` | Counter | Successful lookups |
| `cache_misses_total` | Counter | Missing/expired lookups |
| `cache_evictions_total` | Counter | Capacity removals |
| `cache_expirations_total` | Counter | TTL removals |
| `cache_entries` | Gauge | Current entry count |
| `cache_operation_duration_ms` | Histogram/summary | Operation latency |
| `node_up` | Gauge | Node health |
| `router_requests_total` | Counter | Routed requests by result/node |
| `rate_limit_allowed_total` | Counter | Allowed requests |
| `rate_limit_rejected_total` | Counter | Rejected requests |
| `replication_lag_ms` | Gauge | Only if replication exists |

Never label metrics with raw keys, user IDs or arbitrary values. This creates unbounded cardinality and can leak information.

## Derived metrics
- Hit rate = hits / (hits + misses) × 100.
- Miss rate = misses / (hits + misses) × 100.
- Error rate = failed / total × 100.
- P95 latency = 95th percentile of measured latencies in the selected window.
Handle zero denominators. Aggregate counts before computing cluster hit rate; do not average node percentages.

## Event envelope
```json
{
  "eventId":"evt-...",
  "eventType":"NODE_UNHEALTHY",
  "occurredAt":"2026-10-22T10:00:00Z",
  "severity":"WARN",
  "source":"cache-router",
  "nodeId":"node-2",
  "requestId":"req-...",
  "message":"Node health check failed",
  "attributes":{"consecutiveFailures":3}
}
```
Bound and sanitize attributes; do not include secrets or raw cache values.

## Initial event types
`CACHE_EVICTION`, `CACHE_TTL_EXPIRED`, `NODE_UNHEALTHY`, `NODE_RECOVERED`, `ROUTE_FAILED`, `RATE_LIMIT_REJECTED`, `REPLICATION_FAILED`, `REPLICATION_RECOVERED`, `ANOMALY_DETECTED`, `AI_INVESTIGATION_COMPLETED`, `AI_RECOMMENDATION_CREATED`, `AI_RECOMMENDATION_APPROVED`, `AI_RECOMMENDATION_REJECTED`, `CONFIG_CHANGE_APPLIED`.

## Deterministic alerts
Examples: hit-rate drop over a configured threshold and minimum sample count; sustained P95 latency rise; node transition to down; eviction spike; rate-limit rejection spike. Configure and test thresholds.

## Live updates
Start with REST polling. Add SSE for one-way browser updates; WebSocket only if bidirectional real-time communication is needed. Add a broker only when requirements justify it.

## AI evidence package
Include investigation ID, time range, cluster snapshot, aggregated metric windows, relevant events, health changes, configuration values and freshness timestamps. The AI must distinguish observed facts from hypotheses.
