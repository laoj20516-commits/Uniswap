"""Durable at-least-once evaluation with atomic evidence acknowledgement."""
from contextlib import closing
import json
import sqlite3
from threading import Event, Thread
import time
from uuid import uuid4


class Queue:
    def __init__(self, ledger, evaluate, clock=time.time):
        self.ledger = ledger
        self.evaluate = evaluate
        self.clock = clock
        self.stop = Event()
        self.worker = None
        with closing(ledger.connect()) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS event_queue (
                id TEXT PRIMARY KEY, source TEXT NOT NULL, body TEXT NOT NULL,
                state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
                ready REAL NOT NULL, lease TEXT, receipt TEXT)""")

    def submit(self, event_id, source, body):
        encoded = json.dumps(body, allow_nan=False, sort_keys=True, separators=(",", ":"))
        with closing(self.ledger.connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT source, body, state FROM event_queue WHERE id=?", (event_id,)).fetchone()
            if row and row[:2] != (source, encoded):
                raise ValueError("event ID conflict")
            if row is None:
                db.execute("INSERT INTO event_queue(id,source,body,ready) VALUES (?,?,?,?)",
                           (event_id, source, encoded, self.clock()))
            db.commit()
        return row[2] if row else "pending"

    def process_one(self):
        now = self.clock()
        lease = uuid4().hex
        with closing(self.ledger.connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            job = db.execute("""SELECT id,source,body,attempts FROM event_queue
                WHERE state IN ('pending','running') AND ready<=?
                ORDER BY ready,rowid LIMIT 1""", (now,)).fetchone()
            if not job:
                return False
            event_id, source, body, attempts = job
            if attempts >= 5:
                db.execute("UPDATE event_queue SET state='failed',lease=NULL WHERE id=?", (event_id,))
                db.commit()
                return True
            db.execute("UPDATE event_queue SET state='running',attempts=attempts+1,ready=?,lease=? WHERE id=?",
                       (now + 120, lease, event_id))
            db.commit()

        try:
            observation = json.loads(body)
            decisions = self.evaluate(source, observation)
            if "REJECT" in decisions.values():
                raise ValueError("detector rejected payload")
            with closing(self.ledger.connect()) as db:
                db.execute("BEGIN IMMEDIATE")
                if db.execute("SELECT lease FROM event_queue WHERE id=?", (event_id,)).fetchone() == (lease,):
                    row = self.ledger.append_in(db, source, observation, decisions, event_id=event_id)
                    db.execute("UPDATE event_queue SET state='done',lease=NULL,receipt=? WHERE id=?",
                               (row["sha256"], event_id))
                db.commit()
        except (OSError, RuntimeError, ValueError, sqlite3.Error):
            with closing(self.ledger.connect()) as db:
                db.execute("""UPDATE event_queue SET state=?,ready=?,lease=NULL
                    WHERE id=? AND lease=?""",
                    ("failed" if attempts >= 4 else "pending", self.clock() + min(30, 2 ** attempts),
                     event_id, lease))
        return True

    def counts(self):
        with closing(self.ledger.connect()) as db:
            return dict(db.execute("SELECT state,COUNT(*) FROM event_queue GROUP BY state"))

    def start(self):
        def work():
            while not self.stop.is_set():
                try:
                    if self.process_one():
                        continue
                except sqlite3.Error:
                    pass
                self.stop.wait(0.25)
        self.worker = Thread(target=work, name="gateway-event-queue", daemon=True)
        self.worker.start()

    def close(self):
        self.stop.set()
        if self.worker:
            self.worker.join(2)

