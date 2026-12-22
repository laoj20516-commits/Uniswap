import json
import threading
from http.server import ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from controller.remote_server import State, make_handler


def test_remote_gateway_auth_and_status(tmp_path):
    config = tmp_path / 'config.yaml'
    config.write_text('camera_url: "rtsp://127.0.0.1/live"')
    token = 'x' * 40
    server = ThreadingHTTPServer(('127.0.0.1', 0), make_handler(State(config, token)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f'http://127.0.0.1:{server.server_port}/v1/status'
    try:
        try:
            urlopen(base)
            assert False
        except HTTPError as e:
            assert e.code == 401
        with urlopen(Request(base, headers={'Authorization': 'Bearer ' + token})) as r:
            assert json.load(r)['state'] == 'IDLE'
    finally:
        server.shutdown()
        server.server_close()
