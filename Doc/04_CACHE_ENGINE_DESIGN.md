# 04 — Cache Engine Design

## Entry metadata
A cache entry needs key, value, creation time, last-access time, optional expiry time, LFU frequency metadata and optionally estimated size. Use wall-clock timestamps for display/audit; use an injectable/monotonic clock for elapsed-time behavior.

## Internal interface
```java
public interface CacheStore {
    CacheEntry put(String key, String value, Double ttlSeconds);
    CacheEntry get(String key);
    boolean delete(String key);
    Map<String, Object> snapshotStats();
}
```
Keep HTTP concerns outside this interface. The Spring Boot implementation uses
a synchronized in-memory map; routing, eviction and TTL remain separate concerns.

## TTL
- Decide whether omitted TTL means configured default or no expiry; document it.
- Reject `ttlSeconds <= 0` unless immediate expiry is an intentional contract.
- Reads must treat expired entries as absent; a cleanup sweep is supplementary.
- Count expirations separately from capacity evictions.
- Test expiry boundaries without relying on flaky sleeps.

## Concurrency
The Java cache node synchronizes cache mutations around its in-memory map. Keep
cleanup and eviction work bounded, and perform each read-modify-write operation
atomically within the cache service.

## LRU
Evict the least recently used entry. Target average O(1) operations using a hash map plus linked structure or a well-tested library. Test that successful reads update recency.

## LFU
Evict the least frequently used entry. Define deterministic tie-breaking (e.g. least recently used among tied frequencies), whether writes count as accesses, and whether frequency aging exists. Test these rules.

## Capacity
Start with maximum entry count rather than bytes. Updating an existing key should not increase unique-entry count. On a new key at capacity, evict according to the selected policy.

## Routing
The gateway uses deterministic rendezvous hashing over healthy nodes. Configure
node IDs/URLs, bounded timeouts and health criteria. Exclude unhealthy nodes. If
no node is healthy, return `503`. Retry only idempotent reads; do not blindly
retry writes.

## Replication/failover
The gateway supports synchronous writes to the configured number of rendezvous
owners and reads that can fall back to a surviving owner. A successful write
requires all selected owners to respond successfully. A failure during the
write can leave a partial copy, which is reported in the response and metrics.
This is not consensus or strong consistency: nodes do not coordinate concurrent
writes, and a restarted node does not replay missed writes. Local snapshots keep
each node's own entries across restarts; automatic repair and rebalance are not
implemented.

## Rate limiting
Start with token bucket: capacity, refill rate, consume token, allow/reject and retry calculation. Inject a clock for tests. Independent in-memory buckets across gateway replicas do not enforce one global limit.

## Failure semantics
- Restarted nodes restore their local persisted snapshot only when persistence is configured; they do not automatically recover writes missed while offline.
- Router timeout must be bounded and visible.
- AI unavailability must not affect cache reads/writes.
