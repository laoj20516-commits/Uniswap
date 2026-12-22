"""Fixed-action adapters for the local RBP dashboard."""
import logging
from pathlib import Path
from threading import Thread

from rbp import Lab

DIRECTORY = Path(__file__).resolve().parent / "evidence" / "v22"
LAB = Lab(DIRECTORY)


def open_runtime():
    global LAB
    runtime = Lab(DIRECTORY, persistent=True, isolated=True)
    try:
        runtime.recover()
    except BaseException:
        runtime.close()
        raise
    LAB = runtime
    return runtime


def execute(job):
    try:
        LAB.execute(job)
    except Exception:
        logging.exception("Unable to commit RBP evidence")


def get(handler):
    if handler.path.endswith("/status"):
        return handler.send_data(LAB.snapshot())
    run = handler.path.split("/", 4)[4]
    try:
        if handler.path.startswith("/api/v22/journal/"):
            attempts = LAB.journal_attempts(run)
            if not attempts:
                return handler.send_data({"error": "运行日志未找到"}, 404)
            return handler.send_data({"run_id": run, "attempts": attempts})
        return handler.send_data(LAB.evidence(run))
    except FileNotFoundError:
        return handler.send_data({"error": "证据未找到"}, 404)
    except (ValueError, OSError):
        return handler.send_data({"error": "证据完整性验证失败"}, 409)


def post(handler):
    parts = handler.path.split("/")[3:]
    try:
        match parts:
            case ["approve", selection]:
                return handler.send_data(LAB.approve(selection))
            case ["run", selection]:
                job = LAB.start(selection)
                Thread(target=execute, args=(job,), daemon=False).start()
                return handler.send_data({"run_id": job[0]}, 202)
            case ["policy", "rollback", version] if version.isascii() and version.isdecimal() and len(version) <= 12:
                return handler.send_data(LAB.rollback_policy(int(version)))
            case ["policy", module, setting]:
                return handler.send_data(LAB.update_policy(module, setting))
            case ["shutdown"]:
                if LAB.snapshot()["active"]:
                    return handler.send_data({"error": "实验正在运行"}, 409)
                handler.send_data({"status": "STOPPING"})
                Thread(target=handler.server.shutdown, daemon=True).start()
            case _:
                return handler.send_data({"error": "操作不存在"}, 404)
    except (ValueError, RuntimeError) as error:
        return handler.send_data({"error": str(error)}, 409)

