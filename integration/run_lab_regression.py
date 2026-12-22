"""Run the four-team synthetic workflow and record its independently checked summary."""
import argparse
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from gateway import LAB, Ledger, parse_json
from verify_evidence import CASE, read_verified


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True)
    args = parser.parse_args()
    with TemporaryDirectory(prefix="syncnode-unified-") as folder:
        result = subprocess.run(
            [sys.executable, "-B", str(LAB / "rbp.py"), "--evidence-dir", folder, "--approve-and-run", "ALL"],
            cwd=LAB, capture_output=True, timeout=120, check=True)
        summary = parse_json(result.stdout)
        run = summary["run_id"]
        if not CASE.fullmatch(run):
            raise ValueError("invalid defensive run identifier")
        report = read_verified(Path(folder) / (run + ".json"))
        if report["status"] != "PASS" or summary["sha256"] != report["sha256"]:
            raise ValueError("synthetic report integrity failed")
        args.db.parent.mkdir(parents=True, exist_ok=True)
        decisions = {}
        for event in report["events"]:
            if event["topic"] == "detected" and event["data"]["sample"] == "suspicious":
                data = event["data"]
                decisions[data["module"]] = data["decision"]
        Ledger(args.db).append("four_team_synthetic",
                               {"report_sha256": report["sha256"], "counts": report["counts"]}, decisions)
        print("Verified four-team synthetic regression:", report["counts"])


if __name__ == "__main__":
    main()

