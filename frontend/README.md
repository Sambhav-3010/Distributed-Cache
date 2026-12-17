# CacheGrid Operations Dashboard

The dashboard reads live cluster status, metrics and events from the gateway. It
refreshes the overview every five seconds and includes a cache explorer for
storing, retrieving and deleting string values through the same gateway.
The dashboard and its panels use Tailwind CSS utility classes for styling.

## Run locally

Build and start the Java cache node and gateway in separate terminals from
`backend/java/`:

```bash
mvn -pl cache-node -am package -DskipTests
java -jar cache-node/target/cachegrid-cache-node-0.1.0-SNAPSHOT.jar
```

In a second terminal, build and start the gateway:

```bash
mvn -pl gateway-service -am package -DskipTests
java -jar gateway-service/target/cachegrid-gateway-0.1.0-SNAPSHOT.jar
```

For a full three-node setup with the Python AI service, use `docker compose up --build` from the repository root.

In another terminal, start the dashboard:

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to `http://localhost:8001` by default. Set
`VITE_GATEWAY_URL` to change the development proxy target. The AI operations
panel proxies `/ai` to `http://localhost:8010`; start the service from
`ai-service/` and set `VITE_AI_SERVICE_URL` to change its development proxy
target. For a separately hosted dashboard, set `VITE_API_BASE_URL` to the
gateway API base and `VITE_AI_API_BASE_URL` to the AI API base.

Metric history is collected in browser memory while the dashboard is open and
is limited to the latest 72 samples. It is not a backend historical store.
Rate-limit policy changes apply to the running gateway process and reset on
restart. AI responses are evidence-only; recommendation approval controls are
available for rate-limit proposals. Approving a proposal and applying it are
separate actions; the gateway validates the proposal again before applying it.

The dashboard reports point-in-time counters, including replication health and
write outcomes. Counters reset when services restart. Cache entries persist on
disk when each node has `CACHE_PERSISTENCE_PATH` configured (enabled by the
local cluster launcher and Compose). A restarted node does not automatically
fetch writes it missed while it was down.
