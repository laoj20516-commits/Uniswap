"""Remote control CLI; connect through an authenticated SSH tunnel."""
import argparse
import json
import os
from urllib.request import Request, urlopen
from urllib.error import HTTPError


def request(base, token, action):
    method = 'GET' if action in ('status', 'report', 'full-report') else 'POST'
    req = Request(base.rstrip('/') + '/v1/' + action, data=b'' if method == 'POST' else None,
                  headers={'Authorization': 'Bearer ' + token}, method=method)
    try:
        with urlopen(req, timeout=15) as response:
            return response.status, json.load(response)
    except HTTPError as e:
        return e.code, json.loads(e.read().decode())


def main():
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=('status', 'probe', 'run', 'report', 'stop', 'full-run', 'full-report'))
    p.add_argument('--url', default='http://127.0.0.1:8765')
    args = p.parse_args()
    token = os.environ.get('SYNCNODE_REMOTE_TOKEN', '')
    if not token:
        raise SystemExit('SYNCNODE_REMOTE_TOKEN missing')
    code, data = request(args.url, token, args.action)
    print(json.dumps({'http_status': code, **data}, indent=2, ensure_ascii=False))
    if code >= 400:
        raise SystemExit(1)

if __name__ == '__main__':
    main()
