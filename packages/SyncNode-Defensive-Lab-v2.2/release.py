"""Run local acceptance, package audited source and emit SHA-256 checksums."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

from integrity import verify_assets
from rbp import Lab, verify
from run_docker_acceptance import execution_pass
from verify_evidence import read_verified

ROOT = Path(__file__).resolve().parent
NAME = "SyncNode-Defensive-Lab-v2.2-RBP-Full-Integrated"
SOURCE_EXTENSIONS = {".py", ".ps1", ".md", ".html", ".js", ".css"}
CONFIG = {".dockerignore", "Dockerfile", "compose.yaml", "compose.isolated.yaml", "requirements.txt",
          "release-integrity.json"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def source_files():
    yield from sorted(path for path in ROOT.iterdir() if path.is_file()
                      and (path.suffix in SOURCE_EXTENSIONS or path.name in CONFIG))
    yield from sorted((ROOT / "tests").glob("test_*.py"))


def write_archive(path, entries):
    """Stable source archive bytes for identical input files."""
    with zipfile.ZipFile(path, "w", zipfile.ZIP_STORED) as archive:
        for name, data in sorted(entries.items()):
            info = zipfile.ZipInfo("SyncNode-Defensive-Lab-v2.2/" + name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)


def check_reproducible():
    sources = {path.relative_to(ROOT).as_posix(): path.read_bytes() for path in source_files()}
    with TemporaryDirectory() as directory:
        first = Path(directory) / "first.zip"
        second = Path(directory) / "second.zip"
        write_archive(first, sources)
        write_archive(second, dict(reversed(list(sources.items()))))
        digest = sha(first.read_bytes())
        matched = digest == sha(second.read_bytes())
        print(json.dumps({"source_archive_reproducible": matched, "sha256": digest, "files": len(sources)}))
    return int(not matched)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", nargs="?", type=Path)
    parser.add_argument("--check-reproducible", action="store_true")
    parser.add_argument("--docker-verdict", type=Path, help="include an observed Docker runner verdict")
    parser.add_argument("--account-verdict", type=Path, help="include verified account-isolation evidence")
    args = parser.parse_args()
    if args.check_reproducible:
        if args.destination or args.docker_verdict or args.account_verdict:
            parser.error("--check-reproducible takes no destination or run evidence")
        return check_reproducible()
    if args.destination is None:
        parser.error("destination is required")
    target = args.destination.resolve()
    target.mkdir(parents=True, exist_ok=True)
    release = target / (NAME + ".zip")
    checksum = target / (NAME + ".zip.sha256")
    if release.exists() or checksum.exists():
        parser.error("release or checksum already exists")
    verify_assets(ROOT)
    sources = list(source_files())
    for path in sources:
        if path.suffix == ".py":
            compile(path.read_bytes(), str(path.relative_to(ROOT)), "exec")
    tests = subprocess.run([sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests", "-v"],
                           cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=False)
    sys.stdout.buffer.write(tests.stdout)
    if tests.returncode:
        return tests.returncode
    with TemporaryDirectory(dir=target) as temporary:
        staging = Path(temporary)
        lab = Lab(staging)
        lab.approve("ALL")
        report = lab.execute(lab.start("ALL"))
        if report["status"] != "PASS" or not verify(lab.evidence(report["run_id"])):
            return 1
        fixture = staging / (report["run_id"] + ".json")
        entries = {path.relative_to(ROOT).as_posix(): path.read_bytes() for path in sources}
        entries["evidence/v22/regression.json"] = fixture.read_bytes()
        entries["evidence/v22/unit-tests.txt"] = tests.stdout
        if args.docker_verdict:
            docker = json.loads(args.docker_verdict.read_text(encoding="utf-8"))
            if docker.get("status") not in ("PASS", "FAIL") or not isinstance(docker.get("stages"), list):
                parser.error("invalid Docker verdict")
            entries["evidence/v22/docker-verdict.json"] = json.dumps(docker, indent=2).encode()
            if docker["status"] == "PASS":
                runtime = (args.docker_verdict.parent / "runtime.stdout.txt").read_bytes()
                result = json.loads(runtime)
                if not execution_pass(result) or not verify(result.get("rbp")):
                    parser.error("Docker runtime evidence did not verify")
                if result["tests"] != docker["tests"] or result["rbp"]["counts"] != docker["rbp_counts"]:
                    parser.error("Docker runtime evidence does not match verdict")
                entries["evidence/v22/docker-runtime.json"] = runtime
        if args.account_verdict:
            account = json.loads(args.account_verdict.read_text(encoding="utf-8"))
            checks = account.get("checks", {})
            roles = {"red", "blue", "purple", "white", "controller"}
            if (account.get("status") != "PASS" or set(checks) != roles
                    or not all(checks[role] and all(value is True for value in checks[role].values()) for role in roles)
                    or not account.get("stages") or not all(stage["exit_code"] == 0 for stage in account["stages"])):
                parser.error("account-isolation verdict did not pass")
            account_file = args.account_verdict.parent / "regression.json"
            account_run = read_verified(account_file)
            if any(account_run[key] != account["regression"][key] for key in ("run_id", "status", "sha256", "counts")):
                parser.error("account-isolation evidence does not match its verdict")
            entries["evidence/v22/account-isolation-verdict.json"] = json.dumps(account, indent=2).encode()
            entries["evidence/v22/account-isolation-regression.json"] = account_file.read_bytes()
        manifest = "".join(f"{sha(data)}  {name}\n" for name, data in sorted(entries.items()))
        entries["SHA256SUMS.txt"] = manifest.encode()
        temporary_zip = staging / release.name
        write_archive(temporary_zip, entries)
        with zipfile.ZipFile(temporary_zip) as archive:
            if archive.testzip() is not None:
                return 1
            for name, data in entries.items():
                if sha(archive.read("SyncNode-Defensive-Lab-v2.2/" + name)) != sha(data):
                    return 1
        line = f"{sha(temporary_zip.read_bytes())}  {release.name}\n"
        checksum_temp = staging / checksum.name
        checksum_temp.write_text(line, encoding="ascii")
        temporary_zip.rename(release)
        try:
            checksum_temp.rename(checksum)
        except OSError:
            release.unlink()
            raise
    print(json.dumps({"archive": str(release), "checksum": line.strip(),
                      "run_id": report["run_id"], "counts": report["counts"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

