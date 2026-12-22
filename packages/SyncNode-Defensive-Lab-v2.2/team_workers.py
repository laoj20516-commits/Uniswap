"""Fixed-operation subprocesses for the synthetic laboratory."""
import json
import multiprocessing
from threading import RLock

from experiments import EXPERIMENTS, observation
from monitors import DETECTORS, evaluate
from verify_evidence import CASE, classify, score

LIMIT = 512 * 1024
TIMEOUT = 10


class WorkerUnavailable(RuntimeError):
    pass


def generate(case, sample, run):
    if case not in EXPERIMENTS or sample not in ("control", "suspicious") or not CASE.fullmatch(run):
        raise ValueError("invalid synthetic request")
    return observation(case, sample == "suspicious", run)


def detect(module, event, rule):
    if module not in DETECTORS:
        raise ValueError("invalid detection module")
    return evaluate(module, event, {module: rule})


def summarize(results):
    rows = [{"topic": "detected", "data": {"classification": result}} for result in results]
    counts, rejected = score(rows)
    return {"counts": counts, "rejected": rejected}


def authorize(selection, approval, version):
    return (selection == "ALL" or selection in EXPERIMENTS) and (
        approval["selection"] == selection and approval["policy_version"] == version
        and CASE.fullmatch(approval["approval_id"]) is not None)


def supervise(status, counts, rejected):
    if status == "ERROR":
        return "ERROR"
    expected = "FAIL" if counts["FP"] or counts["FN"] or rejected else "PASS"
    if status != expected:
        raise ValueError("invalid regression status")
    return expected


OPERATIONS = {
    "white": {"authorize": authorize, "supervise": supervise},
    "red": {"generate": generate},
    "blue": {"detect": detect},
    "purple": {"classify": classify, "summarize": summarize},
}


def send(connection, message):
    data = json.dumps(message, allow_nan=False, separators=(",", ":")).encode("utf-8")
    if len(data) > LIMIT:
        raise ValueError("IPC message exceeds size limit")
    connection.send_bytes(data)


def receive(connection):
    return json.loads(connection.recv_bytes(LIMIT))


def serve(role, connection):
    operations = OPERATIONS[role]
    try:
        while True:
            request = receive(connection)
            try:
                result = operations[request["operation"]](*request["arguments"])
                send(connection, {"result": result})
            except (AttributeError, KeyError, ValueError, TypeError) as error:
                send(connection, {"error": type(error).__name__})
    except (EOFError, OSError, ValueError):
        pass
    finally:
        connection.close()


class TeamWorkers:
    def __init__(self):
        self.context = multiprocessing.get_context("spawn")
        self._workers = {}
        self._lock = RLock()

    def _start(self, role):
        parent, child = self.context.Pipe(duplex=True)
        process = self.context.Process(target=serve, args=(role, child),
                                       name="syncnode-" + role, daemon=True)
        try:
            process.start()
        except BaseException:
            parent.close()
            raise
        finally:
            child.close()
        self._workers[role] = (process, parent)
        return process, parent

    def _stop(self, role):
        process, channel = self._workers.pop(role)
        channel.close()
        process.join(0.25)
        if process.is_alive():
            process.terminate()
            process.join(1)
        if process.is_alive():
            process.kill()
            process.join()
        process.close()

    def call(self, role, operation, *arguments):
        if role not in OPERATIONS:
            raise ValueError("unknown team")
        with self._lock:
            for _ in range(2):
                try:
                    process, channel = self._workers.get(role) or self._start(role)
                    send(channel, {"operation": operation, "arguments": arguments})
                    if not channel.poll(TIMEOUT):
                        raise TimeoutError(f"{role} worker timed out")
                    response = receive(channel)
                except (EOFError, OSError, TimeoutError):
                    if role in self._workers:
                        self._stop(role)
                else:
                    if "error" in response:
                        raise ValueError(f"{role} rejected {operation}: {response['error']}")
                    return response["result"]
            raise WorkerUnavailable(f"{role} worker unavailable")

    def pids(self):
        with self._lock:
            return {role: process.pid for role, (process, _) in self._workers.items() if process.is_alive()}

    def close(self):
        with self._lock:
            for role in tuple(self._workers):
                self._stop(role)

