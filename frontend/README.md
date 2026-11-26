# CacheGrid Operations Dashboard

The dashboard reads live cluster status, metrics and events from the gateway. It
refreshes the overview every five seconds and includes a cache explorer for
storing, retrieving and deleting string values through the same gateway.

## Run locally

For a single node, start the cache node and gateway from `backend/` in separate
terminals:

```bash
npm start
npm run start:gateway
```

To run the local three-node replicated setup without Docker, use one terminal
instead:

```bash
cd backend
npm run start:cluster
```

In another terminal, start the dashboard:

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to `http://localhost:8001` by default. Set
`VITE_GATEWAY_URL` to change the development proxy target. For a separately
hosted dashboard, set `VITE_API_BASE_URL` to the gateway API base, for example
`https://cache.example.com/api/v1`.

The dashboard reports point-in-time counters, including replication health and
write outcomes. Counters reset when services restart. Cache entries persist on
disk when each node has `CACHE_PERSISTENCE_PATH` configured (enabled by the
local cluster launcher and Compose). A restarted node does not automatically
fetch writes it missed while it was down.
