# Java backend migration

The Spring Boot replacement is being added in `java/` as a Maven multi-module
project. `cache-node` and `gateway-service` are separate applications, and
`common-library` will hold shared API contracts. React and the Python AI
service remain separate processes.

The cache-node module now includes the existing cache HTTP routes, TTL and
LRU/LFU behavior, capacity eviction, request IDs, metrics, bounded event
history/SSE, and atomic snapshots.
The gateway module now tracks node health, routes by rendezvous hashing, proxies
cache operations with synchronous replica writes and read fallback, and exposes
cluster status, aggregated cache metrics, replication status, and merged cluster
events. Cache requests use a configurable in-memory token bucket with policy and
metrics endpoints. The gateway event stream, evidence package, and recommendation
API are still being migrated.
The existing Node services remain the active runtime until both applications
and the Compose setup have been migrated.

Build from this directory with `mvn verify`; run each application with
`mvn -pl cache-node spring-boot:run` or
`mvn -pl gateway-service spring-boot:run`. Java 21 and Maven 3.6.3 or newer
are required.

Container builds are available from this directory with
`docker build -f cache-node/Dockerfile -t cachegrid-cache-node .` and
`docker build -f gateway-service/Dockerfile -t cachegrid-gateway .`. The root
Compose stack still runs the Node services until Java endpoint parity is complete.
