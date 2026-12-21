# CacheGrid AI Operations Service

This initial service slice exposes health and a bounded, read-only proxy to the
gateway's observed evidence package. It does not call a language model, invent
findings, or mutate cache configuration.

## Run locally

```bash
python -m venv .venv
# Activate the virtual environment, then:
pip install -r requirements.txt
set PYTHONPATH=src
set CACHEGRID_GATEWAY_URL=http://localhost:8001
uvicorn cachegrid_ai.main:app --reload --port 8010
```

On PowerShell, set the environment variables with `$env:PYTHONPATH = "src"` and
`$env:CACHEGRID_GATEWAY_URL = "http://localhost:8001"` before starting Uvicorn.
The read-only endpoints are `GET /api/v1/ai/evidence`, `POST /api/v1/ai/ask`,
`POST /api/v1/ai/investigations`, and `POST /api/v1/ai/recommendations`. The ask workflow returns a deterministic
summary of observed metrics/events with evidence references and limitations;
its `analysisMode` is `EVIDENCE_ONLY` by default. If all model settings are
configured, ask responses use an OpenAI-compatible chat completions endpoint
and return `MODEL_BACKED`. Every finding must cite IDs from the supplied
evidence package or the request fails. Investigations summarize recorded
anomaly alerts, persist a bounded history locally, and expose it through
`GET /api/v1/ai/investigations?limit=100`. Set
`CACHEGRID_INVESTIGATION_STORE_PATH` to choose the JSON snapshot path. Compose
stores it in the `ai-state` volume; separate AI replicas do not share this file.
Recommendations are restricted to a rate-limit policy proposal and are created
as `PENDING_APPROVAL`; the AI service cannot apply them.
AI requests validate gateway evidence, whose response body is capped at 1 MiB.
Gateway timeouts and failures return `502` without exposing internal exception
details.

Copy `.env.example` values into the service environment to configure the model.
All three values `CACHEGRID_AI_MODEL_URL`, `CACHEGRID_AI_MODEL`, and
`CACHEGRID_AI_API_KEY` are required together. The URL must be the complete
`/chat/completions` endpoint; the timeout is bounded to 1–60 seconds. Model
responses and prompts are size-limited, event text is passed as untrusted data,
and prompts include observed counters/events without cache values, keys or event
attributes.

Next slices add identity authorization and evaluate model groundedness.
