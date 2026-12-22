"""SQLite checkpoint store for lab runs (single writer)."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path


def encode(value) -> str:
    return json.dumps(value, allow_nan=False, separators=(",", ":"))


class RuntimeStore:
    def __init__(self, directory: str | Path):
        directory = Path(directory)
        directory.mkdir(parents=True, exist_ok=True)
        self.path = directory / "runtime.sqlite"
        self.db = sqlite3.connect(self.path, check_same_thread=False)
        with self.db:
            self.db.execute(
                """CREATE TABLE IF NOT EXISTS run (
                    run_id TEXT PRIMARY KEY,
                    body TEXT NOT NULL
                )"""
            )
            self.db.execute(
                """CREATE TABLE IF NOT EXISTS event (
                    run_id TEXT NOT NULL,
                    sequence INTEGER NOT NULL,
                    body TEXT NOT NULL,
                    PRIMARY KEY (run_id, sequence)
                )"""
            )

    def save_run(self, run_id: str, body: dict) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO run(run_id, body) VALUES (?, ?)",
                (run_id, encode(body)),
            )

    def append_event(self, run_id: str, sequence: int, body: dict) -> None:
        with self.db:
            self.db.execute(
                "INSERT INTO event(run_id, sequence, body) VALUES (?, ?, ?)",
                (run_id, sequence, encode(body)),
            )

    def load_run(self, run_id: str) -> dict | None:
        row = self.db.execute("SELECT body FROM run WHERE run_id = ?", (run_id,)).fetchone()
        return json.loads(row[0]) if row else None

    def events(self, run_id: str) -> list[dict]:
        rows = self.db.execute(
            "SELECT body FROM event WHERE run_id = ? ORDER BY sequence", (run_id,)
        ).fetchall()
        return [json.loads(r[0]) for r in rows]

    def close(self) -> None:
        self.db.close()
