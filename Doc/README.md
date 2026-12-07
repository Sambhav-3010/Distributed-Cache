# CacheGrid - Distributed In-Memory Cache & AI Operations Platform

CacheGrid is a portfolio-grade distributed cache with a deterministic Node.js core, React dashboard, and separate Python AI operations service.

## Documentation map
- `01_PRODUCT_SCOPE_AND_ROADMAP.md` - requirements and milestones
- `02_SYSTEM_ARCHITECTURE.md` - component boundaries and decisions
- `03_BACKEND_MODULES_AND_CONTRACTS.md` - npm workspaces and API contracts
- `04_CACHE_ENGINE_DESIGN.md` - TTL, LRU/LFU, routing, replication
- `05_EVENTS_METRICS_AND_OBSERVABILITY.md` - metrics and event schema
- `06_AI_OPERATIONS_DESIGN.md` - Python, LangGraph workflows, guardrails
- `07_FRONTEND_DASHBOARD.md` - screens and UI data flows
- `08_DATA_AND_CONFIGURATION.md` - DTOs, configuration, data ownership
- `09_TESTING_STRATEGY.md` - unit through end-to-end tests
- `10_DOCKER_DEPLOYMENT_AND_CI.md` - ports, Compose, CI
- `11_SPRINT_PLAN.md` - implementation order
- `12_API_EXAMPLES.md` - example requests
- `DECISIONS.md` - architecture decision records
- `IMPLEMENTATION_CHECKLIST.md` - progress tracker

## Technology direction
- Backend: Node.js 22+, Express 5, npm workspaces, built-in `node:test`.
- Frontend: React, Vite, TypeScript, Tailwind, Recharts, React Flow.
- AI: Python, FastAPI, LangGraph; LangChain selectively.
- Operations: Docker Compose first, health endpoints/structured logs, metrics exporter later.
- Cache data remains in memory initially. Add persistent storage only when needed.

**Version note:** verify that selected Node.js/Express dependency versions are released and compatible at implementation time. Pin versions.

## Core rule
**Node.js owns correctness. AI analyzes and recommends; it does not own cache correctness.** Cache operations, TTL, eviction, rate limiting, routing, replication and health checks are deterministic and tested. AI recommendations require validation, approval and audit.

## Suggested repository layout
```text
cachegrid/
├── backend/
│   ├── package.json
│   ├── common-library/
│   ├── cache-node/
│   ├── cache-router-service/
│   ├── gateway-service/
│   ├── rate-limiter-service/
│   └── monitoring-service/
├── ai-service/
├── frontend/
├── docker-compose.yml
├── CacheGrid_Documentation_Pack/
└── Readme.md
```
Do not create an independent service for every class. Rate limiting and monitoring may begin as modules and split later if justified.

## First steps
1. Keep the existing cache node on port `8000`.
2. Verify `/health`, put/get/delete and `/actuator/health`.
3. Add tests.
4. Implement TTL and LRU, then LFU.
5. Add a second node and router.
6. Add metrics/events before AI.
7. Add AI only after real telemetry exists.
