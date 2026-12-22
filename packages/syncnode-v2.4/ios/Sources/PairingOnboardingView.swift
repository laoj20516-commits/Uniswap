import SwiftUI

struct PairingOnboardingView: View {
    @ObservedObject var model: OnboardingModel
    @Environment(\.scenePhase) private var phase
    @State private var scanning = false
    @State private var scanned: PairingQR?
    @State private var status = "请扫描 Windows 电脑上显示的 SyncNode 配对二维码。Safari 无法完成本机注册。"
    @State private var busy = false

    var body: some View {
        OnboardingChrome(
            title: "设备配对",
            subtitle: "通过现有 V2.4 HTTPS 中继注册本机。请核对中继地址后再使用 Face ID。"
        ) {
            if scanning {
                PairingScanner { text in
                    scanning = false
                    do {
                        scanned = try PairingQR.parse(text)
                        status = "已识别二维码。请核对地址后注册。"
                    } catch {
                        scanned = nil
                        status = "失败：无法识别的配对二维码"
                    }
                } onFailure: { reason in
                    scanning = false
                    status = "失败：\(reason)"
                }
                .frame(height: 260)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }

            OnboardingPrimaryButton(title: scanning ? "扫描中…" : "扫描配对二维码", enabled: !busy) {
                scanning = true
                scanned = nil
            }

            if let scanned {
                VStack(alignment: .leading, spacing: 6) {
                    Text("中继 origin")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(scanned.origin)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                    if let workflow = scanned.workflowOrigin {
                        Text("Deposit workflowOrigin")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text(workflow)
                            .font(.system(.caption, design: .monospaced))
                            .textSelection(.enabled)
                    } else {
                        Text("此二维码缺少 workflowOrigin，完成配对后无法提交备份。")
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }

                OnboardingPrimaryButton(
                    title: busy ? "注册中…" : "使用 Face ID 注册本机",
                    enabled: !busy && scanned.workflowOrigin != nil
                ) {
                    onboardingRun(busy: $busy, status: $status) {
                        try await register(scanned)
                    }
                }
            }

            Text(status)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .onChange(of: phase) { _, value in
            if value != .active {
                scanning = false
            }
        }
    }

    private func register(_ qr: PairingQR) async throws {
        guard phase == .active else {
            throw DeviceError.rejected("请回到前台后再次扫码")
        }
        guard let workflow = qr.workflowOrigin, !workflow.isEmpty else {
            throw DeviceError.rejected("配对二维码必须包含 workflowOrigin")
        }
        let context = try await FaceID.authenticate("注册本 iPhone。Face ID 保护用于登记的设备密钥。")
        guard phase == .active else {
            throw DeviceError.rejected("请回到前台后再次注册")
        }
        let relay = try RelayClient(origin: qr.origin)
        let deviceId = try await relay.pair(code: qr.code, authenticationContext: context)
        model.markPaired(deviceId: deviceId, origin: qr.origin, workflowOrigin: workflow)
        status = "已配对：\(String(deviceId.prefix(16)))…"
    }
}
