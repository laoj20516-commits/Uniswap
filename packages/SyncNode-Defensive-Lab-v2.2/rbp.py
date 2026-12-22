"""Synthetic RBP orchestration, policy revisions and evidence."""
import argparse
from copy import deepcopy
from datetime import datetime, timezone
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
import os
from threading import RLock
from uuid import uuid4

from experiments import EXPERIMENTS, observation
from isolated_teams import AccountWorkers
from lab import digest
from monitors import DETECTORS, evaluate, inspect
from privacy import redact
from runtime_store import RuntimeStore
from team_workers import TeamWorkers, WorkerUnavailable
from verify_evidence import CASE, GENESIS, SCOPE, classify, read_verified, score, verify, verify_file

DEFAULT = {key: {"enabled": True, "severity": value[2]} for key, value in DETECTORS.items()}
DEFAULT["M01"]["threshold"] = 3


def utc():
    return datetime.now(timezone.utc).isoformat()


class EventBus:
    """Serialize publishers. Nested publications run immediately on the same thread."""

    def __init__(self):
        self._subscribers = []
        self._lock = RLock()

    def subscribe(self, topic, consumer):
        with self._lock:
            self._subscribers.append((topic, consumer))

    def publish(self, topic, payload):
        errors = []
        with self._lock:
            for subscribed, consumer in tuple(self._subscribers):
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
            json.dump(value, tmp, ensure_ascii=False, indent=2, allow_nan=False)
            tmp.flush()
            os.fsync(tmp.fileno())
        except Exception:
            tmp.close()
            name.unlink(missing_ok=True)
            raise
    try:
        name.replace(path)
    finally:
        name.unlink(missing_ok=True)


