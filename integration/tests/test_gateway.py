from contextlib import closing
import hashlib
import http.client
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gateway import Ledger, lab_checks, make_server
from import_ios import TEST, import_receipt, os_decision


class GatewayTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.ledger = Ledger(self.directory / "ledger.db")
        self.server = make_server(0, self.ledger, "a" * 32, "b" * 32)
        worker = Thread(target=self.server.serve_forever)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, route, payload=None, token=None):
        client = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        try:
            headers = {"Content-Type": "application/json",
                       "Origin": f"http://127.0.0.1:{self.server.server_port}"}
            if token:
                headers["Authorization"] = "Bearer " + token
            client.request("GET" if payload is None else "POST", route,
                           json.dumps(payload) if payload is not None else None, headers)
            response = client.getresponse()
            return response.status, json.loads(response.read())
        finally:
            client.close()

    def test_api_enforces_scope_and_rejects_extra_wallet_fields(self):
        event = {"network": "tron:0x2b6653dc", "stage": "connected"}
        self.assertEqual(self.call("/api/wallet", event)[0], 403)
        self.assertEqual(self.call("/api/wallet", event, "b" * 32)[0], 403)
        self.assertEqual(self.call("/api/wallet", {**event, "uri": "not-accepted"}, "a" * 32)[0], 400)
        self.assertEqual(self.call("/api/wallet", {**event, "network": "eth:1"}, "a" * 32)[0], 400)
        code, row = self.call("/api/wallet", event, "a" * 32)
        self.assertEqual(code, 201)
        self.assertEqual(row["observation"], event)
        self.assertEqual(row["decisions"], {"M05": "PASS", "M10": "PASS"})

    def test_network_fixtures_and_partition_integrity(self):
        mainnet, nile = "tron:0x2b6653dc", "tron:0xcd8690dc"
        safe = {"network": nile, "destination": nile, "mock_key_access": True, "canary_visible": False}
        cross = {**safe, "destination": mainnet, "canary_visible": True}
        route = "/api/synthetic/network"
        self.assertEqual(self.call(route, cross, "a" * 32)[0], 403)
        self.assertEqual(self.call(route, {**cross, "canary_visible": 1}, "b" * 32)[0], 400)
        self.assertEqual(self.call(route, safe, "b" * 32)[1]["decisions"],
                         {"M06": "PASS", "M07": "PASS", "M08": "PASS", "M10": "PASS"})
        self.assertEqual(self.call(route, cross, "b" * 32)[1]["decisions"],
                         {"M06": "BLOCK", "M07": "BLOCK", "M08": "ALERT", "M10": "PASS"})
        before = self.ledger.snapshot()["network_heads"]
        self.assertEqual(before[nile]["count"], 2)
        self.assertEqual(before[mainnet]["count"], 0)
        self.call("/api/wallet", {"network": mainnet, "stage": "connected"}, "a" * 32)
        after = self.ledger.snapshot()["network_heads"]
        self.assertEqual(after[nile], before[nile])
        self.assertEqual(after[mainnet]["count"], 1)
        with closing(sqlite3.connect(self.ledger.path)) as db, db:
            db.execute("UPDATE network_evidence SET previous_sha256 = ? WHERE network = ?", ("f" * 64, mainnet))
        self.assertEqual(self.call("/api/status")[0], 503)

    def test_browser_and_mock_detectors_and_audit_chain(self):
        obs = {"elapsed_seconds": 4, "interacted": False,
               "storage_marker_exposed": True, "integrity_matches": False}
        code, row = self.call("/api/browser", obs, "b" * 32)
        self.assertEqual(code, 201)
        self.assertEqual(row["decisions"], {"M01":"ALERT", "M02":"ALERT", "M03":"BLOCK", "M10":"PASS"})
        self.ledger.append("synthetic_checks", {}, lab_checks())
        self.assertEqual(set(lab_checks()), {"M04", "M06", "M07", "M08"})
        self.assertEqual(self.call("/api/status")[1]["ios_real_device"], "NOT_TESTED")
        with closing(sqlite3.connect(self.ledger.path)) as db, db:
            db.execute("UPDATE events SET body = '{}' WHERE seq = 1")
        self.assertEqual(self.call("/api/status")[0], 503)

    def test_existing_rc2_emitter_reaches_actual_gateway(self):
        rc2 = Path(__file__).resolve().parents[2] / "packages" / "syncnode-v2.4" / "server"
        module = rc2 / "rc2-security-telemetry.mjs"
        script = """
const {createRc2Telemetry}=await import(process.argv[1]);
const emit=createRc2Telemetry({SYNCNODE_GATEWAY_URL:process.argv[2],SYNCNODE_GATEWAY_TOKEN:'a'.repeat(32)});
emit('tron:0xcd8690dc','connected');
emit('eth:1','connected');
await new Promise(resolve=>setTimeout(resolve,500));
"""
        subprocess.run(["node", "--input-type=module", "-e", script, module.as_uri(),
                        f"http://127.0.0.1:{self.server.server_port}/api/wallet"],
                       check=True, timeout=10)
        rows = self.ledger.snapshot()["events"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["observation"], {"network":"tron:0xcd8690dc", "stage":"connected"})


    def test_ios_receipt_is_review_required_and_bare_booleans_are_rejected(self):
        self.assertEqual(os_decision(True, True, True), "ALERT")
        self.assertEqual(os_decision(True, True, 0), "REJECT")
        signed = self.directory / "signed.json"
        test = self.directory / "tests.json"
        signed.write_text(json.dumps({"signed_entitlements":"PASS",
                                      "targets":["LabWriter","LabReader","LabOutside"]}))
        test.write_text(json.dumps({"testNodes":[{"nodeType":"Test Case",
                                                 "nodeIdentifier":TEST+"()", "result":"Passed"}]}))
        anchor = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
        with self.assertRaises(ValueError):
            import_receipt(self.ledger, signed, "0"*64, test, anchor(test))
        row = import_receipt(self.ledger, signed, anchor(signed), test, anchor(test))
        self.assertEqual(row["decisions"]["M09"], "PASS")
        self.assertEqual(self.call("/api/status")[1]["ios_real_device"], "REVIEW_REQUIRED")

