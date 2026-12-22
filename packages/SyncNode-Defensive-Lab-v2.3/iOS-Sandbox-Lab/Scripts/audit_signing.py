"""Verify effective entitlements for the three built iOS lab applications."""
import argparse
import json
from pathlib import Path
import plistlib
import re
import subprocess
import sys

ROLES = {"LabWriter": "writer", "LabReader": "reader", "LabOutside": "outside"}
APP_GROUPS = "com.apple.security.application-groups"
KEYCHAIN_GROUPS = "keychain-access-groups"
TEAM = "com.apple.developer.team-identifier"


def check_bundle(role, info, entitlements):
    bundle = info["CFBundleIdentifier"]
    prefix, separator, suffix = bundle.rpartition(".")
    if not separator or suffix != ROLES[role]:
        raise ValueError(f"{role}: unexpected bundle identifier")
    app_group = info["LabAppGroup"]
    keychain_group = info["LabKeychainGroup"]
    app_prefix = keychain_group.split(".", 1)[0]
    if (not app_group.startswith("group.") or "$(" in app_group
            or not re.fullmatch(r"[A-Z0-9]{10}", app_prefix)
            or keychain_group != f"{app_prefix}.{prefix}.shared-fixture"):
        raise ValueError(f"{role}: incomplete or inconsistent group configuration")
    if entitlements.get("application-identifier") != f"{app_prefix}.{bundle}":
        raise ValueError(f"{role}: signed application identifier does not match its config")
    team = entitlements.get(TEAM, "")
    if not re.fullmatch(r"[A-Z0-9]{10}", team):
        raise ValueError(f"{role}: invalid signing team")
    groups = set(entitlements.get(APP_GROUPS, ()))
    keychains = set(entitlements.get(KEYCHAIN_GROUPS, ()))
    own = f"{app_prefix}.{bundle}"
    if role == "LabOutside":
        if groups or keychains - {own}:
            raise ValueError("LabOutside: unexpected shared entitlements")
    elif groups != {app_group} or keychain_group not in keychains or keychains - {keychain_group, own}:
        raise ValueError(f"{role}: signed sharing entitlements differ from test scope")
    return prefix, team, app_group, keychain_group


def signed_bundle(products, role):
    app = products / (role + ".app")
    info = plistlib.loads((app / "Info.plist").read_bytes())
    subprocess.run(["codesign", "--verify", "--strict", str(app)], check=True, capture_output=True)
    signed = subprocess.run(["codesign", "-d", "--entitlements", ":-", str(app)],
                            check=True, capture_output=True)
    return check_bundle(role, info, plistlib.loads(signed.stdout))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("products", type=Path)
    args = parser.parse_args()
    try:
        signatures = {signed_bundle(args.products, role) for role in ROLES}
        if len(signatures) != 1:
            raise ValueError("the three apps do not share the same intended team and fixture configuration")
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError,
            plistlib.InvalidFileException) as error:
        print(f"Signed entitlement audit failed: {error}", file=sys.stderr)
        return 1
    print(json.dumps({"signed_entitlements": "PASS", "targets": list(ROLES)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

