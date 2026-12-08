from .schemas import AskResponse, EvidencePackage, EvidenceReference, Finding


def summarize_evidence(question: str, evidence: EvidencePackage) -> AskResponse:
    """Summarize observed telemetry without inferring an unobserved cause."""
    facts = evidence.facts
    metrics = facts.get("metrics", {})
    cluster_metrics = metrics.get("cluster", {})
    events = facts.get("events", [])
    metric_time = metrics.get("generatedAt") or evidence.generatedAt
    references = [
        EvidenceReference(
            evidenceId=f"metric-snapshot:{metric_time}",
            kind="metric_snapshot",
            observedAt=metric_time,
        )
    ]
    findings: list[Finding] = []
    event_ids = [event["eventId"] for event in events if event.get("eventId")]
    if event_ids:
        event_reference_ids = [f"event:{event_id}" for event_id in event_ids]
        references.extend(
            EvidenceReference(
                evidenceId=f"event:{event['eventId']}",
                kind="event",
                observedAt=event["occurredAt"],
            )
            for event in events
            if event.get("eventId") and event.get("occurredAt")
        )
        findings.append(
            Finding(
                statement=f"The gateway returned {len(events)} observed event(s) in the requested window.",
                evidenceIds=event_reference_ids,
            )
        )

    hit_rate = cluster_metrics.get("hitRate")
    if isinstance(hit_rate, (int, float)):
        findings.append(
            Finding(
                statement=f"The current cluster hit rate is {hit_rate:g}% in a point-in-time snapshot.",
                evidenceIds=[references[0].evidenceId],
            )
        )

    answer_parts = [finding.statement for finding in findings]
    if not answer_parts:
        answer_parts.append("The gateway returned no usable metric or event evidence.")
    causal_question = any(
        word in question.casefold()
        for word in ("why", "cause", "reason", "because")
    )
    limitations = list(evidence.limitations)
    if causal_question:
        limitations.append(
            "The available evidence supports observations only; it does not establish why an event or metric change occurred."
        )

    return AskResponse(
        analysisMode="EVIDENCE_ONLY",
        investigationId=evidence.investigationId,
        answer=" ".join(answer_parts),
        findings=findings,
        evidence=references,
        limitations=limitations,
    )
