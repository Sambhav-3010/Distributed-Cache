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

The current `docker-compose.yml` builds three independent cache nodes, the
gateway, the Python AI service and the React dashboard. It waits for upstream
health checks, enables two-copy synchronous replication and mounts a separate
persistent volume for each cache node. The dashboard is available at
`http://localhost:3000` and proxies `/api/` and `/ai/` to the backend services.
The AI service uses evidence-only mode by default. Use `npm run start:cluster`
from `backend/` for the local Node.js cluster without the dashboard or AI API.

## CI stages
`.github/workflows/ci.yml` installs locked Node.js dependencies and runs backend
tests, lints/builds the frontend, and installs the AI dependencies before
checking Python syntax. Container builds and Compose integration checks remain
future CI stages. Jenkins can remain on host port 8080; do not bind another
service there.

## Observability
Structured stdout logs, request IDs, health endpoints, metrics, model
latency/error telemetry and AI investigation duration. Never log API keys or
sensitive prompt data.

## Production caveats
Local Compose is not production HA. Public deployment needs authentication,
secret management, TLS, resource limits, persistent audit storage and explicit
consistency/failover guarantees.
