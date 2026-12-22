import Foundation
import CryptoKit

// Compiled together with Sources/DeviceIdentity.swift on the macOS runner: parses each fixture value the same way the
// app parses relay responses (JSONSerialization) and requires the app's canonicalJSON SHA-256 to equal Node's.
let path = CommandLine.arguments.dropFirst().first ?? "ios/ci/canonical-fixture.json"
let root = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: path))) as! [String: Any]
var failed = 0
for item in root["cases"] as! [[String: Any]] {
    let name = item["name"] as! String, expected = item["sha256"] as! String
    let bytes = try canonicalJSON(item["value"]!)
    let actual = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    print("\(actual == expected ? "PASS" : "FAIL") \(name) swift=\(actual) node=\(expected) bytes=\(bytes.count)")
    if actual != expected { failed += 1; print(String(decoding: bytes, as: UTF8.self)) }
}
exit(failed == 0 ? 0 : 1)
