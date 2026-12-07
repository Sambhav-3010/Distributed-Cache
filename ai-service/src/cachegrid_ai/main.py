import os
from datetime import datetime

from fastapi import FastAPI, HTTPException, Query

from .gateway_client import GatewayClientError, GatewayEvidenceClient
from .schemas import EvidencePackage


def create_app(gateway_url: str | None = None) -> FastAPI:
    app = FastAPI(title="CacheGrid AI Operations API", version="0.1.0")
    client = GatewayEvidenceClient(
        gateway_url or os.getenv("CACHEGRID_GATEWAY_URL", "http://localhost:8001"),
        timeout_seconds=float(os.getenv("CACHEGRID_GATEWAY_TIMEOUT_SECONDS", "3")),
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "UP", "service": "cachegrid-ai"}

    @app.get("/api/v1/ai/evidence", response_model=EvidencePackage)
    async def evidence(
        investigation_id: str | None = Query(default=None, alias="investigationId", max_length=128),
        from_time: datetime | None = Query(default=None, alias="from"),
        to_time: datetime | None = Query(default=None, alias="to"),
        limit: int = Query(default=200, ge=1, le=500),
    ) -> EvidencePackage:
        if from_time and to_time and from_time > to_time:
            raise HTTPException(status_code=400, detail="from must be earlier than or equal to to")
        try:
            return await client.get_evidence(
                investigation_id=investigation_id,
                from_time=from_time.isoformat() if from_time else None,
                to_time=to_time.isoformat() if to_time else None,
                limit=limit,
            )
        except GatewayClientError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error

    return app


app = create_app()
