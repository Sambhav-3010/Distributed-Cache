# 09 — Testing Strategy

## Tooling
- The Java Maven reactor is built in CI with `mvn verify` on Java 21.
- Java unit tests cover cache eviction/snapshot restore, routing, rate limits,
  recommendation and replica-repair restart persistence, operator auth, and
  event-history restore. Redis sharing is covered by an opt-in integration test
  enabled in CI. HTTP contract and end-to-end replication failure coverage
  remains.
- The AI service uses standard-library `unittest` for its local persistence
  behavior; CI runs `python -m unittest discover -s tests -v` in `ai-service/`.
- Run `mvn verify` from `backend/java/` for the full Java verification suite.

## Pyramid
1. Unit tests for algorithms/validation.
2. Service tests for cache and rate limiter.
3. API integration tests.
4. Contract tests between services.
5. End-to-end demo scenarios.
6. Load/fault-injection tests after correctness.

## Cache tests
- Put/get, overwrite, delete existing/missing, missing lookup.
- TTL expiry and invalid TTL.
- Capacity eviction.
- LRU recency and LFU frequency/tie-break.
- Concurrent access.
- Updating existing key does not increase entry count.
Use an injectable clock instead of flaky sleeps.

## Router tests
- Select healthy node and skip unhealthy node.
- No healthy nodes returns `503`.
- Timeout/failure behavior is bounded.
- Distribution matches documented strategy.
- Retries do not duplicate unsafe writes.

## Rate-limit tests
- Allow with token, reject without token, refill, retry calculation.
- Deterministic boundary with fake clock.
- Isolation by client/policy.
- Concurrent requests cannot overspend tokens.

## Metrics/events tests
- Counters increment correctly.
- TTL expiration differs from capacity eviction.
- Cluster hit rate aggregates counts first.
- Event has ID/timestamp/source/type.
- Event buffer is bounded.
- Raw keys never appear in metric labels.
- Alerts enforce minimum sample count.

## AI tests
Use fake tools and fixed fixtures:
- correct tool selection
- evidence IDs included
- missing/stale evidence handled honestly
- malformed output rejected/validated
- action types allowlisted
- no direct mutation tool
- approval required and Java gateway validates/audits
- prompt-injection text in telemetry treated as data
- model timeout does not affect cache service

Keep real-LLM tests separate and optional.

## End-to-end scenarios
1. Put/get/delete and verify hit/miss counters.
2. Expire key and verify expiration counter.
3. Fill small cache and verify LRU/LFU victim.
4. Stop a node and verify routing skips it.
5. Trigger a deterministic anomaly, run AI investigation, verify evidence and pending recommendation.

## Performance
Measure baseline first, then compare one/multiple nodes and LRU/LFU on reproducible workloads. Report environment/sample size; never present unmeasured gains as fact.
