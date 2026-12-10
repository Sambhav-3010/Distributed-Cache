import httpx

from .schemas import EvidencePackage

MAX_EVIDENCE_BYTES = 1_048_576


class GatewayClientError(Exception):
    """Raised when the gateway cannot provide a valid evidence package."""


class GatewayEvidenceClient:
    def __init__(self, base_url: str, timeout_seconds: float = 3.0) -> None:
        self._base_url = base_url.rstrip("/")
        self._timeout = httpx.Timeout(timeout_seconds, connect=timeout_seconds)
        self._limits = httpx.Limits(max_connections=10, max_keepalive_connections=5)

    async def get_evidence(
        self,
        *,
        investigation_id: str | None = None,
        from_time: str | None = None,
        to_time: str | None = None,
        limit: int = 200,
    ) -> EvidencePackage:
        params: dict[str, str | int] = {"limit": limit}
        if investigation_id:
            params["investigationId"] = investigation_id
        if from_time:
            params["from"] = from_time
        if to_time:
            params["to"] = to_time

        try:
            async with httpx.AsyncClient(
                timeout=self._timeout, limits=self._limits
            ) as client:
                async with client.stream(
                    "GET", f"{self._base_url}/api/v1/ai/evidence", params=params
                ) as response:
                    response.raise_for_status()
                    content = bytearray()
                    async for chunk in response.aiter_bytes():
                        content.extend(chunk)
                        if len(content) > MAX_EVIDENCE_BYTES:
                            raise GatewayClientError("Gateway evidence response is too large")
            return EvidencePackage.model_validate_json(bytes(content))
        except GatewayClientError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise GatewayClientError("Gateway evidence request failed") from error

    async def create_recommendation(self, recommendation: dict) -> dict:
        try:
            async with httpx.AsyncClient(
                timeout=self._timeout,
                limits=self._limits,
            ) as client:
                response = await client.post(
                    f"{self._base_url}/api/v1/recommendations",
                    json=recommendation,
                )
                response.raise_for_status()
                if len(response.content) > 262_144:
                    raise GatewayClientError("Gateway recommendation response is too large")
                result = response.json()
                if not isinstance(result, dict):
                    raise GatewayClientError("Gateway returned an invalid recommendation response")
                return result
        except GatewayClientError:
            raise
        except (httpx.HTTPError, ValueError) as error:
            raise GatewayClientError("Gateway recommendation request failed") from error
