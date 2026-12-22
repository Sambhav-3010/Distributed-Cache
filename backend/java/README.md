# Java backend

This Maven reactor contains the CacheGrid cache node, gateway, shared API
library, and workload simulator. React remains a separate frontend and the
Python/FastAPI AI service consumes evidence from the gateway.

## Build

Use Java 21 and Maven 3.6.3 or newer. From this directory:

```bash
mvn verify
```

To build one application with its shared library, run
`mvn -pl cache-node -am package -DskipTests` or
`mvn -pl gateway-service -am package -DskipTests`, then run the executable jar
from the module's `target/` directory.

## Services

The cache node provides cache operations, TTL, LRU/LFU eviction, local snapshots,
metrics, bounded events and SSE. The gateway provides health-aware rendezvous
routing, synchronous replicated writes, replica read fallback, per-node and
cluster telemetry, bounded event history and SSE, deterministic alerts, a
process-local token bucket, rate-limit policy management, a sanitized AI
evidence package, and reviewed recommendations with stale-policy validation.

The workload simulator compares seeded hot-set, uniform and high-cardinality
traces under LRU and LFU. Its usage is documented in
[`workload-simulator/README.md`](workload-simulator/README.md).

## Configuration and deployment

The root Compose stack uses the Java Dockerfiles and starts three cache nodes,
the gateway, AI service, and frontend. Set `CACHE_NODES`, `REPLICATION_FACTOR`,
`CACHE_PERSISTENCE_PATH`, `RATE_LIMIT_CAPACITY`, `RATE_LIMIT_REFILL_PER_SECOND`,
and `ALERT_*` settings through the environment. Build each image from this
directory with `docker build -f cache-node/Dockerfile .` or
`docker build -f gateway-service/Dockerfile .`.

The gateway persists partial replica operations in `REPLICA_REPAIR_PERSISTENCE_PATH`
and retries them when the target node is healthy. Reads that find a replica copy
also queue repair for missing owners. This queue is local to one gateway and
does not perform full-cluster inventory or rebalance after membership changes.
Rate-limit buckets use Redis when `RATE_LIMIT_STORE=redis`; the Compose stack
uses this mode and persists Redis state in `redis-state`. Individual gateway
startup defaults to the existing in-memory bucket store.
Sensitive policy and recommendation actions can require operator credentials.
Configure `OPERATOR_AUTH_REQUIRED=true` and `OPERATOR_API_KEYS` as a JSON map
from operator IDs to credentials. The dashboard keeps credentials only in the
current browser tab's session storage; the gateway records the mapped operator
ID with policy and recommendation review events.
Compose binds application ports to loopback. Its optional `public-edge` profile
runs Caddy on ports 80 and 443 and automatically manages TLS for
`PUBLIC_HOSTNAME`. It requires a read-only Docker secret file containing a JSON
map of operator IDs to credentials. Populate the ignored source file through
your deployment secret manager; the gateway records the mapped ID with policy
and recommendation review events.
In Compose, node and gateway event histories are persisted as bounded snapshots
under their respective service data volumes. These files survive container
restarts but are not an external tamper-resistant audit service.
The Redis sharing integration test is opt-in with
`-Dcachegrid.redis.integration-tests=true`; CI starts Redis and enables it.
Recommendation lifecycle state is stored atomically at
`RECOMMENDATION_PERSISTENCE_PATH` (default `data/recommendations.json`); Compose
mounts this under the `gateway-state` volume. This is local durability, not
shared storage for multiple gateway replicas. Unit tests cover cache
eviction/snapshot restore, gateway routing/rate limits, and recommendation
restart state; HTTP contract, replication failure, and clean-checkout runtime
verification remain follow-up work.
