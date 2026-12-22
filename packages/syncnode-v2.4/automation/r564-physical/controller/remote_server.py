"""Loopback-only remote job gateway. Reach via authenticated SSH tunnel or TLS proxy.
No arbitrary command execution. Physical taps remain gated by local approval flag.
"""
import argparse
import hmac
import json
import os
import subprocess
import sys
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

class State:
    def __init__(self, config, token):
        self.config = Path(config).resolve()
        self.token = token
        self.lock = threading.Lock()
        self.proc = None
        self.started = None
        self.last_exit = None

    def status(self):
        with self.lock:
            proc = self.proc
            return {'state': 'RUNNING' if proc and proc.poll() is None else 'IDLE',
                    'pid': proc.pid if proc and proc.poll() is None else None,
                    'last_exit': proc.poll() if proc and proc.poll() is not None else self.last_exit,
                    'started_at': self.started}

    def stop(self):
        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                return False, "NO_RUNNING_JOB"
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)
            self.last_exit = self.proc.returncode
            return True, "JOB_STOPPED"

    def start(self, probe, full=False):
        with self.lock:
            if self.proc and self.proc.poll() is None:
                return False, 'JOB_ALREADY_RUNNING'
            if self.proc:
                self.last_exit = self.proc.poll()
            navigation_module = 'controller.run' if os.environ.get('SYNCNODE_R564_LEGACY_DEMO') == '1' else 'controller.r562_navigation'
            command = [sys.executable, '-m', 'controller.pipeline' if full else navigation_module, '--config', str(self.config)]
            if probe:
                command.append('--probe-only' if full else '--probe')
            log_path = self.config.parent / 'evidence' / 'remote-job.log'
            log_path.parent.mkdir(parents=True, exist_ok=True)
            logfile = open(log_path, 'ab', buffering=0)
            try:
                self.proc = subprocess.Popen(command, cwd=str(self.config.parent), stdout=logfile, stderr=subprocess.STDOUT)
            finally:
                logfile.close()
            self.started = datetime.now(timezone.utc).isoformat()
            return True, 'JOB_STARTED'


def make_handler(state):
    class Handler(BaseHTTPRequestHandler):
        def respond(self, code, data):
            raw = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def authorized(self):
            supplied = self.headers.get('Authorization', '')
            return hmac.compare_digest(supplied.encode(), ('Bearer ' + state.token).encode())

        def handle_request(self):
            if not self.authorized():
                return self.respond(401, {'error': 'UNAUTHORIZED'})
            route = urlparse(self.path).path
            if self.command == 'GET' and route == '/v1/status':
                return self.respond(200, state.status())
            if self.command == 'GET' and route in ('/v1/report', '/v1/full-report'):
                report = state.config.parent / 'evidence' / ('pipeline-report.json' if route == '/v1/full-report' else 'report.json')
                if not report.exists():
                    return self.respond(404, {'error': 'NO_REPORT'})
                try:
                    return self.respond(200, json.loads(report.read_text(encoding='utf-8')))
                except (ValueError, OSError):
                    return self.respond(500, {'error': 'INVALID_REPORT'})
            if self.command == 'POST' and route == '/v1/stop':
                if self.headers.get('Content-Length', '0') not in ('0', ''):
                    return self.respond(400, {'error': 'BODY_NOT_ALLOWED'})
                ok, message = state.stop()
                return self.respond(200 if ok else 409, {'status': message})
            if self.command == 'POST' and route in ('/v1/probe', '/v1/run', '/v1/full-run'):
                if self.headers.get('Content-Length', '0') not in ('0', ''):
                    return self.respond(400, {'error': 'BODY_NOT_ALLOWED'})
                ok, message = state.start(probe=(route == '/v1/probe'), full=(route == '/v1/full-run'))
                return self.respond(202 if ok else 409, {'status': message})
            return self.respond(404, {'error': 'UNKNOWN_ROUTE'})

        def do_GET(self):
            self.handle_request()

        def do_POST(self):
            self.handle_request()

        def log_message(self, fmt, *args):
            pass
    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', default='config.yaml')
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    token = os.environ.get('SYNCNODE_REMOTE_TOKEN', '')
    if len(token) < 32:
        raise SystemExit('SYNCNODE_REMOTE_TOKEN must be at least 32 characters')
    if not Path(args.config).is_file():
        raise SystemExit('CONFIG_NOT_FOUND')
    server = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(State(args.config, token)))
    print(f'Remote gateway listening on 127.0.0.1:{args.port} (SSH tunnel required)', flush=True)
    server.serve_forever()

if __name__ == '__main__':
    main()
