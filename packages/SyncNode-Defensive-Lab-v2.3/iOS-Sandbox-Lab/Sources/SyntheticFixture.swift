import Foundation
import Security

struct LabConfiguration {
    let appGroup: String
    let keychainGroup: String

    init?(bundle: Bundle = .main) {
        guard let appGroup = bundle.object(forInfoDictionaryKey: "LabAppGroup") as? String,
              let keychainGroup = bundle.object(forInfoDictionaryKey: "LabKeychainGroup") as? String,
              appGroup.hasPrefix("group."),
              !appGroup.contains("$("),
              keychainGroup.range(
                  of: #"^[A-Z0-9]{10}\.[A-Za-z0-9.-]+\.shared-fixture$"#,
                  options: .regularExpression
              ) != nil else { return nil }
        self.appGroup = appGroup
        self.keychainGroup = keychainGroup
    }

    var container: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)
    }

    var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "org.syncnode.sandboxlab.synthetic.v1",
            kSecAttrAccount as String: "fixture-marker",
            kSecAttrAccessGroup as String: keychainGroup,
            kSecAttrSynchronizable as String: false
        ]
    }

    func readKeychain() -> (OSStatus, Data?) {
        var request = query
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var value: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &value)
        return (status, value as? Data)
    }
}

struct Fixture: Codable {
    let marker: UUID
    private let schema: String

    init(marker: UUID = UUID()) {
        self.marker = marker
        self.schema = "syncnode-synthetic-v1"
    }

    var valid: Bool { schema == "syncnode-synthetic-v1" }

    static func url(in container: URL) -> URL {
        container.appendingPathComponent("synthetic-fixture-v1.json", isDirectory: false)
    }
}

struct LabResult {
    let code: String
    var marker = ""
    var keychainStatus: OSStatus?
}

#if LAB_WRITER
func writeFixture(_ config: LabConfiguration) -> LabResult {
    guard let container = config.container else { return .init(code: "GROUP_UNAVAILABLE") }
    let fixture = Fixture()
    do {
        let data = try JSONEncoder().encode(fixture)
        let update = [kSecValueData as String: data]
        var status = SecItemUpdate(config.query as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var item = config.query
            item[kSecValueData as String] = data
            item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            status = SecItemAdd(item as CFDictionary, nil)
        }
        guard status == errSecSuccess else {
            return .init(code: "KEYCHAIN_WRITE_FAILED", keychainStatus: status)
        }
        try data.write(to: Fixture.url(in: container), options: [.atomic, .completeFileProtection])
        return .init(code: "WRITE_OK", marker: fixture.marker.uuidString, keychainStatus: status)
    } catch {
        return .init(code: "FILE_WRITE_FAILED")
    }
}

func clearFixture(_ config: LabConfiguration) -> LabResult {
    guard let container = config.container else { return .init(code: "GROUP_UNAVAILABLE") }
    var fileRemoved = true
    do {
        try FileManager.default.removeItem(at: Fixture.url(in: container))
    } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
        // An already empty fixture directory is a successful cleanup.
    } catch {
        fileRemoved = false
    }
    let status = SecItemDelete(config.query as CFDictionary)
    let keychainRemoved = status == errSecSuccess || status == errSecItemNotFound
    return .init(code: fileRemoved && keychainRemoved ? "CLEAR_OK" : "CLEAR_FAILED",
                 keychainStatus: status)
}
#elseif LAB_READER
func readFixture(_ config: LabConfiguration) -> LabResult {
    guard let container = config.container else { return .init(code: "GROUP_UNAVAILABLE") }
    let (status, keychain) = config.readKeychain()
    do {
        let file = try Data(contentsOf: Fixture.url(in: container))
        guard status == errSecSuccess, let keychain, file == keychain else {
            return .init(code: "READ_MISMATCH", keychainStatus: status)
        }
        let fixture = try JSONDecoder().decode(Fixture.self, from: file)
        guard fixture.valid else { return .init(code: "INVALID_FIXTURE", keychainStatus: status) }
        return .init(code: "READ_OK", marker: fixture.marker.uuidString, keychainStatus: status)
    } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
        return .init(code: status == errSecItemNotFound ? "EMPTY_OK" : "FILE_MISSING",
                     keychainStatus: status)
    } catch {
        return .init(code: "FILE_READ_FAILED", keychainStatus: status)
    }
}
#elseif LAB_OUTSIDE
func checkDenial(_ config: LabConfiguration) -> LabResult {
    let containerDenied = config.container == nil
    let (status, data) = config.readKeychain()
    guard containerDenied, data == nil else {
        return .init(code: "UNEXPECTED_ACCESS", keychainStatus: status)
    }
    switch status {
    case errSecMissingEntitlement:
        return .init(code: "DENIED_MISSING_ENTITLEMENT", keychainStatus: status)
    case errSecItemNotFound:
        return .init(code: "DENIED_NOT_VISIBLE", keychainStatus: status)
    default:
        return .init(code: "DENIAL_INCONCLUSIVE", keychainStatus: status)
    }
}
#endif

