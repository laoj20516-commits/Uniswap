"""Fixed-action adapters for the local RBP dashboard."""
import logging
from pathlib import Path
from threading import Thread

from rbp import Lab

LAB = Lab(Path(__file__).resolve().parent / "evidence" / "v21")


def execute(job):
    try:
        LAB.execute(job)
    except Exception:
        logging.exception("Unable to commit RBP evidence")


def get(handler):
    if handler.path == "/api/v21/status":
        return handler.send_data(LAB.snapshot())
    run = handler.path.removeprefix("/api/v21/evidence/")
    try:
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

