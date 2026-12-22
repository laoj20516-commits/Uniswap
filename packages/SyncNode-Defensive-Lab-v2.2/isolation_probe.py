"""Runtime checks for the disposable account-isolation laboratory."""
import argparse
import json
import os
from pathlib import Path
import socket

from isolated_teams import CONTROLLER, IDENTITIES, AccountWorkers, SocketConnection, socket_path
from team_workers import receive, send

ROOT = Path("/team-ipc")


def denied(action):
    try:
        action()
    except PermissionError:
        return True
    return False


def connect(path):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as channel:
        channel.settimeout(2)
        channel.connect(str(path))


def inspect_identity(role):
    uid = CONTROLLER if role == "controller" else IDENTITIES[role]
    status = dict(line.rstrip().split(":\t", 1) for line in Path("/proc/self/status").read_text().splitlines()
                  if ":\t" in line)
    return {
        "distinct_uid_gid": os.getresuid() == (uid, uid, uid) and os.getresgid() == (uid, uid, uid),
        "no_additional_group_privileges": set(os.getgroups()) <= {uid},
        "no_effective_capabilities": int(status["CapEff"], 16) == 0,
        "no_new_privileges": status["NoNewPrivs"] == "1",
        "root_read_only": bool(os.statvfs("/").f_flag & os.ST_RDONLY),
        "no_network": {name for _, name in socket.if_nameindex()} == {"lo"},
    }


def rejects_same_account_client(role):
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as channel:
        channel.settimeout(2)
        channel.connect(str(socket_path(ROOT, role)))
        connection = SocketConnection(channel)
        try:
            send(connection, {"operation": "test", "arguments": []})
            receive(connection)
        except (EOFError, ConnectionResetError, BrokenPipeError):
            return True
        return False


def worker_checks(role):
    checks = {}
    for peer in IDENTITIES.keys() - {role}:
        checks[f"{peer}_directory_denied"] = denied(lambda: list((ROOT / peer).iterdir()))
        checks[f"{peer}_socket_denied"] = denied(lambda: connect(socket_path(ROOT, peer)))
    checks["same_account_client_rejected"] = rejects_same_account_client(role)
    checks["controller_state_unmounted"] = not Path("/state").exists()
    return checks


def controller_checks():
    workers = AccountWorkers(ROOT)
    results = {}
    for role, (command, args) in {
        "red": ("generate", ["R01", "control", "a" * 32]),
        "blue": ("detect", ["M07", {"type": "mock_keystore_access", "authorized": True}, {}]),
        "purple": ("classify", ["control", "PASS"]),
        "white": ("supervise", ["PASS", {"FP": 0, "FN": 0}, 0]),
    }.items():
        results[role] = workers.call(role, command, *args)
    return {
        "socket_mount_read_only": bool(os.statvfs(ROOT).f_flag & os.ST_RDONLY),
        "controller_state_private": Path("/state").stat().st_mode & 0o777 == 0o700,
        "workers_answered_as_distinct_uids": (results["red"]["elapsed_seconds"] == 1
            and results["blue"] == "PASS" and results["purple"] == "TN" and results["white"] == "PASS"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=(*IDENTITIES, "controller"))
    role = parser.parse_args().role
    checks = inspect_identity(role)
    checks.update(controller_checks() if role == "controller" else worker_checks(role))
    print(json.dumps({"role": role, "checks": checks}))
    return int(not all(checks.values()))


if __name__ == "__main__":
    raise SystemExit(main())

