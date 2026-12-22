from pathlib import Path
import socket
from tempfile import TemporaryDirectory
import unittest

from isolated_teams import SocketConnection
from release import write_archive
from team_workers import receive, send


class IsolationTransportTests(unittest.TestCase):
    def test_socket_transport_preserves_request(self):
        first, second = socket.socketpair()
        with first, second:
            request = {"operation": "classify", "arguments": ["control", "PASS"]}
            send(SocketConnection(first), request)
            self.assertEqual(receive(SocketConnection(second)), request)

    def test_socket_transport_rejects_oversize_before_reading_body(self):
        first, second = socket.socketpair()
        with first, second:
            first.sendall((900_000).to_bytes(4, "big"))
            with self.assertRaisesRegex(ValueError, "oversized"):
                receive(SocketConnection(second))

    def test_archive_bytes_are_independent_of_input_order(self):
        with TemporaryDirectory() as directory:
            first = Path(directory) / "first.zip"
            second = Path(directory) / "second.zip"
            write_archive(first, {"b.py": b"b", "a.py": b"a"})
            write_archive(second, {"a.py": b"a", "b.py": b"b"})
            self.assertEqual(first.read_bytes(), second.read_bytes())

