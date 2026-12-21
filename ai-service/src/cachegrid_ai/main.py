import os
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI, HTTPException, Query

from .ask_workflow import summarize_evidence
from .gateway_client import GatewayClientError, GatewayEvidenceClient
from .investigation_workflow import investigate_evidence
from .investigation_store import InvestigationStore
from .model_client import ModelClientError, OpenAICompatibleModelClient
from .schemas import (
    AskRequest,
    AskResponse,
    EvidencePackage,
    InvestigationRequest,
    InvestigationResponse,
    RecommendationRequest,
)


def create_app(
    gateway_url: str | None = None,
    model_client: OpenAICompatibleModelClient | None = None,
    investigation_store_path: str | None = None,
) -> FastAPI:
    app = FastAPI(title="CacheGrid AI Operations API", version="0.1.0")
    client = GatewayEvidenceClient(
        gateway_url or os.getenv("CACHEGRID_GATEWAY_URL", "http://localhost:8001"),
        timeout_seconds=float(os.getenv("CACHEGRID_GATEWAY_TIMEOUT_SECONDS", "3")),
    )
    active_model_client = model_client or OpenAICompatibleModelClient.from_environment()
    store = InvestigationStore(
        investigation_store_path or os.getenv(
            "CACHEGRID_INVESTIGATION_STORE_PATH", "data/investigations.json"
        )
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
        normalized_from = _as_utc(from_time) if from_time else None
        normalized_to = _as_utc(to_time) if to_time else None
        if normalized_from and normalized_to and normalized_from > normalized_to:
            raise HTTPException(status_code=400, detail="from must be earlier than or equal to to")
        try:
            return await client.get_evidence(
                investigation_id=investigation_id,
                from_time=normalized_from.isoformat() if normalized_from else None,
                to_time=normalized_to.isoformat() if normalized_to else None,
                limit=limit,
            )
        except GatewayClientError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error

    @app.post("/api/v1/ai/ask", response_model=AskResponse)
    async def ask(request: AskRequest) -> AskResponse:
        to_time = datetime.now(timezone.utc)
        from_time = to_time - timedelta(minutes=request.timeRangeMinutes)
        try:
            evidence_package = await client.get_evidence(
                from_time=from_time.isoformat(), to_time=to_time.isoformat()
            )
        except GatewayClientError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        if active_model_client:
            try:
                return await active_model_client.analyze(request.question, evidence_package)
            except ModelClientError as error:
                raise HTTPException(status_code=502, detail=str(error)) from error
        return summarize_evidence(request.question, evidence_package)

    @app.post(
        "/api/v1/ai/investigations", response_model=InvestigationResponse
    )
    async def investigate(
        request: InvestigationRequest,
    ) -> InvestigationResponse:
        to_time = datetime.now(timezone.utc)
        from_time = to_time - timedelta(minutes=request.timeRangeMinutes)
        try:
            evidence_package = await client.get_evidence(
                from_time=from_time.isoformat(), to_time=to_time.isoformat()
            )
        except GatewayClientError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        result = investigate_evidence(evidence_package)
        store.save(result)
        return result

    @app.get("/api/v1/ai/investigations", response_model=list[InvestigationResponse])
    async def investigation_history(
        limit: int = Query(default=100, ge=1, le=500),
    ) -> list[InvestigationResponse]:
        return store.list(limit)

    @app.post("/api/v1/ai/recommendations")
    async def recommend(request: RecommendationRequest) -> dict:
        if active_model_client is None:
            raise HTTPException(
                status_code=503,
                detail="Model-backed recommendations are unavailable until model settings are configured",
            )
        to_time = datetime.now(timezone.utc)
        from_time = to_time - timedelta(minutes=request.timeRangeMinutes)
        try:
            evidence_package = await client.get_evidence(
                from_time=from_time.isoformat(), to_time=to_time.isoformat()
            )
            proposal = await active_model_client.create_rate_limit_recommendation(
                evidence_package
            )
            return await client.create_recommendation(proposal)
        except (GatewayClientError, ModelClientError) as error:
            raise HTTPException(status_code=502, detail=str(error)) from error

    return app


def _as_utc(value: datetime) -> datetime:
    if value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


app = create_app()
