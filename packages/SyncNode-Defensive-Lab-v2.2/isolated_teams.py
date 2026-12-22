"""Linux account-separated transport for the synthetic lab."""
import argparse
import os
from pathlib import Path
import socket
import stat
import struct
from time import sleep

from team_workers import TIMEOUT, WorkerUnavailable, receive, send, serve

IDENTITIES = {"white": 24001, "red": 24002, "blue": 24003, "purple": 24004}
CONTROLLER = 24000
HEADER = struct.Struct("!I")
PEER = struct.Struct("3i")


def peer_uid(channel):
    return PEER.unpack(channel.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, PEER.size))[1]


class SocketConnection:
    """Length-prefixed JSON transport compatible with the local team protocol."""

    def __init__(self, channel):
        self.channel = channel

    def send_bytes(self, data):
        self.channel.sendall(HEADER.pack(len(data)) + data)

    def _read(self, length):
        data = bytearray()
        while len(data) < length:
            chunk = self.channel.recv(length - len(data))
            if not chunk:
                raise EOFError
            data.extend(chunk)
        return bytes(data)

    def recv_bytes(self, limit):
        length = HEADER.unpack(self._read(HEADER.size))[0]
        if length > limit:
            raise ValueError("oversized message")
        return self._read(length)

    def close(self):
        self.channel.close()


def socket_path(root, role):
    return Path(root) / role / "worker.sock"


class AccountWorkers:
    def __init__(self, root):
        if not hasattr(socket, "SO_PEERCRED") or os.geteuid() != CONTROLLER:
            raise RuntimeError("account-separated workers require the Linux controller UID")
        self.root = Path(root)

    def call(self, role, operation, *arguments):
        expected = IDENTITIES[role]
        for attempt in range(2):
            try:
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as channel:
                    channel.settimeout(TIMEOUT)
                    channel.connect(str(socket_path(self.root, role)))
                    if peer_uid(channel) != expected:
                        raise PermissionError("unexpected worker UID")
                    connection = SocketConnection(channel)
                    send(connection, {"operation": operation, "arguments": arguments})
                    response = receive(connection)
            except PermissionError:
                raise
            except (OSError, EOFError):
                if attempt == 0:
                    sleep(0.25)
            else:
                if "error" in response:
                    raise ValueError(f"{role} rejected {operation}: {response['error']}")
                return response["result"]
        raise WorkerUnavailable(f"{role} account worker unavailable")

    def pids(self):
        return {}

    def close(self):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=IDENTITIES)
    parser.add_argument("--socket-dir", type=Path, default=Path("/team-ipc"))
    args = parser.parse_args()
    uid = IDENTITIES[args.role]
    if os.geteuid() != uid or os.getegid() != uid:
        parser.error("unexpected worker UID/GID")

    path = socket_path(args.socket_dir, args.role)
    directory = path.parent.stat()
    if (directory.st_uid, directory.st_gid, stat.S_IMODE(directory.st_mode)) != (uid, CONTROLLER, 0o2750):
        parser.error("unexpected team socket directory owner or mode")
    if path.exists():
        if not stat.S_ISSOCK(path.lstat().st_mode):
            parser.error("unexpected object at socket path")
        path.unlink()
    os.umask(0o117)
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
        listener.bind(str(path))
        os.chmod(path, 0o660)
        listener.listen(8)
        while True:
            channel, _ = listener.accept()
            with channel:
                if peer_uid(channel) != CONTROLLER:
                    continue
                channel.settimeout(TIMEOUT)
                serve(args.role, SocketConnection(channel))


if __name__ == "__main__":
    main()

