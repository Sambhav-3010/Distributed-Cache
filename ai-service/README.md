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
The read-only endpoint is `GET /api/v1/ai/evidence`; it validates the gateway
response and caps the response body at 1 MiB. Gateway timeouts and failures
return `502` without exposing internal exception details.

Next slices add evidence-backed ask and investigation workflows, then guarded
recommendations. AI output remains unavailable until those workflows can cite
observed evidence and report limitations.
