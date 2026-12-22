import Foundation
import CryptoKit

enum BackupStagingError: Error { case rejected(String) }

enum BackupStaging {
    static let appGroupId = "group.org.syncnode.device"
    static let stagedFileName = "staged-authorized-backup.json"
    static let metaFileName = "staged-authorized-backup.meta.json"
    /// Server-issued Owner for this device binding (no built-in production wallet).
    struct ExpectedOwner: Equatable {
        var base58: String
        var hex41: String
    }

    static var containerURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
    }

    struct Meta: Codable {
        var fileName: String
        var sha256: String
        var addressDeclared: String?
        var bytes: Int
        var stagedAt: Int64
        /// clipboard | qr | share — TronLink official UI uses Copy / QR; Share Extension is optional.
        var source: String?
        var kdf: String?
        var kdfWork: Int?
    }

    /// App Group when available (Share Extension); otherwise the main app sandbox.
    static var stagingRootURL: URL? {
        if let group = containerURL { return group }
        let fm = FileManager.default
        guard let support = try? fm.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else {
            return nil
        }
        let dir = support.appendingPathComponent("SyncNodeStaging", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func sha256Hex(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    static func isPairingQRPayload(_ text: String) -> Bool {
        guard let data = text.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return false }
        let keys = Set(json.keys)
        return keys == Set(["origin", "code"]) || keys == Set(["origin", "code", "workflowOrigin"])
    }

    /// True when declared address matches the server-bound Owner (hex41 / 40-hex / Base58).
    static func matchesExpectedOwner(_ address: String?, expected: ExpectedOwner?) -> Bool {
        guard let expected,
              let raw = address?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else { return false }
        let lower = raw.lowercased()
        let hex41 = expected.hex41.lowercased()
        if lower == hex41 { return true }
        if hex41.hasPrefix("41"), lower == String(hex41.dropFirst(2)) { return true }
        return raw == expected.base58
    }

    private static func isHex(_ value: String, length: Int) -> Bool {
        value.count == length && value.range(of: "^[0-9a-fA-F]+$", options: .regularExpression) != nil
    }

    private static func isHexBytes(_ value: String, minBytes: Int, maxBytes: Int) -> Bool {
        value.count % 2 == 0
            && value.count >= minBytes * 2
            && value.count <= maxBytes * 2
            && value.range(of: "^[0-9a-fA-F]+$", options: .regularExpression) != nil
    }

    /// Strict TronLink V3 outer shape (aligned with Node `migration-v3.inspect` / `backupFormat`). No decrypt.
    static func validateV3(_ text: String) throws -> (address: String?, kdf: String, kdfWork: Int) {
        if isPairingQRPayload(text) {
            throw BackupStagingError.rejected("This QR is a SyncNode pairing code, not a TronLink Keystore")
        }
        guard let data = text.data(using: .utf8),
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let version = json["version"] as? Int, version == 3 else {
            throw BackupStagingError.rejected("Not a TronLink V3 keystore")
        }
        for field in ["privateKey", "privateKeyHex", "mnemonic", "mnemonicPhrase", "password", "seed"] {
            if json[field] != nil {
                throw BackupStagingError.rejected("Keystore contains plaintext secret fields")
            }
        }
        let crypto = (json["crypto"] as? [String: Any]) ?? (json["Crypto"] as? [String: Any])
        guard let crypto,
              crypto["cipher"] as? String == "aes-128-ctr",
              let ciphertext = crypto["ciphertext"] as? String,
              isHexBytes(ciphertext, minBytes: 32, maxBytes: 4096),
              let cipherparams = crypto["cipherparams"] as? [String: Any],
              let iv = cipherparams["iv"] as? String, isHex(iv, length: 32),
              let macRaw = crypto["mac"] as? String,
              let kdf = crypto["kdf"] as? String,
              let kdfparams = crypto["kdfparams"] as? [String: Any],
              let dklen = kdfparams["dklen"] as? Int, dklen == 32,
              let salt = kdfparams["salt"] as? String, isHexBytes(salt, minBytes: 16, maxBytes: 64) else {
            throw BackupStagingError.rejected("Unsupported keystore crypto")
        }
        let macHex = macRaw.lowercased().replacingOccurrences(of: "0x", with: "")
        guard isHex(macHex, length: 64) else {
            throw BackupStagingError.rejected("Unsupported keystore MAC")
        }

        let kdfWork: Int
        if kdf == "scrypt" {
            guard let n = kdfparams["n"] as? Int, n >= 1024, n <= 262144, (n & (n - 1)) == 0,
                  let r = kdfparams["r"] as? Int, r >= 1, r <= 8,
                  let p = kdfparams["p"] as? Int, p >= 1, p <= 4,
                  128 * n * r <= 268_435_456,
                  n * r * p <= 8_388_608 else {
                throw BackupStagingError.rejected("scrypt parameters outside SyncNode bounds")
            }
            // Observed TronLink export: N=65536, r=8, p=1 (~64 MiB). Bounds still allow up to N=262144.
            kdfWork = n
        } else if kdf == "pbkdf2" {
            guard let c = kdfparams["c"] as? Int, c >= 1000, c <= 2_000_000 else {
                throw BackupStagingError.rejected("pbkdf2 parameters outside SyncNode bounds")
            }
            if let prf = kdfparams["prf"] as? String, prf != "hmac-sha256" {
                throw BackupStagingError.rejected("Unsupported pbkdf2 prf")
            }
            kdfWork = c
        } else {
            throw BackupStagingError.rejected("Unsupported keystore crypto")
        }

        // Address matching is deferred to UI against server-bound Owner; Worker still verifies deriveAddress(P).
        let address = json["address"] as? String
        return (address, kdf, kdfWork)
    }

    static func stage(keystoreText: String, fileName: String, source: String = "share") throws -> Meta {
        guard let root = stagingRootURL else { throw BackupStagingError.rejected("Staging storage unavailable") }
        let trimmed = keystoreText.trimmingCharacters(in: .whitespacesAndNewlines)
        let validated = try validateV3(trimmed)
        guard let raw = trimmed.data(using: .utf8), raw.count > 0, raw.count <= 64 * 1024 else {
            throw BackupStagingError.rejected("Keystore size rejected")
        }
        // Real TronLink QR payload was ~493 bytes; keep an explicit lower bound so empty shells fail.
        guard raw.count >= 200 else {
            throw BackupStagingError.rejected("Keystore size rejected")
        }
        let meta = Meta(fileName: fileName.isEmpty ? "authorized-backup.json" : fileName,
                        sha256: sha256Hex(raw),
                        addressDeclared: validated.address,
                        bytes: raw.count,
                        stagedAt: Int64(Date().timeIntervalSince1970 * 1000),
                        source: source,
                        kdf: validated.kdf,
                        kdfWork: validated.kdfWork)
        try raw.write(to: root.appendingPathComponent(stagedFileName), options: .atomic)
        let metaData = try JSONEncoder().encode(meta)
        try metaData.write(to: root.appendingPathComponent(metaFileName), options: .atomic)
        return meta
    }

    static func load() -> (keystore: String, meta: Meta)? {
        guard let root = stagingRootURL else { return nil }
        let keyURL = root.appendingPathComponent(stagedFileName)
        let metaURL = root.appendingPathComponent(metaFileName)
        guard let raw = try? Data(contentsOf: keyURL),
              let keystore = String(data: raw, encoding: .utf8),
              let metaData = try? Data(contentsOf: metaURL),
              let meta = try? JSONDecoder().decode(Meta.self, from: metaData),
              sha256Hex(raw) == meta.sha256 else { return nil }
        return (keystore, meta)
    }

    static func clear() {
        guard let root = stagingRootURL else { return }
        try? FileManager.default.removeItem(at: root.appendingPathComponent(stagedFileName))
        try? FileManager.default.removeItem(at: root.appendingPathComponent(metaFileName))
    }
}
