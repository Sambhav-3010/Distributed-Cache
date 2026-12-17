# Architecture Decision Records

Record meaningful changes here with date, status, context, decision and consequences.

## ADR-001 - Java owns cache correctness
**Status:** Accepted. Cache operations, TTL, eviction, rate limiting, routing, replication and health checks are deterministic Java/Spring Boot responsibilities. AI analyzes telemetry and proposes changes but cannot bypass Java gateway validation.

## ADR-002 - Separate Python AI service
**Status:** Accepted. Python hosts AI workflows and communicates with the Java gateway through explicit HTTP contracts. Cache functionality remains available if AI is offline.

## ADR-003 - LangGraph for stateful workflows
**Status:** Planned. Add LangGraph when workflows need durable state, resumable approvals or multi-step orchestration; the current AI paths remain small, bounded workflows.

## ADR-004 - Defer RAG
**Status:** Accepted. Begin with live telemetry tools; add RAG only when curated runbooks and incident history exist.

## ADR-005 - Start with HTTP and polling
**Status:** Accepted. HTTP/JSON is the service contract. SSE is used for live event updates; add a broker when event volume, durability or multiple consumers justify it.

## ADR-006 - Human approval
**Status:** Accepted. Recommendations require explicit approval, Java-side validation, revalidation at apply time, and lifecycle events.

## ADR-007 - Node.js backend instead of Java/Spring Boot
**Status:** Superseded by ADR-008. The Node.js implementation was the original backend and has been removed after the Java migration.

## ADR-008 - Migrate the backend to Java/Spring Boot
**Status:** Accepted. The cache node and gateway run as separate Spring Boot applications in the Maven reactor. React remains on its existing toolchain and the AI operations service remains Python/FastAPI. This preserves the API boundaries while moving backend ownership to Java.
