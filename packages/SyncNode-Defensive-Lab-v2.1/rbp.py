"""Synthetic RBP orchestration, policy revisions and evidence."""
import argparse
from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from threading import RLock
from uuid import uuid4

from experiments import EXPERIMENTS, observation
from lab import digest
from monitors import DETECTORS, evaluate
from privacy import redact

SCOPE = "SYNTHETIC_ONLY"
GENESIS = "0" * 64
DEFAULT = {key: {"enabled": True, "severity": value[2]} for key, value in DETECTORS.items()}
DEFAULT["M01"]["threshold"] = 3
CASE = re.compile(r"[0-9a-f]{32}")


def utc():
    return datetime.now(timezone.utc).isoformat()


class EventBus:
    """Ordered in-process delivery with subscriber isolation and failure reporting."""

    def __init__(self):
        self.subscribers = []

    def subscribe(self, topic, consumer):
        self.subscribers.append((topic, consumer))

    def publish(self, topic, payload):
        errors = []
        for subscribed, consumer in tuple(self.subscribers):
            if subscribed in (topic, "*"):
                try:
                    consumer(topic, deepcopy(payload))
                except Exception as error:
                    errors.append(type(error).__name__)
        return errors


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as tmp:
        name = Path(tmp.name)
        try:
            json.dump(value, tmp, ensure_ascii=False, indent=2)
        except Exception:
            tmp.close()
            name.unlink(missing_ok=True)
            raise
    try:
        name.replace(path)
    finally:
        name.unlink(missing_ok=True)


def verify(report):
    try:
        body = dict(report)
        if (body.pop("sha256") != digest(body) or body["scope"] != SCOPE
                or body["schema"] != "RBP-2.1"):
            return False
        run = body["run_id"]
        events = body["events"]
        policy = body["policy"]["version"]
        if not CASE.fullmatch(run) or not events:
            return False
        previous = GENESIS
        observations = {}
        observed_samples = set()
        classified_samples = set()
        selection = body["selection"]
        cases = EXPERIMENTS if selection == "ALL" else (selection,)
        expected_samples = {(case, sample) for case in cases for sample in ("control", "suspicious")}
        counts = Counter(dict.fromkeys(("TP", "TN", "FP", "FN"), 0))
        approval = events[0]["data"]
        if (approval["selection"] != selection or approval["policy_version"] != policy
                or not CASE.fullmatch(approval["approval_id"]) or body["physical_ios"] != "NOT_TESTED"
                or events[1]["topic"] != "policy" or events[1]["data"] != body["policy"]):
            return False
        for seq, item in enumerate(events, 1):
            row = dict(item)
            claimed = row.pop("sha256")
            if (row["sequence"] != seq or row["run_id"] != run
                    or row["previous_sha256"] != previous or digest(row) != claimed):
                return False
            data = row["data"]
            if row["topic"] == "observed":
                pair = data["case"], data["sample"]
                if pair not in expected_samples or pair in observed_samples:
                    return False
                observed_samples.add(pair)
                observations[seq] = data
            elif row["topic"] == "detected":
                source = observations[data["observation_sequence"]]
                pair = data["case"], data["sample"]
                if pair in classified_samples or data["decision"] not in {"PASS", "ALERT", "BLOCK", "DISABLED"}:
                    return False
                classified_samples.add(pair)
                hit = data["decision"] in ("ALERT", "BLOCK")
                expected = ("TP" if hit else "FN") if pair[1] == "suspicious" else ("FP" if hit else "TN")
                if data["classification"] != expected:
                    return False
                counts[expected] += 1
                if (data["case"] != source["case"] or data["sample"] != source["sample"]
                        or data["policy_version"] != policy
                        or data["module"] != EXPERIMENTS[source["case"]][0]):
                    return False
            previous = claimed
        if body["status"] != "ERROR":
            expected_status = "FAIL" if counts["FP"] or counts["FN"] else "PASS"
            if (classified_samples != expected_samples or dict(counts) != body["counts"]
                    or events[-2]["topic"] != "regression" or events[-2]["data"] != body["counts"]
                    or body["status"] != expected_status):
                return False
        return (body["head_sha256"] == previous
                and events[-1]["data"]["approval_id"] == approval["approval_id"]
                and events[0]["topic"] == "approved"
                and events[-1]["topic"] == "supervised"
                and events[-1]["data"]["status"] == body["status"])
    except (TypeError, ValueError, AttributeError, KeyError, IndexError):
        return False


