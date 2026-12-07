# 07 — Frontend Dashboard

## Stack and structure
React + Vite + TypeScript, Tailwind, Axios or typed `fetch`, Recharts, React Flow for topology, optional Framer Motion.

```text
src/
├── app/                 # app, routes, providers
├── api/                 # client, cache, cluster, metrics, ai
├── features/
│   ├── overview/
│   ├── cache-explorer/
│   ├── cluster-topology/
│   ├── metrics/
│   ├── events/
│   ├── rate-limits/
│   └── ai-operations/
├── components/          # metric card, status, loading/error states
├── hooks/
├── types/
└── styles/
```

## Screens
### Overview
Cluster status, request rate, hit/miss rate, P50/P95 latency, entry count, evictions, recent events and AI findings.

### Cache explorer
Put/get/delete test keys, TTL and node info, missing/expired errors. Display only explicitly requested test values.

### Cluster topology
Node health, request distribution and latency; node details panel. Include text/icon status, not color alone.

### Metrics
Time window, request volume, hit rate, latency, evictions and expirations; compare nodes and show units.

### Events/incidents
Filter by time, severity, type and node. Timeline, event details, correlation ID and optional AI summary.

### Rate limits
Policies and allowed/rejected charts; protect policy editing.

### AI operations
Question box, time-window selector, answer/evidence panel, facts vs hypotheses, limitations/freshness, recommendations and approve/reject controls.

## Data behavior
- Finished widgets use real APIs; no fake metrics.
- Poll first; migrate to SSE/WebSocket when justified.
- Handle loading, empty, stale, error and last-updated states.
- Ignore stale responses after filters change.
- Do not render AI output as trusted HTML.
- Show an action as applied only after backend confirmation.

## Acceptance criteria
Metrics reconcile with backend counters; node failures appear in topology/events; AI shows evidence and limitations; approval UI reflects server results; backend outage shows an error rather than pretending stale data is current.
