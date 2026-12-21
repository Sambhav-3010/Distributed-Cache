from .schemas import (
    EvidencePackage,
    EvidenceReference,
    Finding,
    InvestigationResponse,
)


def investigate_evidence(evidence: EvidencePackage) -> InvestigationResponse:
    """Report observed anomaly alerts without inventing a causal explanation."""
    events = evidence.facts.get("events", [])
    alerts = [event for event in events if event.get("eventType") == "ANOMALY_DETECTED"]
    findings: list[Finding] = []
    references: list[EvidenceReference] = []

    for alert in alerts:
        event_id = alert.get("eventId")
        occurred_at = alert.get("occurredAt")
        if not event_id or not occurred_at:
            continue
        evidence_id = f"event:{event_id}"
        references.append(
            EvidenceReference(
                evidenceId=evidence_id,
                kind="anomaly_event",
                observedAt=occurred_at,
            )
        )
        details = alert.get("message") or "Anomaly alert recorded by the gateway."
        findings.append(Finding(statement=details, evidenceIds=[evidence_id]))

    if findings:
        summary = f"Found {len(findings)} deterministic anomaly alert(s) in the observed event window."
    else:
        summary = "No deterministic anomaly alert was present in the observed event window."

    limitations = list(evidence.limitations)
    limitations.append(
        "This investigation summarizes recorded alerts and does not establish their root cause."
    )
    limitations.append(
        "Investigation history is stored on this AI service's local data volume; it is not shared across replicas."
    )
    return InvestigationResponse(
        status="EVIDENCE_COLLECTED",
        investigationId=evidence.investigationId,
        generatedAt=evidence.generatedAt,
        summary=summary,
        findings=findings,
        evidence=references,
        limitations=limitations,
    )
