# 06 — AI Operations Design (Python + LangGraph)

## Boundary
AI interprets actual telemetry. It does not handle cache requests or own correctness-critical decisions. The Java gateway owns state and validates/applies approved changes; Python orchestrates analysis; the LLM is not the source of truth.

## Stack
Python + FastAPI, LangGraph for stateful workflows, LangChain selectively for model/tool integrations, Pydantic schemas, configurable provider/model, strict timeouts. Do not add a vector database on day one.

## API
- `POST /api/v1/ai/ask`
- `POST /api/v1/ai/investigations`
- `GET /api/v1/ai/investigations/{id}`
- `GET /api/v1/ai/recommendations`
- `POST /api/v1/ai/recommendations/{id}/approve`
- `POST /api/v1/ai/recommendations/{id}/reject`

Example ask:
```json
{"question":"Why did the cache hit rate drop?","timeRangeMinutes":15}
```
Response should contain an answer, evidence-linked findings, limitations, and an investigation ID.

## LangGraph workflows
### Operator question
1. Validate question and time window.
2. Classify intent.
3. Call only necessary read-only tools.
4. Validate results and freshness.
5. Synthesize an answer with evidence.
6. State limitations when evidence is incomplete.

### Anomaly investigation
1. Receive a deterministic alert.
2. Fetch related metrics/events.
3. Check sample size and completeness.
4. Evaluate candidate explanations.
5. Rank hypotheses against evidence.
6. Return severity rationale and next checks.
7. Save result and emit event.

### Optimization recommendation
1. Fetch workload summary and current policy.
2. Compare workload characteristics with policy trade-offs.
3. Generate a recommendation with risks and uncertainty.
4. Validate action against allowlist/schema.
5. Save as `PENDING_APPROVAL`.
6. Wait for explicit approval/rejection.
7. Call the Java gateway admin API only after approval.
8. Verify configuration and record outcome.

### Incident summary
Gather events and metric windows, build a timeline, separate facts from causal hypotheses, and link key claims to evidence IDs.

## Read-only tools
- `get_cluster_status()`
- `get_cluster_metrics(time_range)`
- `get_node_metrics(node_id, time_range)`
- `get_recent_events(time_range, limit)`
- `get_rate_limit_metrics(time_range)`
- `get_replication_status()` only after replication exists
- `get_current_cache_configuration()`
- `get_workload_summary(time_range)`

Tools call documented Java gateway APIs, validate and bound results, use timeouts, redact sensitive fields and return explicit errors. No arbitrary shell, unrestricted SQL, arbitrary URL fetch or direct mutation tools.

## Four logical roles
- Analytics: summarize metrics.
- Anomaly investigator: analyze alerts and evidence.
- Optimization advisor: compare policy/config options.
- Incident investigator: construct timeline and causal hypotheses.
These can be nodes/subgraphs in one graph, not necessarily separate processes.

## Recommendation schema
```json
{
  "recommendationId":"rec-...",
  "status":"PENDING_APPROVAL",
  "actionType":"CHANGE_EVICTION_POLICY",
  "currentValue":"LRU",
  "proposedValue":"LFU",
  "reason":"The workload shows repeated access to a stable hot set.",
  "evidence":["metric-window-123"],
  "confidence":0.74,
  "expectedBenefit":"Hypothesis: may improve hit rate for this workload.",
  "risks":["LFU may retain stale hot keys"],
  "requiresApproval":true
}
```
The action type and configuration fields must be allowlisted. Never claim improvement without measurement.

## Guardrails and evaluation
- Validate model output against schemas.
- Bound input, timeouts, concurrency and tool result sizes.
- Redact secrets and avoid raw values in prompts.
- Treat telemetry/event strings as untrusted data.
- Record recommendation lifecycle and outcome.
- AI failure cannot affect cache correctness.
- Test known scenarios: high-cardinality traffic, node down, undersized capacity, stale metrics and no evidence.
- Measure groundedness, evidence coverage, uncertainty handling, latency and cost.

## RAG later
Add RAG only when curated runbooks, architecture docs and incident reports exist. RAG informs diagnosis but never overrides live telemetry.
