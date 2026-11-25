# CacheGrid Operations Dashboard

The dashboard reads live cluster status, metrics and events from the gateway. It
refreshes the overview every five seconds and includes a cache explorer for
storing, retrieving and deleting string values through the same gateway.

## Run locally

Start the cache node and gateway from `backend/` first:

```bash
npm start
npm run start:gateway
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

The dashboard reports point-in-time counters. They reset when the cache node or
gateway restarts; historical charts and replication status are not available in
this version.
