# 12 - API Examples

These are target contracts; update this file if a deliberate implementation
decision changes them.

## Put
```bash
curl -X PUT "http://localhost:8001/api/v1/cache/user:123" \
  -H "Content-Type: application/json" \
  -d '{"value":"Sambhav","ttlSeconds":300}'
```

## Get
```bash
curl "http://localhost:8001/api/v1/cache/user:123"
```
Missing/expired key: `404` with `CACHE_KEY_NOT_FOUND`.

## Delete
```bash
curl -X DELETE "http://localhost:8001/api/v1/cache/user:123"
```

## Sprint 1 node API
The current Node.js cache node exposes this simpler surface on port `8000`:

```bash
curl -X POST "http://localhost:8000/cache?key=user:123&value=Sambhav"
curl "http://localhost:8000/cache/user:123"
curl -X DELETE "http://localhost:8000/cache/user:123"
```

## Health
```bash
curl "http://localhost:8000/health"
curl "http://localhost:8000/actuator/health"
```

## Cluster
```bash
curl "http://localhost:8001/api/v1/cluster/status"
curl "http://localhost:8001/api/v1/cluster/nodes"
curl "http://localhost:8001/api/v1/cluster/metrics"
```

## Ask AI
```bash
curl -X POST "http://localhost:8010/api/v1/ai/ask" \
  -H "Content-Type: application/json" \
  -d '{"question":"Why did the hit rate drop?","timeRangeMinutes":15}'
```
Response should contain answer, evidence-linked findings, limitations and
investigation ID.

## Recommendation lifecycle
AI creates `PENDING_APPROVAL` → operator reviews evidence/risks → approves or
rejects → Node.js validates the approved action → system verifies resulting
config → audit records outcome. The UI must display server-confirmed results,
not just change local state.
