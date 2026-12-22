"""R01–R10 emit observations only. No browser, device or network interaction."""
from detection import MARKER, POLICY, sri
from lab import digest
from monitors import DETECTORS
from mock_wallet import MockWallet
from mock_keystore import MockKeystore


def runtime(suspicious, run):
    return {"elapsed_seconds": 3 if suspicious else 1, "user_interaction": False}


def storage(suspicious, run):
    return {"location": "isolated_fixture", "exposed": suspicious}


def script(suspicious, run):
    text = "/* inert fixture */"
    return {"origin": "local-fixture.invalid", "csp": POLICY, "script": text,
            "integrity": "" if suspicious else sri(text.encode())}


def permission(suspicious, run):
    return {"permission": "fixture_camera", "state": "unexpected" if suspicious else "expected"}


def wallet(suspicious, run):
    ledger = MockWallet()
    try:
        accepted = ledger.transfer(1, approved=not suspicious)
        return {"simulated": True, "state": "TRANSACTION_PENDING", "approved": not suspicious,
                "fixture_transfer_accepted": accepted}
    finally:
        ledger.close()


def privacy(suspicious, run):
    return {"destination": "fixture_log", "log": MARKER if suspicious else "[REDACTED]"}


def keystore(suspicious, run):
    store = MockKeystore()
    if not suspicious:
        store.unlock("LAB-ONLY-UNLOCK")
        store.put_canary("canary")
    try:
        store.read_metadata("canary")
    except PermissionError:
        return {"authorized": False}
    return {"authorized": True}


def canary(suspicious, run):
    return {"scope": "fixture_only", "public": MARKER if suspicious else ""}


def isolation(suspicious, run):
    return {"scope": "fixture_only", "boundary": "crossed" if suspicious else "intact"}


def correlation(suspicious, run):
    parent = {"type": "synthetic_parent", "run": run}
    return {"parent": parent, "parent_run": run, "run": run,
            "parent_sha256": "0" * 64 if suspicious else digest(parent)}


EXPERIMENTS = {
    "R01": ("M01", runtime), "R02": ("M02", storage), "R03": ("M03", script),
    "R04": ("M04", permission), "R05": ("M05", wallet), "R06": ("M06", privacy),
    "R07": ("M07", keystore), "R08": ("M08", canary), "R09": ("M09", isolation),
    "R10": ("M10", correlation),
}


def observation(case, suspicious, run):
    module, factory = EXPERIMENTS[case]
    return {"type": DETECTORS[module][0], **factory(suspicious, run)}

