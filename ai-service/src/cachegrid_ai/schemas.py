from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class TimeRange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    from_time: datetime = Field(alias="from")
    to: datetime


class EvidencePackage(BaseModel):
    """Observed gateway evidence. This schema intentionally has no AI findings."""

    model_config = ConfigDict(extra="forbid")

    investigationId: str
    generatedAt: datetime
    timeRange: TimeRange
    facts: dict[str, Any]
    limitations: list[str]


class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question: str = Field(min_length=1, max_length=2000)
    timeRangeMinutes: int = Field(default=15, ge=1, le=1440)


class EvidenceReference(BaseModel):
    evidenceId: str
    kind: str
    observedAt: datetime


class Finding(BaseModel):
    statement: str
    evidenceIds: list[str]


class AskResponse(BaseModel):
    analysisMode: str
    investigationId: str
    answer: str
    findings: list[Finding]
    evidence: list[EvidenceReference]
    limitations: list[str]


class ModelFinding(BaseModel):
    model_config = ConfigDict(extra="forbid")

    statement: str = Field(min_length=1, max_length=1000)
    evidenceIds: list[str] = Field(min_length=1, max_length=20)


class ModelAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: str = Field(min_length=1, max_length=4000)
    findings: list[ModelFinding] = Field(max_length=30)
    limitations: list[str] = Field(max_length=20)


class RateLimitValue(BaseModel):
    model_config = ConfigDict(extra="forbid")

    capacity: int = Field(ge=1, le=1_000_000)
    refillPerSecond: float = Field(ge=0.001, le=10_000)


class ModelRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    proposedValue: RateLimitValue
    rationale: str = Field(min_length=1, max_length=1000)
    expectedBenefit: str = Field(min_length=1, max_length=500)
    confidence: float = Field(ge=0, le=1)
    risks: list[str] = Field(min_length=1, max_length=10)
    evidenceIds: list[str] = Field(min_length=1, max_length=30)


class InvestigationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timeRangeMinutes: int = Field(default=15, ge=1, le=1440)


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timeRangeMinutes: int = Field(default=60, ge=1, le=1440)


class InvestigationResponse(BaseModel):
    status: str
    investigationId: str
    generatedAt: datetime
    summary: str
    findings: list[Finding]
    evidence: list[EvidenceReference]
    limitations: list[str]
