# 10 - Docker, Deployment, and CI

## Runtime layout

The root Compose stack runs three Java 21 cache nodes, the Spring Boot gateway,
the Python AI operations service, and the React dashboard. Compose uses service
DNS names and container ports for internal traffic. Separate named volumes keep
each cache node's local snapshot across container restarts.

```bash
docker compose up --build
```

The dashboard is available at `http://localhost:3000`, the gateway at
`http://localhost:8001`, the AI API at `http://localhost:8010`, and cache nodes
at ports `8000`, `8002`, and `8003`. Stop the stack with `docker compose down`.
Use `docker compose down -v` only when you intend to remove cached data too.

## Local Java development

Java 21 and Maven 3.6.3 or newer are required. From `backend/java/`, build all
modules with `mvn verify`. To run from a clean checkout, package the selected
application and its shared module, then launch its executable jar:

```bash
mvn -pl cache-node -am package -DskipTests
java -jar cache-node/target/cachegrid-cache-node-0.1.0-SNAPSHOT.jar
```

For the gateway, use `-pl gateway-service -am` and the corresponding gateway jar.
Configure node IDs, cache URLs, replica count, rate-limit policy, and alert
thresholds with the `CACHE_*`, `CACHE_NODES`, `REPLICATION_FACTOR`,
`RATE_LIMIT_*`, and `ALERT_*` environment variables.

## CI

`.github/workflows/ci.yml` runs the Maven reactor on Java 21, lints and builds the
React application, and installs the Python AI service dependencies before
checking its source. Java Maven modules currently have no automated test suite;
`mvn verify` provides compilation and packaging checks. Add service-level and
contract tests before treating CI as behavior verification.

## Observability and evidence

The gateway exposes cluster status, node snapshots, replication status,
aggregated metrics, bounded merged events, an SSE stream, and a sanitized
time-window evidence package. The Python service consumes that package for
evidence-only investigations and optional model-backed analysis. The gateway
evaluates deterministic alert thresholds and records transitions as events.

## Operational limits

This Compose deployment is a local demonstration, not production HA. Cache
replicas do not automatically repair missed writes after a node returns.
Rate-limit buckets and recommendation history are in memory and local to one
gateway process. Public deployment still needs authentication, TLS, secret
management, durable audit storage, and explicit recovery guarantees.
