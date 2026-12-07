# Architecture Decision Records

Record meaningful changes here with date, status, context, decision and consequences.

## ADR-001 - Node.js owns cache correctness
**Status:** Accepted. Cache operations, TTL, eviction, rate limiting, routing, replication and health checks are deterministic Node.js responsibilities. AI analyzes telemetry and recommends changes but cannot bypass Node.js validation.

## ADR-002 - Separate Python AI service
**Status:** Accepted. Python hosts AI workflows and communicates with the Node.js backend through explicit HTTP contracts. Cache functionality remains available if AI is offline.

## ADR-003 - LangGraph for stateful workflows
**Status:** Accepted. LangGraph orchestrates tool calls, conditional paths, evidence gathering, approval pauses and verification. Use LangChain only where useful.

## ADR-004 - Defer RAG
**Status:** Accepted. Begin with live telemetry tools; add RAG only when curated runbooks and incident history exist.

## ADR-005 - Start with HTTP and polling
**Status:** Accepted. Add SSE/WebSocket or a broker when requirements justify the complexity.

## ADR-006 - Human approval
**Status:** Accepted. Recommendations require explicit approval and Node.js-side validation; record state transitions and verify applied changes.

## ADR-007 - Node.js backend instead of Java/Spring Boot
**Status:** Accepted. The backend is implemented as Node.js 22+ with Express 5,
npm workspaces and the built-in `node:test` runner. Cache state lives in a
process-local `Map`. This keeps one language across the backend tooling,
frontend tooling and deployment scripts while preserving the deterministic
service boundaries described in these documents.
