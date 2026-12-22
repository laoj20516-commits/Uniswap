import SwiftUI

@main
struct SandboxLabApp: App {
    var body: some Scene {
        WindowGroup { LabView() }
    }
}

struct LabView: View {
    @State private var result = LabResult(code: "READY")

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            #if LAB_WRITER
            Text("合成夹具写入").font(.title)
            Button("写入合成夹具") { perform(writeFixture) }
                .accessibilityIdentifier("write-fixture")
            Button("清理合成夹具") { perform(clearFixture) }
                .accessibilityIdentifier("clear-fixture")
            #elseif LAB_READER
            Text("授权共享读取").font(.title)
            Button("读取合成夹具") { perform(readFixture) }
                .accessibilityIdentifier("read-fixture")
            #elseif LAB_OUTSIDE
            Text("未授权访问验证").font(.title)
            Button("检查隔离") { perform(checkDenial) }
                .accessibilityIdentifier("check-denial")
            #else
            #error("Select exactly one lab role in the target configuration")
            #endif

            Text(result.code).accessibilityIdentifier("lab-status")
            if !result.marker.isEmpty {
                Text(result.marker).accessibilityIdentifier("fixture-marker")
            }
            if let status = result.keychainStatus {
                Text("OSStatus: \(status)").accessibilityIdentifier("keychain-status")
            }
        }
        .padding()
    }

    private func perform(_ action: (LabConfiguration) -> LabResult) {
        guard let configuration = LabConfiguration() else {
            result = LabResult(code: "CONFIG_REQUIRED")
            return
        }
        result = action(configuration)
    }
}

