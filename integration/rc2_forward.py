from http.client import HTTPConnection
import json
import os
import sys

from gateway import parse_json, render_wallet


def main():
    raw = sys.stdin.buffer.read(513)
    if len(raw) > 512:
        return 1
    event = parse_json(raw)
    render_wallet(event)
    client = HTTPConnection("127.0.0.1", 8873, timeout=3)
    try:
        client.request("POST", "/api/wallet", json.dumps(event), {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + os.environ["SYNCNODE_GATEWAY_TOKEN"],
        })
        response = client.getresponse()
        response.read(1024)
        return 0 if response.status == 202 else 1
    finally:
        client.close()


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, OSError):
        sys.exit(1)
