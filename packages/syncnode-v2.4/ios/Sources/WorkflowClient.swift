import Foundation
import CryptoKit
import LocalAuthentication

/// V2.5 HTTPS client for R5.33-A owner-backup deposit. Uses the same device P-256 signing envelope as V2.4.
final class WorkflowClient {
    let origin: URL
    private let session: URLSession
    private let identityStore: DeviceIdentity

    init(origin: String, identity: DeviceIdentity) throws {
        guard let parts = URLComponents(string: origin), parts.scheme == "https", parts.host != nil,
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.isEmpty || parts.path == "/", let url = parts.url else {
            throw DeviceError.rejected("Exact HTTPS workflow origin required")
        }
        self.origin = url
        self.identityStore = identity
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 30
        config.httpShouldSetCookies = false
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    private func post(_ path: String, _ body: [String: Any]) async throws -> [String: Any] {
        var request = URLRequest(url: origin.appendingPathComponent(String(path.dropFirst())))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try canonicalJSON(body)
        let (data, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse, data.count <= 262144 else {
            throw DeviceError.rejected("Workflow response invalid")
        }
        let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard response.statusCode == 200, let json else {
            let reason = (json?["error"] as? String).map { String($0.prefix(120)) } ?? "no detail"
            throw DeviceError.rejected("Workflow HTTP \(response.statusCode) at \(path): \(reason)")
        }
        return json
    }

    private func signed(_ body: [String: Any], authenticationContext: LAContext) throws -> [String: Any] {
        let data = try canonicalJSON(body)
        return [
            "deviceId": identityStore.id,
            "payload": data.base64EncodedString(),
            "signature": try identityStore.signature(data, authenticationContext: authenticationContext),
        ]
    }

    /// Device-authenticated Owner for this pairing (no client hardcoded address).
    func fetchBoundOwner(authenticationContext: LAContext) async throws -> BackupStaging.ExpectedOwner {
        let body: [String: Any] = [
            "deviceId": identityStore.id,
            "action": "/api/owner-backup/target",
            "nonce": UUID().uuidString,
            "timestamp": Int64(Date().timeIntervalSince1970 * 1000),
        ]
        let resp = try await post("/api/owner-backup/target", signed(body, authenticationContext: authenticationContext))
        guard let base58 = resp["ownerBase58"] as? String, !base58.isEmpty,
              let hex41 = resp["ownerHex41"] as? String, !hex41.isEmpty else {
            throw DeviceError.rejected("Owner binding incomplete")
        }
        return BackupStaging.ExpectedOwner(base58: base58, hex41: hex41)
    }

    func deposit(keystore: String, password: String, backupHash: String, authenticationContext: LAContext) async throws -> [String: Any] {
        var sessionBody: [String: Any] = [
            "deviceId": identityStore.id,
            "action": "/api/owner-backup/deposit/session",
            "nonce": UUID().uuidString,
            "timestamp": Int64(Date().timeIntervalSince1970 * 1000),
        ]
        let sessionResp = try await post("/api/owner-backup/deposit/session", signed(sessionBody, authenticationContext: authenticationContext))
        guard let session = sessionResp["session"] as? [String: Any],
              let depositId = session["id"] as? String,
              let serverPublicKey = session["serverPublicKey"] as? String,
              let nonce = session["nonce"] as? String,
              let recipientFingerprint = session["recipientFingerprint"] as? String else {
            throw DeviceError.rejected("Deposit session malformed")
        }
        let upload = try encryptDeposit(session: session, keystore: keystore, password: password,
                                        serverPublicKey: serverPublicKey, nonce: nonce, recipientFingerprint: recipientFingerprint)
        var commitBody: [String: Any] = [
            "deviceId": identityStore.id,
            "action": "/api/owner-backup/deposit/commit",
            "nonce": UUID().uuidString,
            "timestamp": Int64(Date().timeIntervalSince1970 * 1000),
            "depositId": depositId,
            "backupHash": backupHash,
            "upload": upload,
        ]
        return try await post("/api/owner-backup/deposit/commit", signed(commitBody, authenticationContext: authenticationContext))
    }

    private func encryptDeposit(session: [String: Any], keystore: String, password: String,
                                serverPublicKey: String, nonce: String, recipientFingerprint: String) throws -> [String: Any] {
        guard let spki = Data(base64URLEncoded: serverPublicKey) else { throw DeviceError.rejected("Server public key invalid") }
        let serverKey = try P256.KeyAgreement.PublicKey(derRepresentation: spki)
        let local = P256.KeyAgreement.PrivateKey()
        let shared = try local.sharedSecretFromKeyAgreement(with: serverKey)
        guard let salt = Data(base64URLEncoded: nonce) else { throw DeviceError.rejected("Deposit nonce invalid") }
        let key = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: salt,
                                                 sharedInfo: Data("SyncNode.V25.OwnerBackup.Deposit.v1".utf8),
                                                 outputByteCount: 32)
        let aad = try canonicalJSON(session)
        // Match Node JSON.stringify({keystore,password}) key order via sortedKeys (keystore < password).
        let plain = try JSONSerialization.data(withJSONObject: ["keystore": keystore, "password": password], options: [.sortedKeys])
        let nonceBytes = AES.GCM.Nonce()
        let sealed = try AES.GCM.seal(plain, using: key, nonce: nonceBytes, authenticating: aad)
        guard let combined = sealed.combined else { throw DeviceError.rejected("Deposit seal failed") }
        let iv = Data(combined.prefix(12))
        let body = Data(combined.dropFirst(12))
        let pubSpki = try SubjectPublicKeyInfo.spki(from: local.publicKey)
        // Node recipientFingerprint = sha256(canonical(serverPublicKey string)) = sha256("\"…\"")
        let fpData = try canonicalJSON(serverPublicKey)
        let fp = SHA256.hash(data: fpData).map { String(format: "%02x", $0) }.joined()
        guard fp == recipientFingerprint else { throw DeviceError.rejected("Server key fingerprint mismatch") }
        return [
            "publicKey": pubSpki.base64URLEncodedString(),
            "iv": iv.base64URLEncodedString(),
            "ciphertext": body.base64URLEncodedString(),
        ]
    }
}

enum SubjectPublicKeyInfo {
    static func spki(from key: P256.KeyAgreement.PublicKey) throws -> Data {
        Data([0x30,0x59,0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07,0x03,0x42,0x00]) + key.x963Representation
    }
}

extension Data {
    init?(base64URLEncoded string: String) {
        var s = string.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while s.count % 4 != 0 { s.append("=") }
        self.init(base64Encoded: s)
    }
    func base64URLEncodedString() -> String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