class Lab:
    def __init__(self, directory, persistent=False, isolated=False):
        self.directory = Path(directory)
        self.lock = RLock()
        self.bus = EventBus()
        self.policy = {"version": 1, "rules": deepcopy(DEFAULT), "updated_at": utc()}
        self.policy_history = {1: deepcopy(self.policy)}
        self.approval = None
        self.current = None
        self.events = []
        self.last = None
        self.pending_job = None
        self.executing = False
        self.attempt = None
        self.store = RuntimeStore(self.directory) if persistent else None
        if self.store:
            try:
                self.policy_history, pending, self.last = self.store.load(self.policy)
                self.policy = deepcopy(self.policy_history[max(self.policy_history)])
                if pending:
                    self.pending_job = tuple(pending)
                    self.current = {"run_id": pending[0], "selection": pending[1]["selection"]}
                elif self.last:
                    self.events = self.evidence(self.last["run_id"])["events"]
            except BaseException:
                self.store.close()
                raise
        socket_dir = os.environ.get("SYNCNODE_TEAM_SOCKET_DIR") if isolated else None
        try:
            self.workers = AccountWorkers(socket_dir) if socket_dir else TeamWorkers() if isolated else None
        except BaseException:
            if self.store:
                self.store.close()
            raise
        self.bus.subscribe("*", self._record)
        self.bus.subscribe("observed", self._detect)

    def close(self):
        with self.lock:
            if self.executing:
                raise RuntimeError("experiment active")
            try:
                if self.workers:
                    self.workers.close()
            finally:
                if self.store:
                    self.store.close()

    def recover(self):
        """Finish a queued local experiment or reuse already-committed evidence."""
        with self.lock:
            job = deepcopy(self.pending_job)
        if job is not None:
            return self.execute(job)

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
            return self._commit_policy(rules)

    def _commit_policy(self, rules, rolled_back_from=None):
        policy = {"version": self.policy["version"] + 1, "rules": deepcopy(rules),
                       "updated_at": utc()}
        if rolled_back_from is not None:
            policy["rolled_back_from"] = rolled_back_from
        if self.store:
            self.store.save_policy(policy)
        self.policy = policy
        self.policy_history[self.policy["version"]] = deepcopy(self.policy)
        self.approval = None
        return deepcopy(self.policy)

    def rollback_policy(self, version):
        with self.lock:
            if self.current:
                raise RuntimeError("experiment active")
            if type(version) is not int or version not in self.policy_history or version >= self.policy["version"]:
                raise ValueError("unknown prior policy version")
            return self._commit_policy(self.policy_history[version]["rules"], rolled_back_from=version)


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
            if self.workers and not self.workers.call("white", "authorize", selection, self.approval,
                                                      self.policy["version"]):
                raise RuntimeError("white team declined approval")
            run = uuid4().hex
            job = (run, deepcopy(self.approval), deepcopy(self.policy))
            if self.store:
                self.store.reserve(job)
            self.approval = None
            self.pending_job = job
            self.current = {"run_id": run, "selection": selection}
            self.events = []
            return deepcopy(job)

    @staticmethod
    def _event_row(events, run, topic, data):
        row = {"run_id": run, "sequence": len(events) + 1, "topic": topic, "time": utc(),
               "data": redact(data), "previous_sha256": events[-1]["sha256"] if events else GENESIS}
        row["sha256"] = digest(row)
        return row

    def _record(self, topic, data):
        with self.lock:
            run = self.current["run_id"]
            row = self._event_row(self.events, run, topic, data)
            if self.store:
                self.store.append_event(run, self.attempt, row)
            self.events.append(row)
            return row["sequence"]

    def _publish(self, topic, data):
        errors = self.bus.publish(topic, data)
        if errors:
            self._record("delivery_error", {"topic": topic, "errors": errors})
            if "WorkerUnavailable" in errors:
                raise WorkerUnavailable("team worker failed during delivery")
            raise RuntimeError("subscriber failed")

    def _detect(self, topic, data):
        case, sample = data["case"], data["sample"]
        module = EXPERIMENTS[case][0]
        with self.lock:
            sequence = self.events[-1]["sequence"]
            policy = self.policy
        rejection = data["rejection"]
        if rejection:
            decision = "REJECT"
        elif self.workers:
            decision = self.workers.call("blue", "detect", module, data["event"], policy["rules"][module])
        else:
            decision = evaluate(module, data["event"], policy["rules"])
        classification = (self.workers.call("purple", "classify", sample, decision)
                          if self.workers else classify(sample, decision))
        self._publish("detected", {"case": case, "sample": sample, "module": module,
                                   "observation_sequence": sequence, "decision": decision,
                                   "policy_version": policy["version"], "rejection": rejection,
                                   "classification": classification})

    def execute(self, job):
        with self.lock:
            if self.executing or job is None or job != self.pending_job:
                raise RuntimeError("matching queued experiment required")
            self.executing = True
            self.events = []
        try:
            report = self._execute_job(job)
            summary = {key: report[key] for key in ("run_id", "status", "counts", "rejected")}
            with self.lock:
                if self.store:
                    self.store.finish(job, summary)
                self.last = summary
                self.events = deepcopy(report["events"])
                self.pending_job = None
            return report
        except Exception:
            with self.lock:
                self.last = {"run_id": job[0], "status": "ERROR", "reason": "evidence commit failed"}
                if self.store is None:
                    self.pending_job = None
            raise
        finally:
            with self.lock:
                self.executing = False
                self.attempt = None
                if self.pending_job is None:
                    self.current = None

    def _execute_job(self, job):
        run, approval, policy = job
        if not self.store:
            return self._run(job, 0)

        with self.lock:
            last_attempt = self.store.latest_attempt(run)
            journal = self.store.events(run, last_attempt) if last_attempt is not None else []
        self._check_journal(run, journal)

        try:
            report = self.evidence(run)
        except FileNotFoundError:
            report = None
        if report is not None:
            if (report["events"][0]["data"] != approval or report["policy"] != policy
                    or (last_attempt is not None and report["events"] != journal)):
                raise ValueError("saved evidence does not match queued experiment or event journal")
            return report

        if journal and journal[-1]["topic"] == "supervised":
            return self._save_report(job, journal)
        prefix = self._checkpoint(job, journal)
        with self.lock:
            self.attempt = self.store.begin_attempt(run, prefix)
            self.events = prefix
        return self._run(job, (len(prefix) - 2) // 2 if prefix else 0)

    @staticmethod
    def _check_journal(run, journal):
        previous = GENESIS
        for sequence, row in enumerate(journal, 1):
            body = dict(row)
            claimed = body.pop("sha256")
            if (body["sequence"] != sequence or body["run_id"] != run
                    or body["previous_sha256"] != previous or digest(body) != claimed):
                raise ValueError("invalid event journal chain")
            previous = claimed

    @staticmethod
    def _samples(selection):
        cases = EXPERIMENTS if selection == "ALL" else (selection,)
        return [(case, sample) for case in cases for sample in ("control", "suspicious")]

    def _checkpoint(self, job, journal):
        run, approval, policy = job
        if len(journal) < 2 or [row["topic"] for row in journal[:2]] != ["approved", "policy"]:
            return []
        if journal[0]["data"] != approval or journal[1]["data"] != policy:
            raise ValueError("event journal does not match queued approval or policy")
        if any(row["topic"] in ("execution_error", "delivery_error") for row in journal):
            return []
        prefix = journal[:2]
        for offset, (case, sample) in enumerate(self._samples(approval["selection"])):
            pair = journal[2 + 2 * offset:4 + 2 * offset]
            if [row["topic"] for row in pair] != ["observed", "detected"]:
                break
            if any((row["data"]["case"], row["data"]["sample"]) != (case, sample) for row in pair):
                raise ValueError("invalid checkpoint sample order")
            prefix.extend(pair)
        # Reuse the report verifier for the semantics of the committed prefix.
        probe = list(prefix)
        probe.append(self._event_row(probe, run, "execution_error", {"error": "RecoveryCheckpoint"}))
        probe.append(self._event_row(probe, run, "supervised",
                                     {"approval_id": approval["approval_id"], "status": "ERROR"}))
        if not verify(self._report(job, probe)):
            raise ValueError("invalid checkpoint evidence")
        return prefix

    def _run(self, job, skip):
        run, approval, policy = job
        samples = self._samples(approval["selection"])
        status = "PASS"
        try:
            if not self.events:
                try:
                    self._publish("approved", approval)
                finally:
                    self._publish("policy", policy)
            for case, sample in samples[skip:]:
                event = (self.workers.call("red", "generate", case, sample, run) if self.workers
                         else observation(case, sample == "suspicious", run))
                rejection = inspect(EXPERIMENTS[case][0], event)
                self._publish("observed", {"case": case, "sample": sample,
                                           "event": None if rejection else event,
                                           "rejection": rejection})
            with self.lock:
                if self.workers:
                    outcomes = [row["data"]["classification"] for row in self.events
                                if row["topic"] == "detected"]
                    result = self.workers.call("purple", "summarize", outcomes)
                    counts, rejected = result["counts"], result["rejected"]
                else:
                    counts, rejected = score(self.events)
            if rejected or counts["FP"] or counts["FN"]:
                status = "FAIL"
            self._publish("regression", {"counts": counts, "rejected": rejected})
        except WorkerUnavailable:
            raise
        except Exception as error:
            status = "ERROR"
            self._record("execution_error", {"error": type(error).__name__})
        with self.lock:
            if self.workers:
                counts, rejected = score(self.events)
                status = self.workers.call("white", "supervise", status, counts, rejected)
            self._record("supervised", {"status": status, "approval_id": approval["approval_id"]})
            events = deepcopy(self.events)
        return self._save_report(job, events)

    @staticmethod
    def _report(job, events):
        run, approval, policy = job
        counts, rejected = score(events)
        report = {"schema": "RBP-2.2", "scope": SCOPE, "run_id": run,
                  "status": events[-1]["data"]["status"], "selection": approval["selection"],
                  "policy": policy, "counts": counts, "rejected": rejected, "events": events,
                  "head_sha256": events[-1]["sha256"], "physical_ios": "NOT_TESTED"}
        report["sha256"] = digest(report)
        return report

    def _save_report(self, job, events):
        report = self._report(job, events)
        if events[0]["data"] != job[1] or not verify(report):
            raise ValueError("invalid evidence chain")
        atomic_json(self.directory / (job[0] + ".json"), report)
        return report

    def journal_attempts(self, run):
        if not CASE.fullmatch(run):
            raise ValueError("invalid run ID")
        with self.lock:
            return self.store.attempts(run) if self.store else []


    def snapshot(self):
        with self.lock:
            return deepcopy({"scope": SCOPE, "active": self.current, "last": self.last,
                             "approval": self.approval, "policy": self.policy,
                             "policy_versions": list(self.policy_history), "events": self.events,
                             "team_pids": self.workers.pids() if self.workers else {}})

    def evidence(self, run):
        if not CASE.fullmatch(run):
            raise ValueError("invalid run ID")
        report = read_verified(self.directory / (run + ".json"))
        if report["run_id"] != run:
            raise ValueError("evidence integrity check failed")
        return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    command = parser.add_mutually_exclusive_group(required=True)
    command.add_argument("--approve-and-run", choices=("ALL", *EXPERIMENTS))
    command.add_argument("--verify", type=Path)
    parser.add_argument("--evidence-dir", type=Path, default=Path("evidence/v22"))
    args = parser.parse_args()
    if args.verify:
        valid = verify_file(args.verify)
        print(json.dumps({"verified": valid}))
        return int(not valid)
    lab = Lab(args.evidence_dir, persistent=True, isolated=True)
    try:
        lab.recover()
        lab.approve(args.approve_and_run)
        result = lab.execute(lab.start(args.approve_and_run))
    finally:
        lab.close()
    print(json.dumps({"run_id": result["run_id"], "status": result["status"],
                      "sha256": result["sha256"], "counts": result["counts"], "rejected": result["rejected"]}))
    return int(result["status"] != "PASS")


if __name__ == "__main__":
    raise SystemExit(main())

