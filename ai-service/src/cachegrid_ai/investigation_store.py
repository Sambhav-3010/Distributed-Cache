import json
import os
import tempfile
from pathlib import Path
from threading import Lock

from .schemas import InvestigationResponse


class InvestigationStore:
    """Bounded local history for evidence-only investigation responses."""

    def __init__(self, path: str | Path, limit: int = 500) -> None:
        self._path = Path(path)
        self._limit = max(1, limit)
        self._lock = Lock()
        self._items = self._load()

    def save(self, investigation: InvestigationResponse) -> None:
        with self._lock:
            self._items.append(investigation)
            self._items = self._items[-self._limit :]
            self._persist()

    def list(self, limit: int = 100) -> list[InvestigationResponse]:
        bounded_limit = max(1, min(limit, self._limit))
        with self._lock:
            return list(reversed(self._items[-bounded_limit:]))

    def _load(self) -> list[InvestigationResponse]:
        if not self._path.exists():
            return []
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            if not isinstance(raw, list):
                raise ValueError("investigation snapshot must be a JSON list")
            return [InvestigationResponse.model_validate(item) for item in raw[-self._limit :]]
        except (OSError, ValueError) as error:
            raise RuntimeError(f"Unable to load investigation history from {self._path}") from error

    def _persist(self) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        temporary_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self._path.parent,
                prefix=f"{self._path.name}.",
                suffix=".tmp",
                delete=False,
            ) as temporary:
                temporary_path = temporary.name
                json.dump(
                    [item.model_dump(mode="json") for item in self._items],
                    temporary,
                    ensure_ascii=False,
                    separators=(",", ":"),
                )
                temporary.flush()
                os.fsync(temporary.fileno())
            os.replace(temporary_path, self._path)
        except OSError as error:
            if temporary_path:
                try:
                    os.unlink(temporary_path)
                except OSError:
                    pass
            raise RuntimeError(f"Unable to persist investigation history to {self._path}") from error
