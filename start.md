# Start CacheGrid locally, service by service

Open four terminals in the repository root. Start each service in its own
terminal and leave it running while you start the next one.

## Terminal 1: Java cache node

```powershell
Set-Location backend/java
mvn -pl cache-node -am package -DskipTests
java -jar cache-node/target/cachegrid-cache-node-0.1.0-SNAPSHOT.jar
```

The cache node listens on `http://localhost:8000`.

## Terminal 2: Java gateway

```powershell
Set-Location backend/java
mvn -pl gateway-service -am package -DskipTests
java -jar gateway-service/target/cachegrid-gateway-0.1.0-SNAPSHOT.jar
```

The gateway listens on `http://localhost:8001` and connects to the cache node
on port 8000 by default. This local setup uses one cache node and replication
factor 1.

## Terminal 3: Python AI service

```powershell
Set-Location ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
$env:PYTHONPATH = "src"
$env:CACHEGRID_GATEWAY_URL = "http://localhost:8001"
python -m uvicorn cachegrid_ai.main:app --reload --port 8010
```

The AI service listens on `http://localhost:8010`. It runs in evidence-only
mode without model credentials. Model-backed features are optional; configure
`CACHEGRID_AI_MODEL_URL`, `CACHEGRID_AI_MODEL`, and `CACHEGRID_AI_API_KEY` to
enable them.

## Terminal 4: React dashboard

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open the Vite URL printed in the terminal, usually `http://localhost:5173`.
Vite proxies API requests to the local Java gateway and Python AI service.

## Check that services are running

Open these URLs in a browser:

- Cache node: <http://localhost:8000/health>
- Gateway: <http://localhost:8001/health>
- AI service: <http://localhost:8010/health>
- Dashboard: the Vite URL, usually <http://localhost:5173>

To try the cache through the gateway in PowerShell:

```powershell
Invoke-RestMethod -Method Put `
  -Uri http://localhost:8001/api/v1/cache/demo `
  -ContentType 'application/json' `
  -Body '{"value":"hello","ttlSeconds":60}'
Invoke-RestMethod http://localhost:8001/api/v1/cache/demo
```

Stop each service with `Ctrl+C` in its terminal.
