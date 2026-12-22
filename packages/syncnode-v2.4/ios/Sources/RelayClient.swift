import Foundation
import CryptoKit
import LocalAuthentication
import UIKit

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

struct PairingQR {
    let origin: String
    let code: String
    /// V2.5 HTTPS origin for R5.33-A deposit. Optional for legacy QRs (pairing/approval still work; deposit blocked).
    let workflowOrigin: String?
    static func parse(_ text: String) throws -> PairingQR {
        guard let data = text.data(using: .utf8),
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let origin = json["origin"] as? String,
              let code = json["code"] as? String,
              code.range(of: #"^[A-Za-z0-9_-]{43}$"#, options: .regularExpression) != nil
        else { throw DeviceError.rejected("Unrecognized pairing QR") }
        let keys = Set(json.keys)
        guard keys == Set(["origin", "code"]) || keys == Set(["origin", "code", "workflowOrigin"]) else {
            throw DeviceError.rejected("Unrecognized pairing QR")
        }
        _ = try RelayClient(origin: origin)
        var workflow: String? = nil
        if let w = json["workflowOrigin"] as? String {
            _ = try RelayClient(origin: w)
            workflow = w
        }
        return PairingQR(origin: origin, code: code, workflowOrigin: workflow)
    }
}

enum FaceID {
    static func authenticate(_ reason: String) async throws -> LAContext {
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error),
              context.biometryType == .faceID else { throw DeviceError.rejected("Face ID is required on this iPhone") }
        guard try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason) else {
            throw DeviceError.rejected("Face ID cancelled")
        }
        return context
    }
}

final class RelayClient {
    private var identityStore: DeviceIdentity?
    let origin: URL
    private let session: URLSession
    init(origin: String) throws {
        guard let parts = URLComponents(string: origin), parts.scheme == "https", parts.host != nil,
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.isEmpty || parts.path == "/", let url = parts.url else { throw DeviceError.rejected("Exact HTTPS relay origin required") }
        self.origin = url
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 20; config.httpShouldSetCookies = false
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }
    func identity(authenticationContext: LAContext) throws -> DeviceIdentity {
        if let identityStore { return identityStore }
        let created = try DeviceIdentity(authenticationContext: authenticationContext)
        identityStore = created
        return created
    }
    func post(_ path: String, _ body: [String: Any]) async throws -> [String: Any] {
        var request = URLRequest(url: origin.appendingPathComponent(String(path.dropFirst())))
        request.httpMethod = "POST"; request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try canonicalJSON(body)
        let (data, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse, data.count <= 65536 else { throw DeviceError.rejected("Relay response invalid") }
        let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard response.statusCode == 200, let json else {
            let reason = (json?["error"] as? String).map { String($0.prefix(120)) } ?? "no detail"
            throw DeviceError.rejected("Relay HTTP \(response.statusCode) at \(path): \(reason)")
        }
        return json
    }
    func signed(_ body: [String: Any], authenticationContext: LAContext) throws -> [String: Any] {
        let identity = try identity(authenticationContext: authenticationContext)
        let data = try canonicalJSON(body)
        return ["deviceId": identity.id, "payload": data.base64EncodedString(), "signature": try identity.signature(data, authenticationContext: authenticationContext)]
    }
    func envelope(_ action: String, authenticationContext: LAContext) throws -> [String: Any] {
        let identity = try identity(authenticationContext: authenticationContext)
        return ["deviceId": identity.id, "action": action, "nonce": UUID().uuidString,
                "timestamp": Int64(Date().timeIntervalSince1970 * 1000)]
    }
    func pair(code: String, authenticationContext: LAContext) async throws -> String {
        let identity = try identity(authenticationContext: authenticationContext)
        let pub = identity.spki.base64EncodedString()
        var body = try signed(["action":"enroll", "code":code, "publicKey":pub], authenticationContext: authenticationContext)
        body["code"] = code; body["publicKey"] = pub
        let response = try await post("/enroll", body)
        guard response["deviceId"] as? String == identity.id else { throw DeviceError.rejected("Identity mismatch") }
        return identity.id
    }
    func pending(authenticationContext: LAContext) async throws -> [String: Any]? {
        try await post("/device/approval/poll", signed(try envelope("/device/approval/poll", authenticationContext: authenticationContext), authenticationContext: authenticationContext))["approval"] as? [String: Any]
    }
    func approve(_ request: [String: Any]) async throws {
        guard let identityStore else { throw DeviceError.rejected("Register this iPhone before approving a plan") }
        guard let plan = request["plan"] as? [String: Any], let expires = request["expiresAt"] as? NSNumber,
              expires.int64Value > Int64(Date().timeIntervalSince1970 * 1000),
              request["deviceId"] as? String == identityStore.id,
              let workflow = request["workflowId"] as? String, workflow == plan["id"] as? String,
              let owner = request["ownerAddress"] as? String, owner == plan["walletAddress"] as? String,
              let planHash = request["planHash"] as? String, let nonce = request["nonce"] as? String,
              let requestId = request["id"] as? String else { throw DeviceError.rejected("Invalid or expired plan") }
        let computed = SHA256.hash(data: try canonicalJSON(plan)).map { String(format:"%02x", $0) }.joined()
        guard computed == planHash else { throw DeviceError.rejected("Plan hash mismatch") }
        let migration = plan["purpose"] as? String == "SyncNode.V25.OwnerKeyMigration.InitializeOnly"
        let reason = migration ? "Authorize first-time server custody of this wallet key only. No transaction will be signed." : "Approve this exact complete SyncNode authorization plan."
        let context = try await FaceID.authenticate(reason)
        guard expires.int64Value > Int64(Date().timeIntervalSince1970 * 1000) else { throw DeviceError.rejected("Plan expired") }
        guard await MainActor.run(body: { UIApplication.shared.applicationState == .active }) else { throw DeviceError.rejected("Return to the foreground and review the plan again") }
        var approval: [String: Any] = ["domain":"SyncNode.V25.DeviceApproval", "deviceId":identityStore.id,
            "ownerAddress":owner, "workflowId":workflow, "planHash":planHash, "nonce":nonce, "expiresAt":expires]
        let signature = try identityStore.signature(canonicalJSON(approval), authenticationContext: context)
        approval.removeValue(forKey:"domain"); approval["signature"] = signature
        var body = try envelope("/device/approval/result", authenticationContext: context); body["approvalId"] = requestId; body["approval"] = approval
        _ = try await post("/device/approval/result", signed(body, authenticationContext: context))
    }
}