class Lab:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.lock = RLock()
        self.bus = EventBus()
        self.policy = {"version": 1, "rules": deepcopy(DEFAULT), "updated_at": utc()}
        self.approval = None
        self.current = None
        self.events = []
        self.last = None
        self.bus.subscribe("*", self._record)
        self.bus.subscribe("observed", self._detect)

    def update_policy(self, module, setting):
        with self.lock:
            if self.current:
                raise RuntimeError("experiment active")
            if module not in DETECTORS:
                raise ValueError("unknown module")
            rules = deepcopy(self.policy["rules"])
            if setting in ("enabled", "disabled"):
                rules[module]["enabled"] = setting == "enabled"
            elif setting in ("ALERT", "BLOCK"):
                rules[module]["severity"] = setting
            elif module == "M01" and setting in ("3", "5"):
                rules[module]["threshold"] = int(setting)
            elif setting == "default":
                rules[module] = deepcopy(DEFAULT[module])
            else:
                raise ValueError("unknown policy setting")
            self.policy = {"version": self.policy["version"] + 1, "rules": rules,
                           "updated_at": utc()}
            self.approval = None
            return deepcopy(self.policy)

    def approve(self, selection):
        with self.lock:
            if self.current:
                raise RuntimeError("experiment active")
            if selection not in EXPERIMENTS and selection != "ALL":
                raise ValueError("unknown experiment")
            self.approval = {"approval_id": uuid4().hex, "selection": selection,
                             "time": utc(), "policy_version": self.policy["version"]}
            return deepcopy(self.approval)

    def start(self, selection):
        with self.lock:
            if (self.current or not self.approval or self.approval["selection"] != selection
                    or self.approval["policy_version"] != self.policy["version"]):
                raise RuntimeError("matching unused approval required")
            run = uuid4().hex
            approval, self.approval = self.approval, None
            policy = deepcopy(self.policy)
            self.current = {"run_id": run, "selection": selection}
            self.events = []
            return run, approval, policy

    def _record(self, topic, data):
        with self.lock:
            row = {"run_id": self.current["run_id"], "sequence": len(self.events) + 1,
                   "topic": topic, "time": utc(), "data": redact(data),
                   "previous_sha256": self.events[-1]["sha256"] if self.events else GENESIS}
            row["sha256"] = digest(row)
            self.events.append(row)
            return row["sequence"]

    def _publish(self, topic, data):
        errors = self.bus.publish(topic, data)
        if errors:
            self._record("delivery_error", {"topic": topic, "errors": errors})
            raise RuntimeError("subscriber failed")

    def _detect(self, topic, data):
        case, sample = data["case"], data["sample"]
        module = EXPERIMENTS[case][0]
        with self.lock:
            sequence = self.events[-1]["sequence"]
            policy = self.policy
        decision = evaluate(module, data["event"], policy["rules"])
        hit = decision in ("ALERT", "BLOCK")
        if sample == "suspicious":
            classification = "TP" if hit else "FN"
        else:
            classification = "FP" if hit else "TN"
        self._publish("detected", {"case": case, "sample": sample, "module": module,
                                   "observation_sequence": sequence, "decision": decision,
                                   "policy_version": policy["version"],
                                   "classification": classification})

    def execute(self, job):
        run, approval, policy = job
        selection = approval["selection"]
        cases = EXPERIMENTS if selection == "ALL" else (selection,)
        counts = Counter(dict.fromkeys(("TP", "TN", "FP", "FN"), 0))
        status = "PASS"
        try:
            self._publish("approved", approval)
            self._publish("policy", policy)
            for case in cases:
                for sample in ("control", "suspicious"):
                    expected_hit = sample == "suspicious"
                    event = observation(case, expected_hit, run)
                    self._publish("observed", {"case": case, "sample": sample, "event": event})
                    with self.lock:
                        classification = self.events[-1]["data"]["classification"]
                    counts[classification] += 1
            if counts["FP"] or counts["FN"]:
                status = "FAIL"
            self._publish("regression", dict(counts))
        except Exception as error:
            status = "ERROR"
            self._record("execution_error", {"error": type(error).__name__})
        try:
            with self.lock:
                self._record("supervised", {"status": status, "approval_id": approval["approval_id"]})
                report = {"schema": "RBP-2.1", "scope": SCOPE, "run_id": run, "status": status,
                          "selection": selection, "policy": policy, "counts": dict(counts),
                          "events": deepcopy(self.events), "head_sha256": self.events[-1]["sha256"],
                          "physical_ios": "NOT_TESTED"}
                report["sha256"] = digest(report)
            if not verify(report):
                raise RuntimeError("invalid evidence chain")
            atomic_json(self.directory / (run + ".json"), report)
            with self.lock:
                self.last = {"run_id": run, "status": status, "counts": dict(counts)}
            return report
        except Exception:
            with self.lock:
                self.last = {"run_id": run, "status": "ERROR", "reason": "evidence commit failed"}
            raise
        finally:
            with self.lock:
                self.current = None

    def snapshot(self):
        with self.lock:
            return deepcopy({"scope": SCOPE, "active": self.current, "last": self.last,
                             "approval": self.approval, "policy": self.policy, "events": self.events})

    def evidence(self, run):
        if not CASE.fullmatch(run):
            raise ValueError("invalid run ID")
        report = json.loads((self.directory / (run + ".json")).read_text(encoding="utf-8"))
        if not verify(report) or report["run_id"] != run:
            raise ValueError("evidence integrity check failed")
        return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    command = parser.add_mutually_exclusive_group(required=True)
    command.add_argument("--approve-and-run", choices=("ALL", *EXPERIMENTS))
    command.add_argument("--verify", type=Path)
    parser.add_argument("--evidence-dir", type=Path, default=Path("evidence/v21"))
    args = parser.parse_args()
    if args.verify:
        try:
            valid = verify(json.loads(args.verify.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            valid = False
        print(json.dumps({"verified": valid}))
        return int(not valid)
    lab = Lab(args.evidence_dir)
    lab.approve(args.approve_and_run)
    result = lab.execute(lab.start(args.approve_and_run))
    print(json.dumps({"run_id": result["run_id"], "status": result["status"],
                      "sha256": result["sha256"], "counts": result["counts"]}))
    return int(result["status"] != "PASS")


if __name__ == "__main__":
    raise SystemExit(main())

