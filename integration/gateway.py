"""Local integration for non-sensitive SyncNode telemetry."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import sqlite3
import ssl
from urllib.parse import urlsplit
import sys
from uuid import uuid4

HERE = Path(__file__).resolve().parent
LAB = Path(os.getenv("SYNCNODE_LAB_SOURCE", str(HERE.parent / "packages" / "SyncNode-Defensive-Lab-v2.2")))
sys.path.insert(0, str(LAB))
from detection import MARKER, POLICY, sri
from experiments import observation
from lab import digest
from monitors import evaluate
from event_queue import Queue

ZERO = "0" * 64
CHAINS = {"tron:0x2b6653dc", "tron:0xcd8690dc"}
WALLET_STATES = {"pairing", "connected", "disconnected", "rejected", "invalid_qr", "preview_ready", "permissions_updated"}
SCRIPT_FIXTURE = "/* syncnode synthetic integrity fixture */"
BROWSER_FIELDS = {"elapsed_seconds", "interacted", "storage_marker_exposed", "integrity_matches"}


def strict_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def parse_json(raw):
    return json.loads(raw, object_pairs_hook=strict_pairs,
                      parse_constant=lambda _: (_ for _ in ()).throw(ValueError("invalid JSON number")))


def exact(obj, keys):
    if type(obj) is not dict or set(obj) != set(keys):
        raise ValueError("unexpected or missing fields")


BROWSER_V25 = {"errors", "csp_violations", "page_hides", "canary_found"}


def render_browser(event, detector=evaluate):
    extended = type(event) is dict and set(event) == BROWSER_FIELDS | BROWSER_V25
    exact(event, BROWSER_FIELDS | BROWSER_V25 if extended else BROWSER_FIELDS)
    if extended and (type(event["canary_found"]) is not bool or any(
            type(event[name]) is not int or not 0 <= event[name] <= 1000
            for name in ("errors", "csp_violations", "page_hides"))):
        raise ValueError("invalid lifecycle or security counts")
    for field in BROWSER_FIELDS - {"elapsed_seconds"}:
        if type(event[field]) is not bool:
            raise ValueError("invalid browser observation")
    text = SCRIPT_FIXTURE
    decisions = {
        "M01": detector("M01", {"type": "scheduled_runtime_check",
                                "elapsed_seconds": event["elapsed_seconds"], "user_interaction": event["interacted"]}),
        "M02": detector("M02", {"type": "synthetic_storage_canary", "location": "owner_lab",
                                "exposed": event["storage_marker_exposed"]}),
        "M03": detector("M03", {"type": "synthetic_external_script", "origin": "local-fixture.invalid",
                                "csp": POLICY, "script": text,
                                "integrity": sri(text.encode())
                                if event["integrity_matches"] and not event.get("csp_violations") else ""}),
    }
    if extended:
        decisions["M08"] = detector("M08", {"type": "mock_storage_scan", "scope": "fixture_only",
                                           "public": MARKER if event["canary_found"] else ""})
    return decisions


def render_wallet(event, detector=evaluate):
    extended = type(event) is dict and set(event) == {"network", "stage", "session"}
    exact(event, {"network", "stage", "session"} if extended else {"network", "stage"})
    if type(event["network"]) is not str or event["network"] not in CHAINS:
        raise ValueError("unsupported TRON network")
    if type(event["stage"]) is not str or event["stage"] not in WALLET_STATES:
        raise ValueError("unsupported wallet lifecycle status")
    stage = event["stage"]
    blocked = stage in {"rejected", "invalid_qr"}
    decisions = {"M05": detector("M05", {"type": "mock_wallet_state", "simulated": True,
                                           "state": "TRANSACTION_PENDING" if blocked else "OBSERVED",
                                           "approved": not blocked, "fixture_transfer_accepted": False})}
    if extended:
        if event["session"] not in ("valid", "invalid", "unknown"):
            raise ValueError("unsupported session validation state")
        if event["session"] != "unknown":
            decisions["M04"] = detector("M04", {"type": "synthetic_permission_change",
                                              "permission": "rc2_session",
                                              "state": "expected" if event["session"] == "valid" else "unexpected"})
    return decisions


def render_network_fixture(event, detector=evaluate):
    exact(event, {"network", "destination", "mock_key_access", "canary_visible"})
    for field in ("network", "destination"):
        if type(event[field]) is not str or event[field] not in CHAINS:
            raise ValueError("unsupported fixture network")
    if any(type(event[field]) is not bool for field in ("mock_key_access", "canary_visible")):
        raise ValueError("invalid fixture flags")
    cross_network = event["network"] != event["destination"]
    return {
        "M06": detector("M06", observation("R06", cross_network, "network-fixture")),
        "M07": detector("M07", observation("R07", event["mock_key_access"] and (
            cross_network or event["destination"] == "tron:0x2b6653dc"), "network-fixture")),
        "M08": detector("M08", observation("R08", cross_network and event["canary_visible"], "network-fixture")),
    }


def lab_checks():
    run = uuid4().hex
    fixtures = (("R04", "M04", False), ("R06", "M06", False),
                ("R07", "M07", True), ("R08", "M08", True))
    return {module: evaluate(module, observation(case, suspicious, run))
            for case, module, suspicious in fixtures}


class Ledger:
    def __init__(self, path):
        self.path = str(path)
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, body TEXT NOT NULL)")
            exists = db.execute("SELECT 1 FROM sqlite_master WHERE name = 'network_evidence'").fetchone()
            if not exists:
                db.execute("""CREATE TABLE network_evidence (
                    network TEXT NOT NULL, seq INTEGER NOT NULL, event_seq INTEGER NOT NULL UNIQUE,
                    previous_sha256 TEXT NOT NULL, sha256 TEXT NOT NULL,
                    PRIMARY KEY (network, seq))""")
                self._verify(db, backfill=True)
            db.commit()

    def connect(self):
        return sqlite3.connect(self.path, timeout=5, isolation_level=None)

    def append(self, source, observation, decisions):
        with closing(self.connect()) as db:
            db.execute("BEGIN IMMEDIATE")
            row = self.append_in(db, source, observation, decisions)
            db.commit()
        return row

    def append_in(self, db, source, observation, decisions, event_id=None):
        row = {"schema_version": "2.5", "event_id": event_id or uuid4().hex, "source": source,
               "observed_at": datetime.now(timezone.utc).isoformat(),
               "observation": observation, "decisions": dict(decisions)}
        prev = db.execute("SELECT seq, body FROM events ORDER BY seq DESC LIMIT 1").fetchone()
        if prev:
            previous = json.loads(prev[1])
            claimed = previous.pop("sha256")
            if digest(previous) != claimed:
                raise ValueError("previous evidence record invalid")
        else:
            claimed = ZERO
        row.update(sequence=prev[0] + 1 if prev else 1, previous_sha256=claimed)
        parent = {"type": "synthetic_parent", "run": claimed}
        row["decisions"].setdefault("M10", evaluate("M10", {"type": "evidence_link", "parent": parent,
                                                            "parent_run": claimed, "run": claimed,
                                                            "parent_sha256": digest(parent)}))
        row["sha256"] = digest(row)
        db.execute("INSERT INTO events VALUES (?, ?)", (row["sequence"], json.dumps(row)))
        network = self._network(row)
        if network:
            head = db.execute("SELECT seq, sha256 FROM network_evidence WHERE network = ? ORDER BY seq DESC LIMIT 1",
                              (network,)).fetchone() or (0, ZERO)
            self._partition(db, network, head, row)
        return row


    @staticmethod
    def _network(row):
        if row["source"] not in {"rc2_wallet", "network_fixture"}:
            return None
        network = row["observation"]["network"]
        if network not in CHAINS:
            raise ValueError("invalid evidence network")
        return network

    @staticmethod
    def _partition(db, network, head, row, *, verify=False):
        seq, previous = head
        body = (network, seq + 1, row["sequence"], previous)
        checksum = digest([*body, row["sha256"]])
        if verify:
            stored = db.execute("SELECT * FROM network_evidence WHERE event_seq = ?", (row["sequence"],)).fetchone()
            if stored != (*body, checksum):
                raise ValueError("network evidence chain invalid")
        else:
            db.execute("INSERT INTO network_evidence VALUES (?, ?, ?, ?, ?)", (*body, checksum))
        return seq + 1, checksum

    def _verify(self, db, *, backfill=False):
        recent = []
        previous = ZERO
        heads = {network: (0, ZERO) for network in sorted(CHAINS)}
        for seq, blob in db.execute("SELECT seq, body FROM events ORDER BY seq"):
            row = json.loads(blob)
            claimed = row.pop("sha256")
            if seq != row["sequence"] or row["previous_sha256"] != previous or digest(row) != claimed:
                raise ValueError("audit chain invalid")
            previous = claimed
            row["sha256"] = claimed
            network = self._network(row)
            if network:
                heads[network] = self._partition(db, network, heads[network], row, verify=not backfill)
            recent.append(row)
            if len(recent) > 20:
                recent.pop(0)
        if db.execute("SELECT COUNT(*) FROM network_evidence").fetchone()[0] != sum(head[0] for head in heads.values()):
            raise ValueError("network evidence count invalid")
        return recent, previous, heads

    def snapshot(self):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN")
            recent, previous, heads = self._verify(db)
        return {"events": recent[::-1], "head_sha256": previous,
                "network_heads": {network: {"count": count, "sha256": checksum}
                                  for network, (count, checksum) in heads.items()},
                "lab_version": "2.5", "ios_real_device": "REVIEW_REQUIRED" if any(row["source"] == "ios_evidence" for row in recent)
                else "NOT_TESTED", "production": "PENDING"}


def validate_fixture_request(event):
    exact(event, ())
    return {}


def run_team_fixture(workers, run):
    from experiments import EXPERIMENTS
    outcomes = []
    decisions = {}
    for case, (module, _) in EXPERIMENTS.items():
        for sample in ("control", "suspicious"):
            fixture = workers.call("red", "generate", case, sample, run)
            decision = workers.call("blue", "detect", module, fixture, {})
            outcomes.append(workers.call("purple", "classify", sample, decision))
            if sample == "suspicious":
                decisions[module] = decision
    summary = workers.call("purple", "summarize", outcomes)
    counts, rejected = summary["counts"], summary["rejected"]
    status = "FAIL" if counts["FP"] or counts["FN"] or rejected else "PASS"
    if workers.call("white", "supervise", status, counts, rejected) != "PASS":
        raise ValueError("four-team regression did not pass")
    return decisions


def make_server(port, ledger, wallet_key=None, browser_key=None, *, queue=None,
                bind="127.0.0.1", origin=None):
    if any(key is not None and (len(key) < 32 or not key.isascii() or not key.isalnum())
           for key in (wallet_key, browser_key)):
        raise ValueError("gateway keys require at least 32 ASCII alphanumeric characters")
    if wallet_key is not None and wallet_key == browser_key:
        raise ValueError("wallet and lab inputs require separate keys")

    authority = urlsplit(origin).netloc if origin else None

    class Handler(BaseHTTPRequestHandler):
        timeout = 5

        def log_message(self, *_):
            pass

        def send(self, status, body, content_type="application/json"):
            data = json.dumps(body, ensure_ascii=False).encode() if not isinstance(body, bytes) else body
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy",
                             "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(data)

        def valid_host(self):
            return self.headers.get("Host") == (authority or f"127.0.0.1:{self.server.server_port}")

        def do_GET(self):
            if not self.valid_host():
                return self.send(403, {"error": "denied"})
            assets = {"/": ("index.html", "text/html; charset=utf-8"),
                      "/app.js": ("app.js", "text/javascript; charset=utf-8"),
                      "/style.css": ("style.css", "text/css; charset=utf-8")}
            if self.path == "/fixture.js":
                return self.send(200, SCRIPT_FIXTURE.encode(), "text/javascript; charset=utf-8")
            if self.path in assets:
                name, media = assets[self.path]
                return self.send(200, (HERE / "dashboard" / name).read_bytes(), media)
            if self.path == "/api/status":
                if origin and (not browser_key or not hmac.compare_digest(
                        self.headers.get("Authorization", "").encode(), ("Bearer " + browser_key).encode())):
                    return self.send(403, {"error": "denied"})
                try:
                    status = ledger.snapshot()
                    status["queue"] = queue.counts() if queue else None
                    return self.send(200, status)
                except (ValueError, KeyError, sqlite3.Error):
                    return self.send(503, {"error": "evidence unavailable"})
            self.send(404, {"error": "not found"})

        def do_POST(self):
            profiles = {"/api/wallet": (wallet_key, render_wallet, "rc2_wallet"),
                        "/api/synthetic/network": (browser_key, render_network_fixture, "network_fixture"),
                        "/api/synthetic": (browser_key, validate_fixture_request, "synthetic_team"),
                        "/api/browser": (browser_key, render_browser, "owned_browser")}
            if self.path not in profiles:
                return self.send(404, {"error": "not found"})
            key, evaluate_event, source = profiles[self.path]
            expected = "Bearer " + key if key else ""
            actual = self.headers.get("Authorization", "")
            if (not self.valid_host() or not key or not hmac.compare_digest(actual.encode(), expected.encode())
                    or (source != "rc2_wallet" and self.headers.get("Origin") !=
                        (origin or f"http://127.0.0.1:{self.server.server_port}"))):
                return self.send(403, {"error": "denied"})
            length = self.headers.get("Content-Length", "")
            if not re.fullmatch(r"[0-9]{1,4}", length) or not 0 < int(length) <= 1024 or (
                    self.headers.get("Transfer-Encoding") or self.headers.get_content_type() != "application/json"):
                return self.send(400, {"error": "invalid request"})
            try:
                event = parse_json(self.rfile.read(int(length)))
                decisions = evaluate_event(event)
                if source == "synthetic_team" and not queue:
                    return self.send(409, {"error": "isolated queue required"})
                if "REJECT" in decisions.values():
                    raise ValueError("invalid typed fields")
                if queue:
                    event_id = self.headers.get("Idempotency-Key") or uuid4().hex
                    if not re.fullmatch(r"[a-f0-9]{32}", event_id):
                        raise ValueError("invalid event ID")
                    return self.send(202, {"event_id": event_id, "state": queue.submit(event_id, source, event)})
                return self.send(201, ledger.append(source, event, decisions))
            except (ValueError, KeyError, TypeError, sqlite3.Error):
                return self.send(400, {"error": "event rejected"})

    return ThreadingHTTPServer((bind, port), Handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, default=HERE / "runtime" / "gateway.sqlite")
    parser.add_argument("--port", type=int, default=8873)
    parser.add_argument("--synthetic-checks", action="store_true")
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--https-origin", help="exact HTTPS URL of the owned test page, without path")
    parser.add_argument("--tls-cert", type=Path)
    parser.add_argument("--tls-key", type=Path)
    parser.add_argument("--isolated-queue", action="store_true")
    args = parser.parse_args()
    origin = args.https_origin
    tls = None
    if origin:
        url = urlsplit(origin)
        if (url.scheme != "https" or not url.hostname or url.path or url.username is not None
                or url.query or url.fragment or not args.tls_cert or not args.tls_key):
            parser.error("an exact HTTPS origin and matching TLS certificate/key are required")
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.minimum_version = ssl.TLSVersion.TLSv1_2
        tls.load_cert_chain(args.tls_cert, args.tls_key)
    elif args.bind != "127.0.0.1" or args.tls_key or args.tls_cert:
        parser.error("non-loopback binding requires HTTPS")
    args.db.parent.mkdir(parents=True, exist_ok=True)
    ledger = Ledger(args.db)
    if args.synthetic_checks:
        print(json.dumps(ledger.append("synthetic_checks", {}, lab_checks())))
        return
    queue = None
    if args.isolated_queue:
        from isolated_teams import AccountWorkers
        workers = AccountWorkers(os.environ["SYNCNODE_TEAM_SOCKET_DIR"])

        def detector(module, event):
            return workers.call("blue", "detect", module, event, {})

        def dispatch(source, event):
            if source == "synthetic_team":
                return run_team_fixture(workers, uuid4().hex)
            evaluate_event = {"rc2_wallet": render_wallet, "owned_browser": render_browser,
                              "network_fixture": render_network_fixture}[source]
            decisions = evaluate_event(event, detector)
            # Check the event fingerprint on Blue before the controller constructs the audit chain.
            fingerprint = digest(event)
            parent = {"type": "synthetic_parent", "run": fingerprint}
            decisions["M10"] = detector("M10", {"type": "evidence_link", "parent": parent,
                                                "parent_run": fingerprint, "run": fingerprint,
                                                "parent_sha256": digest(parent)})
            return decisions
        queue = Queue(ledger, dispatch)
        queue.start()

    try:
        with make_server(args.port, ledger, None if origin else os.getenv("SYNCNODE_GATEWAY_TOKEN"),
                         os.getenv("SYNCNODE_LAB_TOKEN"), queue=queue, bind=args.bind, origin=origin) as server:
            if tls:
                server.socket = tls.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
            print((origin or f"http://127.0.0.1:{server.server_port}") + "/", flush=True)
            server.serve_forever()
    finally:
        if queue:
            queue.close()


if __name__ == "__main__":
    main()

