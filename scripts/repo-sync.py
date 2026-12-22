#!/usr/bin/env python3
"""Sync this Git repository across Windows and other devices.

Commands:
  status     Show branch, remote, local changes, and conflicts.
  pull       Fetch and merge the remote branch. Stop if conflicts appear.
  push       Push the current branch. Never force-push.
  sync       Back up, commit local changes, pull, then push.
  backup     Write a timestamped zip of the working tree.
  conflicts  List unresolved conflict files.
  abort      Abort an in-progress merge and return to the pre-pull state.
  schedule   Print or install a repeating sync task.
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import platform
import shutil
import subprocess
import sys
import threading
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SECRET_NAMES = {
    ".env",
    ".env.local",
    ".env.development",
    ".env.production",
    ".env.defaults.local",
}
SECRET_SUFFIXES = (".pem", ".p12", ".pfx", ".key")
SECRET_MARKERS = ("id_rsa", "id_ed25519", "id_ecdsa")
LOG_DIR_NAME = "logs"
BACKUP_DIR_NAME = "backups/repo-sync"
LOG_FILE_NAME = "repo-sync.log"


class SyncError(Exception):
    def __init__(self, message: str, code: int = 1) -> None:
        super().__init__(message)
        self.code = code


def now_stamp() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def file_stamp() -> str:
    return dt.datetime.now().strftime("%Y%m%d-%H%M%S")


class Logger:
    def __init__(self, repo: Path) -> None:
        self.path = repo / LOG_DIR_NAME / LOG_FILE_NAME
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def write(self, level: str, message: str) -> None:
        line = f"{now_stamp()} [{level}] {message}"
        with self._lock:
            print(line)
            with self.path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")

    def info(self, message: str) -> None:
        self.write("INFO", message)

    def warn(self, message: str) -> None:
        self.write("WARN", message)

    def error(self, message: str) -> None:
        self.write("ERROR", message)


def run_git(repo: Path, args: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(
        ["git", *args],
        cwd=repo,
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if check and result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        raise SyncError(f"git {' '.join(args)} failed: {detail}")
    return result


def find_repo(start: Path) -> Path:
    result = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=start,
        text=True,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        raise SyncError(f"{start} is not inside a Git repository")
    return Path(result.stdout.strip())


def current_branch(repo: Path) -> str:
    branch = run_git(repo, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.strip()
    if branch == "HEAD":
        raise SyncError("Repository is in detached HEAD. Check out a branch before syncing.")
    return branch


def remote_exists(repo: Path, remote: str) -> bool:
    result = run_git(repo, ["remote"], check=True)
    return remote in result.stdout.split()


def merge_in_progress(repo: Path) -> bool:
    git_dir = Path(run_git(repo, ["rev-parse", "--git-dir"]).stdout.strip())
    if not git_dir.is_absolute():
        git_dir = repo / git_dir
    return (git_dir / "MERGE_HEAD").exists()


def conflict_files(repo: Path) -> list[str]:
    result = run_git(repo, ["diff", "--name-only", "--diff-filter=U"], check=True)
    return [line for line in result.stdout.splitlines() if line.strip()]


def is_sync_output(path: str) -> bool:
    posix = path.replace("\\", "/").lstrip("./")
    return posix == "logs" or posix.startswith("logs/") or posix == "backups" or posix.startswith("backups/")


def changed_files(repo: Path) -> list[str]:
    result = run_git(repo, ["status", "--porcelain"], check=True)
    files: list[str] = []
    for line in result.stdout.splitlines():
        if len(line) < 4:
            continue
        path = line[3:]
        if " -> " in path:
            path = path.split(" -> ", 1)[1]
        path = path.strip().strip('"')
        if is_sync_output(path):
            continue
        files.append(path)
    return files


def is_secret_path(path: str) -> bool:
    name = Path(path).name
    lowered = path.replace("\\", "/").lower()
    if name in SECRET_NAMES or name.startswith(".env."):
        return True
    if name.endswith(SECRET_SUFFIXES):
        return True
    return any(marker in lowered for marker in SECRET_MARKERS)


def ensure_ready(repo: Path, remote: str, log: Logger) -> str:
    if not remote_exists(repo, remote):
        raise SyncError(f"Remote '{remote}' is not configured")
    if merge_in_progress(repo) or conflict_files(repo):
        files = conflict_files(repo)
        listed = ", ".join(files) if files else "(merge in progress)"
        raise SyncError(
            f"Unresolved conflicts: {listed}. Resolve them, or run abort.",
            code=2,
        )
    branch = current_branch(repo)
    log.info(f"Repository {repo} on branch {branch}")
    return branch


def ahead_behind(repo: Path, remote: str, branch: str) -> tuple[int, int]:
    ref = f"{remote}/{branch}"
    probe = run_git(repo, ["rev-parse", "--verify", ref], check=False)
    if probe.returncode != 0:
        return (0, 0)
    counts = run_git(repo, ["rev-list", "--left-right", "--count", f"HEAD...{ref}"]).stdout.strip()
    ahead_text, behind_text = counts.split()
    return int(ahead_text), int(behind_text)


def commit_local_changes(repo: Path, message: str, log: Logger) -> bool:
    files = changed_files(repo)
    if not files:
        log.info("No local changes to commit")
        return False

    secrets = [path for path in files if is_secret_path(path)]
    if secrets:
        raise SyncError(
            "Refusing to auto-commit secret-looking files: " + ", ".join(secrets),
            code=3,
        )

    log.info("Local changes: " + ", ".join(files))
    run_git(repo, ["add", "-A"])
    run_git(
        repo,
        ["reset", "-q", "--", "logs", "backups", ":(glob)**/__pycache__/**"],
        check=False,
    )
    staged = run_git(repo, ["diff", "--cached", "--name-only"]).stdout.strip()
    if not staged:
        log.info("Nothing staged after applying ignore rules")
        return False
    run_git(repo, ["commit", "-m", message])
    log.info(f"Committed local changes: {message}")
    return True


def do_backup(repo: Path, keep: int, log: Logger) -> Path:
    backup_dir = repo / BACKUP_DIR_NAME
    backup_dir.mkdir(parents=True, exist_ok=True)
    archive = backup_dir / f"repo-{file_stamp()}.zip"
    log.info(f"Writing backup {archive}")

    try:
        entries = collect_backup_entries(repo, log)
        workers = backup_worker_count()
        log.info(f"Compressing {len(entries)} files with {workers} workers")
        with zipfile.ZipFile(
            archive,
            "w",
            compression=zipfile.ZIP_DEFLATED,
            compresslevel=BACKUP_COMPRESS_LEVEL,
        ) as bundle:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                for start in range(0, len(entries), BACKUP_BATCH_SIZE):
                    batch = entries[start : start + BACKUP_BATCH_SIZE]
                    for item in pool.map(compress_backup_file, batch):
                        arcname, compressed, crc, file_size, mtime, mode, skip = item
                        if skip == "large":
                            log.warn(
                                f"Skipped file larger than 50MB: {arcname} ({file_size} bytes)"
                            )
                            continue
                        if skip or compressed is None:
                            log.warn(f"Skipped unreadable path {arcname}")
                            continue
                        write_deflated_member(
                            bundle, arcname, compressed, crc, file_size, mtime, mode
                        )
    except Exception:
        if archive.exists():
            archive.unlink()
            log.warn(f"Removed incomplete backup {archive.name}")
        raise

    archives = sorted(backup_dir.glob("repo-*.zip"))
    stale = archives[:-keep] if keep > 0 else archives
    for old in stale:
        old.unlink()
        log.info(f"Removed old backup {old.name}")
    log.info(f"Backup complete: {archive.name}")
    return archive


BACKUP_EXCLUDE_NAMES = {
    ".cache",
    ".git",
    ".next",
    ".turbo",
    "backups",
    "build",
    "coverage",
    "dist",
    "logs",
    "node_modules",
    "temp",
    "tmp",
    "vendor",
}
BACKUP_MAX_FILE_BYTES = 50 * 1024 * 1024
BACKUP_COMPRESS_LEVEL = 1
BACKUP_BATCH_SIZE = 256


def excluded_from_backup(rel: Path) -> bool:
    parts = rel.parts
    if not parts or parts == (".",):
        return False
    if any(part in BACKUP_EXCLUDE_NAMES for part in parts):
        return True
    posix = rel.as_posix()
    return posix == ".yarn/cache" or posix.startswith(".yarn/cache/") or "/.yarn/cache/" in f"/{posix}/"


def backup_worker_count() -> int:
    return min(32, max(4, os.cpu_count() or 4))


def collect_backup_entries(repo: Path, log: Logger) -> list[tuple[Path, str]]:
    entries: list[tuple[Path, str]] = []
    subtrees: list[Path] = []
    try:
        root_names = sorted(os.listdir(repo))
    except OSError as error:
        raise SyncError(f"Cannot list repository for backup: {error}") from error

    for name in root_names:
        path = repo / name
        rel = Path(name)
        if excluded_from_backup(rel):
            continue
        if path.is_symlink() and not symlink_is_readable(path, log):
            continue
        if path.is_dir():
            subtrees.append(rel)
            continue
        maybe_add_backup_file(path, rel, log, entries)

    workers = backup_worker_count()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        for subtree_entries in pool.map(
            lambda rel: walk_backup_subtree(repo, rel, log),
            subtrees,
        ):
            entries.extend(subtree_entries)
    entries.sort(key=lambda item: item[1])
    return entries


def walk_backup_subtree(repo: Path, rel_dir: Path, log: Logger) -> list[tuple[Path, str]]:
    entries: list[tuple[Path, str]] = []
    start = repo / rel_dir
    for root, dirs, files in os.walk(start, followlinks=False):
        root_path = Path(root)
        rel_root = root_path.relative_to(repo)
        kept_dirs = []
        for name in dirs:
            child_rel = rel_root / name
            child_path = root_path / name
            if excluded_from_backup(child_rel):
                continue
            if child_path.is_symlink() and not symlink_is_readable(child_path, log):
                continue
            kept_dirs.append(name)
        dirs[:] = kept_dirs
        for name in files:
            path = root_path / name
            rel = path.relative_to(repo)
            maybe_add_backup_file(path, rel, log, entries)
    return entries


def maybe_add_backup_file(
    path: Path,
    rel: Path,
    log: Logger,
    entries: list[tuple[Path, str]],
) -> None:
    if excluded_from_backup(rel):
        return
    if path.is_symlink() and not symlink_is_readable(path, log):
        return
    try:
        size = path.stat().st_size
    except OSError as error:
        log.warn(f"Skipped unreadable path {rel.as_posix()}: {error}")
        return
    if size > BACKUP_MAX_FILE_BYTES:
        log.warn(f"Skipped file larger than 50MB: {rel.as_posix()} ({size} bytes)")
        return
    entries.append((path, rel.as_posix()))


def compress_backup_file(
    entry: tuple[Path, str],
) -> tuple[str, bytes | None, int, int, tuple[int, int, int, int, int, int], int, str]:
    path, arcname = entry
    empty_time = (1980, 1, 1, 0, 0, 0)
    try:
        stat = path.stat()
        if stat.st_size > BACKUP_MAX_FILE_BYTES:
            return arcname, None, 0, stat.st_size, empty_time, 0, "large"
        payload = path.read_bytes()
    except OSError:
        return arcname, None, 0, 0, empty_time, 0, "unreadable"
    if len(payload) > BACKUP_MAX_FILE_BYTES:
        return arcname, None, 0, len(payload), empty_time, 0, "large"
    compressor = zlib.compressobj(BACKUP_COMPRESS_LEVEL, zlib.DEFLATED, -15)
    compressed = compressor.compress(payload) + compressor.flush()
    crc = zlib.crc32(payload) & 0xFFFFFFFF
    mtime = dt.datetime.fromtimestamp(stat.st_mtime).timetuple()[:6]
    return arcname, compressed, crc, len(payload), mtime, stat.st_mode, ""


def write_deflated_member(
    bundle: zipfile.ZipFile,
    arcname: str,
    compressed: bytes,
    crc: int,
    file_size: int,
    mtime: tuple[int, int, int, int, int, int],
    mode: int,
) -> None:
    info = zipfile.ZipInfo(arcname, date_time=mtime)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.CRC = crc
    info.compress_size = len(compressed)
    info.file_size = file_size
    info.external_attr = (mode & 0xFFFF) << 16
    if bundle.fp is None:
        raise SyncError("Backup archive was closed before it was written")
    bundle.fp.seek(bundle.start_dir)
    info.header_offset = bundle.fp.tell()
    bundle.fp.write(info.FileHeader(False))
    bundle.fp.write(compressed)
    bundle.start_dir = bundle.fp.tell()
    bundle.filelist.append(info)
    bundle.NameToInfo[arcname] = info
    bundle._didModify = True


def symlink_is_readable(path: Path, log: Logger) -> bool:
    try:
        path.stat()
        return True
    except OSError as error:
        log.warn(f"Skipped broken symlink {path}: {error}")
        return False


def do_pull(repo: Path, remote: str, branch: str, log: Logger) -> None:
    log.info(f"Fetching {remote}/{branch}")
    run_git(repo, ["fetch", remote, branch])
    ahead, behind = ahead_behind(repo, remote, branch)
    log.info(f"Ahead {ahead}, behind {behind}")
    if behind == 0:
        log.info("Already up to date with the remote branch")
        return

    result = run_git(repo, ["merge", "--no-edit", f"{remote}/{branch}"], check=False)
    if result.returncode == 0:
        log.info("Pull completed with a clean merge")
        return

    files = conflict_files(repo)
    if files:
        log.error("Conflict detected. Sync stopped before push.")
        for path in files:
            log.error(f"Conflict: {path}")
        raise SyncError(
            "Pull stopped because of conflicts: " + ", ".join(files),
            code=2,
        )
    detail = (result.stderr or result.stdout or "").strip()
    raise SyncError(f"Pull failed: {detail}")


def do_push(repo: Path, remote: str, branch: str, log: Logger) -> None:
    ahead, behind = ahead_behind(repo, remote, branch)
    if behind > 0:
        raise SyncError(
            f"Remote {remote}/{branch} has {behind} new commit(s). Run pull or sync first."
        )
    if ahead == 0 and run_git(repo, ["rev-parse", "--verify", f"{remote}/{branch}"], check=False).returncode == 0:
        log.info("Nothing to push")
        return
    log.info(f"Pushing {branch} to {remote}")
    run_git(repo, ["push", "-u", remote, f"HEAD:{branch}"])
    log.info("Push completed")


def do_status(repo: Path, remote: str, log: Logger) -> None:
    branch = current_branch(repo)
    files = changed_files(repo)
    conflicts = conflict_files(repo)
    log.info(f"Branch: {branch}")
    if remote_exists(repo, remote):
        run_git(repo, ["fetch", remote, branch], check=False)
        ahead, behind = ahead_behind(repo, remote, branch)
        log.info(f"Remote {remote}/{branch}: ahead {ahead}, behind {behind}")
    else:
        log.warn(f"Remote '{remote}' is not configured")
    if conflicts:
        log.error("Conflicts: " + ", ".join(conflicts))
    elif files:
        log.info("Local changes: " + ", ".join(files))
    else:
        log.info("Working tree is clean")


def schedule_command(repo: Path, every: int, task: str) -> str:
    script = Path(__file__).resolve()
    python = sys.executable or "python"
    if platform.system() == "Windows":
        runner = (
            f'powershell -NoProfile -ExecutionPolicy Bypass -Command '
            f'"Set-Location -LiteralPath \'{repo}\'; & \'{python}\' \'{script}\' {task}"'
        )
        return (
            f'schtasks /Create /TN "RepoSync" /SC MINUTE /MO {every} '
            f'/TR "{runner}" /F'
        )
    return f"*/{every} * * * * cd {repo} && {python} {script} {task}"


def install_schedule(repo: Path, every: int, task: str, log: Logger) -> None:
    command = schedule_command(repo, every, task)
    if platform.system() == "Windows":
        result = subprocess.run(command, shell=True, text=True, capture_output=True)
        if result.returncode != 0:
            raise SyncError((result.stderr or result.stdout or "schtasks failed").strip())
        log.info(f"Installed Windows scheduled task RepoSync every {every} minute(s)")
        return

    if shutil.which("crontab") is None:
        raise SyncError("crontab is not available. Add this line manually:\n" + command)

    existing = subprocess.run(["crontab", "-l"], text=True, capture_output=True)
    lines = []
    if existing.returncode == 0:
        lines = [line for line in existing.stdout.splitlines() if "repo-sync.py" not in line]
    lines.append(command)
    payload = "\n".join(lines) + "\n"
    installed = subprocess.run(["crontab", "-"], input=payload, text=True, capture_output=True)
    if installed.returncode != 0:
        raise SyncError((installed.stderr or "failed to install crontab").strip())
    log.info(f"Installed cron sync every {every} minute(s)")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Sync this Git repository across devices.")
    parser.add_argument(
        "command",
        choices=["status", "pull", "push", "sync", "backup", "conflicts", "abort", "schedule"],
    )
    parser.add_argument("--repo", default=".", help="Path inside the repository")
    parser.add_argument("--remote", default="origin")
    parser.add_argument("--message", default="", help="Commit message for automatic commits")
    parser.add_argument("--no-commit", action="store_true", help="Do not commit local changes during sync")
    parser.add_argument("--skip-backup", action="store_true", help="Skip the backup step during sync")
    parser.add_argument("--keep", type=int, default=7, help="How many backup zips to keep")
    parser.add_argument("--every", type=int, default=30, help="Schedule interval in minutes")
    parser.add_argument("--task", choices=["sync", "backup"], default="sync")
    parser.add_argument("--install", action="store_true", help="Install the scheduled task")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    repo = find_repo(Path(args.repo).resolve())
    log = Logger(repo)
    try:
        if args.command == "status":
            do_status(repo, args.remote, log)
            return 2 if conflict_files(repo) else 0

        if args.command == "conflicts":
            files = conflict_files(repo)
            if not files:
                log.info("No conflicts")
                return 0
            for path in files:
                log.error(f"Conflict: {path}")
            return 2

        if args.command == "abort":
            if not merge_in_progress(repo):
                raise SyncError("No merge is in progress")
            run_git(repo, ["merge", "--abort"])
            log.info("Merge aborted")
            return 0

        if args.command == "backup":
            do_backup(repo, args.keep, log)
            return 0

        if args.command == "schedule":
            command = schedule_command(repo, args.every, args.task)
            log.info("Schedule command:")
            log.info(command)
            if args.install:
                install_schedule(repo, args.every, args.task, log)
            else:
                log.info("Re-run with --install to register this schedule")
            return 0

        branch = ensure_ready(repo, args.remote, log)

        if args.command == "pull":
            if changed_files(repo):
                raise SyncError("Working tree has local changes. Commit or sync before pull.")
            do_pull(repo, args.remote, branch, log)
            return 0

        if args.command == "push":
            if changed_files(repo):
                raise SyncError("Working tree has local changes. Commit before push.")
            run_git(repo, ["fetch", args.remote, branch])
            do_push(repo, args.remote, branch, log)
            return 0

        if args.command == "sync":
            if not args.skip_backup:
                do_backup(repo, args.keep, log)
            if not args.no_commit:
                host = platform.node() or "device"
                message = args.message or f"sync: automatic commit from {host}"
                commit_local_changes(repo, message, log)
            elif changed_files(repo):
                raise SyncError("Working tree has local changes and --no-commit was set")
            do_pull(repo, args.remote, branch, log)
            do_push(repo, args.remote, branch, log)
            log.info("Sync completed")
            return 0

        raise SyncError(f"Unknown command {args.command}")
    except SyncError as error:
        log.error(str(error))
        return error.code


if __name__ == "__main__":
    sys.exit(main())
