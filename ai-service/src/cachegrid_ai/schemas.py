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
