"""Single-writer SQLite state for local synthetic experiments."""
import json
from pathlib import Path
import sqlite3


def encode(value):
    return json.dumps(value, allow_nan=False, separators=(",", ":"))


class RuntimeStore:
    def __init__(self, directory):
        directory = Path(directory)
        directory.mkdir(parents=True, exist_ok=True)
        # Separate database: this kernel-released lease must not block state commits.
        self.owner = sqlite3.connect(directory / "runtime-owner.sqlite", timeout=0,
                                     check_same_thread=False)
        self.db = None
        try:
            try:
                self.owner.execute("BEGIN IMMEDIATE")
            except sqlite3.OperationalError as error:
                if getattr(error, "sqlite_errorcode", None) == 5 or str(error) == "database is locked":
                    raise RuntimeError("runtime directory already has a writer") from error
                raise
            self.db = sqlite3.connect(directory / "runtime.sqlite", check_same_thread=False)
            with self.db:
                self.db.execute("""CREATE TABLE IF NOT EXISTS policy (
                    version INTEGER PRIMARY KEY, body TEXT NOT NULL
                )""")
                self.db.execute("""CREATE TABLE IF NOT EXISTS runtime (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    pending TEXT, last_run TEXT
                )""")
                self.db.execute("""CREATE TABLE IF NOT EXISTS attempt (
                    run_id TEXT NOT NULL, number INTEGER NOT NULL,
                    state TEXT NOT NULL CHECK (state IN ('RUNNING','INTERRUPTED','FINALIZED')),
                    PRIMARY KEY (run_id, number)
                )""")
                self.db.execute("""CREATE TABLE IF NOT EXISTS event_journal (
                    run_id TEXT NOT NULL, attempt INTEGER NOT NULL, sequence INTEGER NOT NULL,
                    body TEXT NOT NULL, PRIMARY KEY (run_id, attempt, sequence),
                    FOREIGN KEY (run_id, attempt) REFERENCES attempt(run_id, number)
                )""")
                self.db.execute("INSERT OR IGNORE INTO runtime (id) VALUES (1)")
            self.db.execute("PRAGMA foreign_keys = ON")
        except BaseException:
            self.close()
            raise

    def load(self, default):
        with self.db:
            self.db.execute("INSERT OR IGNORE INTO policy VALUES (1, ?)", (encode(default),))
        history = {version: json.loads(body) for version, body in self.db.execute(
            "SELECT version, body FROM policy ORDER BY version")}
        pending, last = self.db.execute("SELECT pending, last_run FROM runtime WHERE id = 1").fetchone()
        return history, json.loads(pending) if pending else None, json.loads(last) if last else None

    def save_policy(self, policy):
        with self.db:
            self.db.execute("INSERT INTO policy VALUES (?, ?)", (policy["version"], encode(policy)))

    def reserve(self, job):
        with self.db:
            changed = self.db.execute(
                "UPDATE runtime SET pending = ? WHERE id = 1 AND pending IS NULL", (encode(job),))
            if changed.rowcount != 1:
                raise RuntimeError("experiment already queued")

    def latest_attempt(self, run):
        row = self.db.execute(
            "SELECT MAX(number) FROM attempt WHERE run_id = ?", (run,)).fetchone()
        return row[0]

    def events(self, run, attempt):
        return [json.loads(body) for (body,) in self.db.execute(
            "SELECT body FROM event_journal WHERE run_id = ? AND attempt = ? ORDER BY sequence",
            (run, attempt))]

    def begin_attempt(self, run, prefix):
        with self.db:
            previous = self.latest_attempt(run)
            number = (previous or 0) + 1
            self.db.execute("""UPDATE attempt SET state = 'INTERRUPTED'
                            WHERE run_id = ? AND state = 'RUNNING'""", (run,))
            self.db.execute("INSERT INTO attempt VALUES (?, ?, 'RUNNING')", (run, number))
            self.db.executemany("INSERT INTO event_journal VALUES (?, ?, ?, ?)", (
                (run, number, row["sequence"], encode(row)) for row in prefix))
        return number

    def append_event(self, run, attempt, row):
        with self.db:
            self.db.execute("INSERT INTO event_journal VALUES (?, ?, ?, ?)",
                            (run, attempt, row["sequence"], encode(row)))

    def attempts(self, run):
        return [{"attempt": number, "status": state, "events": count}
                for number, state, count in self.db.execute(
                    """SELECT a.number, a.state, COUNT(e.sequence) FROM attempt AS a
                    LEFT JOIN event_journal AS e ON e.run_id = a.run_id AND e.attempt = a.number
                    WHERE a.run_id = ? GROUP BY a.number, a.state ORDER BY a.number""", (run,))]


    def finish(self, job, summary):
        with self.db:
            changed = self.db.execute(
                "UPDATE runtime SET pending = NULL, last_run = ? WHERE id = 1 AND pending = ?",
                (encode(summary), encode(job)))
            if changed.rowcount != 1:
                raise RuntimeError("queued experiment changed before commit")
            self.db.execute("""UPDATE attempt SET state = 'FINALIZED'
                            WHERE run_id = ? AND state = 'RUNNING'""", (job[0],))

    def close(self):
        try:
            if self.db is not None:
                self.db.close()
        finally:
            self.owner.close()

