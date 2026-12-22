"""Run and record disposable Linux container account-isolation acceptance."""
import json
from pathlib import Path
import subprocess
from uuid import uuid4

from isolated_teams import IDENTITIES
from verify_evidence import CASE, read_verified

ROOT = Path(__file__).resolve().parent


def main():
    run = uuid4().hex
    directory = ROOT / "evidence" / "account-isolation" / run
    directory.mkdir(parents=True)
    compose = ["docker", "compose", "-p", "syncnode-accounts-" + run,
               "-f", str(ROOT / "compose.isolated.yaml")]
    report = {"run_id": run, "status": "FAIL", "checks": {}, "stages": []}

    def stage(name, command, timeout=60):
        result = subprocess.run(command, cwd=ROOT, capture_output=True, timeout=timeout)
        (directory / (name + ".stdout.txt")).write_bytes(result.stdout)
        (directory / (name + ".stderr.txt")).write_bytes(result.stderr)
        report["stages"].append({"name": name, "exit_code": result.returncode})
        if result.returncode:
            raise RuntimeError(f"{name} exited {result.returncode}")
        return result.stdout

    try:
        stage("build", compose + ["build", "ipc-init"], timeout=180)
        stage("start", compose + ["up", "-d", "--no-build"], timeout=90)
        controller = stage("controller_id", compose + ["ps", "-aq", "controller"]).decode().strip()
        if not controller or json.loads(stage("controller_exit", ["docker", "wait", controller])) != 0:
            raise RuntimeError("isolated controller failed")
        result = json.loads(stage("regression", ["docker", "logs", controller]))
        if result["status"] != "PASS" or result["counts"] != {"TP": 10, "TN": 10, "FP": 0, "FN": 0}:
            raise RuntimeError("isolated regression did not pass")
        if not CASE.fullmatch(result["run_id"]):
            raise ValueError("invalid isolated regression ID")
        evidence = directory / "regression.json"
        stage("copy_evidence", ["docker", "cp", f'{controller}:/state/{result["run_id"]}.json', str(evidence)])
        verified = read_verified(evidence)
        if any(verified[key] != result[key] for key in ("run_id", "status", "sha256", "counts")):
            raise ValueError("isolated evidence does not match the runtime summary")
        report["regression"] = result
        for role in IDENTITIES:
            probe = json.loads(stage(role, compose + ["exec", "-T", role, "python", "isolation_probe.py", role]))
            report["checks"][role] = probe["checks"]
        stage("restart_red", compose + ["restart", "red"])
        for retry in range(3):
            try:
                probe = json.loads(stage(f"controller_probe_{retry}", compose + [
                    "run", "--rm", "--no-deps", "-T", "controller", "python", "isolation_probe.py", "controller"]))
                break
            except RuntimeError:
                if retry == 2:
                    raise
        report["checks"]["controller"] = probe["checks"]
        report["status"] = "PASS"
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        report["reason"] = str(error)
    finally:
        try:
            stage("cleanup", compose + ["down", "--volumes"])
        except (OSError, RuntimeError, subprocess.SubprocessError) as error:
            report["status"] = "FAIL"
            report["cleanup_error"] = str(error)
        output = json.dumps(report, indent=2)
        (directory / "verdict.json").write_text(output, encoding="utf-8")
        print(output)
    return int(report["status"] != "PASS")


if __name__ == "__main__":
    raise SystemExit(main())

