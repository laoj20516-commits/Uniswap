from pathlib import Path
from unittest.mock import patch
from controller.remote_server import State
from controller.remote_client import request

def test_full_run_uses_pipeline(tmp_path):
    config = tmp_path / "config.yaml"
    config.write_text("output_dir: evidence\n")
    state = State(config, "a" * 32)
    class Proc:
        pid = 123
        def poll(self): return None
    with patch("controller.remote_server.subprocess.Popen", return_value=Proc()) as popen:
        ok, status = state.start(probe=False, full=True)
    assert ok and status == "JOB_STARTED"
    cmd = popen.call_args.args[0]
    assert cmd[1:3] == ["-m", "controller.pipeline"]

def test_remote_full_report_get_method():
    with patch("controller.remote_client.urlopen") as open_url:
        class Response:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self): return b"{}"
        open_url.return_value = Response()
        request("http://127.0.0.1:8765", "token", "full-report")
        assert open_url.call_args.args[0].get_method() == "GET"
