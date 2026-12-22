"""Check that the source project applies its sharing capabilities only to the lab pair."""
import json
from pathlib import Path
import plistlib
import unittest

from audit_signing import check_bundle

ROOT = Path(__file__).resolve().parents[1]


class SourceReview(unittest.TestCase):
    def test_only_approved_roles_have_entitlements(self):
        project = json.loads((ROOT / "project.json").read_text(encoding="utf-8"))
        targets = project["targets"]
        for name, suffix, flag in (("LabWriter", "writer", "LAB_WRITER"),
                                   ("LabReader", "reader", "LAB_READER"),
                                   ("LabOutside", "outside", "LAB_OUTSIDE")):
            with self.subTest(target=name):
                settings = targets[name]["settings"]["base"]
                self.assertEqual(settings["PRODUCT_BUNDLE_IDENTIFIER"],
                                 "$(LAB_BUNDLE_PREFIX)." + suffix)
                self.assertEqual(settings["SWIFT_ACTIVE_COMPILATION_CONDITIONS"],
                                 "$(inherited) " + flag)
                if name == "LabOutside":
                    self.assertNotIn("CODE_SIGN_ENTITLEMENTS", settings)
                else:
                    self.assertEqual(settings["CODE_SIGN_ENTITLEMENTS"], "Config/Shared.entitlements")
        self.assertEqual(set(project["schemes"]["SandboxLab"]["build"]["targets"]), set(targets))
        test = targets["SandboxLabUITests"]
        self.assertEqual(test["settings"]["base"]["TEST_TARGET_NAME"], "LabReader")
        self.assertTrue(all(not dependency["link"] and not dependency["embed"]
                            for dependency in test["dependencies"]))

    def test_plists_declare_only_the_expected_sharing(self):
        group_file = ROOT / "Config/Shared.entitlements"
        with group_file.open("rb") as stream:
            groups = plistlib.load(stream)
        self.assertEqual(groups, {
            "com.apple.security.application-groups": ["$(LAB_APP_GROUP)"],
            "keychain-access-groups": ["$(AppIdentifierPrefix)$(LAB_BUNDLE_PREFIX).shared-fixture"]
        })
        for name in ("AppInfo", "TestInfo"):
            with (ROOT / f"Config/{name}.plist").open("rb") as stream:
                info = plistlib.load(stream)
            self.assertNotIn("NSAppTransportSecurity", info)
            self.assertNotIn("UIFileSharingEnabled", info)

    def test_signed_entitlement_checker_with_synthetic_receipts(self):
        prefix = "org.example.syncnode"
        team = "ABCDE12345"
        group = "group.org.example.syncnode"
        keychain = team + "." + prefix + ".shared-fixture"
        for role, suffix in (("LabWriter", "writer"), ("LabReader", "reader"), ("LabOutside", "outside")):
            with self.subTest(role=role):
                identifier = prefix + "." + suffix
                info = {"CFBundleIdentifier": identifier, "LabAppGroup": group, "LabKeychainGroup": keychain}
                ent = {"application-identifier": team + "." + identifier,
                       "com.apple.developer.team-identifier": team,
                       "keychain-access-groups": [team + "." + identifier]}
                if role != "LabOutside":
                    ent["keychain-access-groups"].append(keychain)
                    ent["com.apple.security.application-groups"] = [group]
                self.assertEqual(check_bundle(role, info, ent), (prefix, team, group, keychain))
                if role == "LabOutside":
                    ent["keychain-access-groups"].append(keychain)
                else:
                    ent["com.apple.security.application-groups"] = []
                with self.assertRaises(ValueError):
                    check_bundle(role, info, ent)


if __name__ == "__main__":
    unittest.main(verbosity=2)

