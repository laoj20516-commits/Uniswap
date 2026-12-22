import Foundation
import CryptoKit
import LocalAuthentication
import Security
import CoreFoundation

final class DeviceIdentity {
    // v2 keys are created with a biometric access control. v1 keys had no Face ID gate and are never loaded.
    private static let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "SyncNode.DeviceIdentity.v2", kSecAttrAccount as String: "paired-key-bio"]
    private let key: SecureEnclave.P256.Signing.PrivateKey
    init(authenticationContext: LAContext) throws {
        guard authenticationContext.biometryType == .faceID, authenticationContext.evaluatedPolicyDomainState != nil else {
            throw DeviceError.rejected("Face ID is required before using the device key")
        }
        var read = Self.query; read[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(read as CFDictionary, &result)
        if status == errSecSuccess, let data = result as? Data {
            do { key = try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: data, authenticationContext: authenticationContext) }
            catch {
                SecItemDelete(Self.query as CFDictionary)
                throw DeviceError.rejected("Face ID enrollment changed. Scan a new pairing QR to register again.")
            }
        } else if status == errSecItemNotFound {
            guard SecureEnclave.isAvailable else { throw DeviceError.rejected("Secure Enclave unavailable; use a physical device") }
            var aclError: Unmanaged<CFError>?
            guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, [.privateKeyUsage, .biometryCurrentSet], &aclError) else {
                throw DeviceError.rejected("Cannot require Face ID for the device key")
            }
            key = try SecureEnclave.P256.Signing.PrivateKey(accessControl: access, authenticationContext: authenticationContext)
            var insert = Self.query
            insert[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            insert[kSecValueData as String] = key.dataRepresentation
            guard SecItemAdd(insert as CFDictionary, nil) == errSecSuccess else { throw DeviceError.rejected("Cannot save device identity") }
        } else { throw DeviceError.rejected("Cannot read device identity") }
    }
    var spki: Data {
        // id-ecPublicKey + prime256v1 ASN.1 SubjectPublicKeyInfo around uncompressed X9.63 point.
        Data([0x30,0x59,0x30,0x13,0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01,0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07,0x03,0x42,0x00]) + key.publicKey.x963Representation
    }
    var id: String { SHA256.hash(data: spki).map { String(format: "%02x", $0) }.joined() }
    func signature(_ data: Data, authenticationContext: LAContext) throws -> String {
        guard authenticationContext.biometryType == .faceID, authenticationContext.evaluatedPolicyDomainState != nil else {
            throw DeviceError.rejected("Face ID is required before using the device key")
        }
        // Context was bound when the Secure Enclave key was created/loaded; CryptoKit has no signature(for:authenticationContext:).
        _ = authenticationContext
        return try key.signature(for: data).derRepresentation.base64EncodedString()
    }
}
