import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from cachegrid_ai.investigation_store import InvestigationStore
from cachegrid_ai.schemas import InvestigationResponse


class InvestigationStoreTests(unittest.TestCase):
    def test_history_is_bounded_and_restored_after_restart(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "state" / "investigations.json"
            store = InvestigationStore(path, limit=2)
            store.save(investigation("first"))
            store.save(investigation("second"))
            store.save(investigation("third"))

            restored = InvestigationStore(path, limit=2)

            self.assertEqual(
                [item.investigationId for item in restored.list(10)],
                ["third", "second"],
            )


def investigation(identifier: str) -> InvestigationResponse:
    return InvestigationResponse(
        status="EVIDENCE_COLLECTED",
        investigationId=identifier,
        generatedAt=datetime.now(timezone.utc),
        summary="Observed alert summary",
        findings=[],
        evidence=[],
        limitations=[],
    )


if __name__ == "__main__":
    unittest.main()
