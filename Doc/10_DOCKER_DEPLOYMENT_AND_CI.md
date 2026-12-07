# 10 - Docker, Deployment, and CI

## Deployment order
1. Run cache node locally.
2. Run multiple nodes on different ports.
3. Run router/gateway.
4. Run frontend.
5. Run Python AI service.
6. Add Dockerfiles/Compose once services work locally.
7. Add CI.
8. Add Prometheus/Grafana if useful.

## Local ports
| Component | Port |
|---|---:|
| Cache node 1 | 8000 |
| Gateway | 8001 |
| Cache node 2 | 8002 |
| Cache node 3 | 8003 |
| Rate limiter if separate | 8004 |
| Monitoring if separate | 8005 |
| Frontend | 3000 or Vite default |
| Jenkins | 8080 |
| Python AI service | 8010 |

Within Compose, use service names and container ports, not host `localhost`.

## Local runtime
```bash
cd backend
npm install
npm start
```

The cache node reads `PORT` (default `8000`) and `CACHE_NODE_ID` (default
`node-1`) from the environment. The backend `package.json` is an npm
workspace; `npm test` delegates to the cache node's `node --test` suite.

## Compose principles
- One container per independently deployed process.
- Configure node IDs, peer URLs, limits and model settings through environment variables.
- Add health checks and readiness-aware startup.
- AI API key must not be required to start the Node.js cache stack.
- Use optional Compose profiles for AI if needed.
- Never commit secrets; bound resource use and log volume.

The current `docker-compose.yml` builds the gateway and three independent cache
nodes, waits for each node's `/health` check, enables two-copy synchronous
replication, and mounts a separate persistent volume for each node. The React
dashboard and planned Python AI service are not included in Compose yet. Use
`npm run start:cluster` from `backend/` for the equivalent local Node.js cluster.

## CI stages
Checkout → Node.js install/lint/tests → Python lint/tests → frontend
lint/build → container build → Compose integration tests → publish approved
artifacts. Jenkins can remain on host port 8080; do not bind another service
there.

## Observability
Structured stdout logs, request IDs, health endpoints, metrics, model
latency/error telemetry and AI investigation duration. Never log API keys or
sensitive prompt data.

## Production caveats
Local Compose is not production HA. Public deployment needs authentication,
secret management, TLS, resource limits, persistent audit storage and explicit
consistency/failover guarantees.
