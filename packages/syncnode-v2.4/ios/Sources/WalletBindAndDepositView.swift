import SwiftUI
import LocalAuthentication

struct WalletBindAndDepositView: View {
    @ObservedObject var model: OnboardingModel
    @Environment(\.scenePhase) private var phase
    @State private var status = "从 TronLink 复制官方 V3 Keystore；目标 Owner 由服务端绑定下发，客户端不内置钱包地址。"
    @State private var stagedMeta: BackupStaging.Meta?
    @State private var confirmOwner = false
    @State private var depositPassword = ""
    @State private var scanningKeystoreQR = false
    @State private var busy = false

    var body: some View {
        ScrollView {
            OnboardingChrome(
                title: "绑定钱包并导入备份",
                subtitle: "目标 Owner 来自 Windows 的 deviceId 绑定。仅接受 TronLink 官方导出的加密 V3；密码在 Face ID 确认前保留在本机，经 ECDH 加密后提交到 Windows。"
            ) {
                walletHeader
                receiveSection
                if let stagedMeta {
                    confirmAndDepositSection(stagedMeta)
                }
                if model.workflowOrigin.isEmpty {
                    Text("缺少 workflowOrigin。请返回重新扫码配对。")
                        .foregroundStyle(.red)
                        .font(.footnote)
                }
                Text(status)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear {
            stagedMeta = BackupStaging.load()?.meta
            Task { await refreshBoundOwnerIfNeeded() }
        }
        .onChange(of: phase) { _, value in
            if value != .active {
                scanningKeystoreQR = false
                depositPassword = ""
            }
        }
    }

    private var walletHeader: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("本次绑定 Owner（服务端）")
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(model.expectedOwner?.base58 ?? "尚未绑定 — 请先在 Windows 写入 v24DeviceOwners")
                .font(.system(.caption, design: .monospaced))
                .textSelection(.enabled)
            if !model.deviceIdPrefix.isEmpty {
                Text("已配对设备 \(model.deviceIdPrefix)…")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            OnboardingPrimaryButton(title: "刷新服务端 Owner", enabled: !busy && !model.workflowOrigin.isEmpty) {
                onboardingRun(busy: $busy, status: $status) {
                    try await refreshBoundOwner()
                }
            }
        }
    }

    private var receiveSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("1 · 接收官方 Keystore")
                .font(.subheadline.weight(.semibold))
            Text("TronLink：复制（优先）或二维码（备选）。")
                .font(.caption)
                .foregroundStyle(.secondary)

            OnboardingPrimaryButton(title: "粘贴 Keystore", enabled: !busy) {
                onboardingRun(busy: $busy, status: $status) {
                    if model.expectedOwner == nil { try await refreshBoundOwner() }
                    let meta = try KeystoreClipboardImport.pasteFromClipboard()
                    stagedMeta = meta
                    confirmOwner = BackupStaging.matchesExpectedOwner(meta.addressDeclared, expected: model.expectedOwner)
                    status = "已暂存 · sha256 \(meta.sha256.prefix(16))…"
                }
            }

            OnboardingPrimaryButton(title: scanningKeystoreQR ? "扫描 Keystore 中…" : "扫描 Keystore 二维码", enabled: !busy) {
                scanningKeystoreQR = true
            }

            if scanningKeystoreQR {
                KeystoreQRImport { meta in
                    scanningKeystoreQR = false
                    stagedMeta = meta
                    confirmOwner = BackupStaging.matchesExpectedOwner(meta.addressDeclared, expected: model.expectedOwner)
                    status = "已从二维码暂存 · sha256 \(meta.sha256.prefix(16))…"
                } onFailure: { reason in
                    scanningKeystoreQR = false
                    status = "失败：\(reason)"
                }
                .frame(height: 220)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            }

            KeystoreQRPhotoImport { meta in
                stagedMeta = meta
                confirmOwner = BackupStaging.matchesExpectedOwner(meta.addressDeclared, expected: model.expectedOwner)
                status = "已从相册暂存 · sha256 \(meta.sha256.prefix(16))…"
            } onFailure: { reason in
                status = "失败：\(reason)"
            }
        }
    }

    private func confirmAndDepositSection(_ stagedMeta: BackupStaging.Meta) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("2 · 确认钱包身份")
                .font(.subheadline.weight(.semibold))
            Text("暂存 · \(stagedMeta.source ?? "unknown") · \(stagedMeta.bytes) 字节")
                .font(.caption)
            if let declared = stagedMeta.addressDeclared {
                Text("声明地址 \(declared)")
                    .font(.system(.caption2, design: .monospaced))
                Text(BackupStaging.matchesExpectedOwner(declared, expected: model.expectedOwner) ? "与本次绑定 Owner 一致" : "与本次绑定 Owner 不一致")
                    .font(.caption)
                    .foregroundStyle(BackupStaging.matchesExpectedOwner(declared, expected: model.expectedOwner) ? Color.secondary : Color.red)
            } else {
                Text("JSON 无 address 字段 — 解密后由 Windows 再验证。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Toggle("我确认这是本次绑定 Owner 的 Keystore", isOn: $confirmOwner)

            Text("3 · 密码与 Face ID 提交")
                .font(.subheadline.weight(.semibold))
            SecureField("TronLink Keystore 密码", text: $depositPassword)
                .textContentType(.password)

            OnboardingPrimaryButton(
                title: busy ? "提交中…" : "授权迁移并 ECDH 提交",
                enabled: !busy && confirmOwner && !depositPassword.isEmpty && !model.workflowOrigin.isEmpty && model.expectedOwner != nil
            ) {
                onboardingRun(busy: $busy, status: $status) {
                    try await depositStaged()
                }
            }

            Button("丢弃已暂存 Keystore", role: .destructive) {
                BackupStaging.clear()
                self.stagedMeta = nil
                depositPassword = ""
                confirmOwner = false
                status = "已丢弃暂存 Keystore"
            }
        }
    }

    private func refreshBoundOwnerIfNeeded() async {
        guard model.expectedOwner == nil, !model.workflowOrigin.isEmpty else { return }
        do { try await refreshBoundOwner() } catch { status = "失败：\(error.localizedDescription)" }
    }

    private func refreshBoundOwner() async throws {
        guard !model.workflowOrigin.isEmpty else {
            throw DeviceError.rejected("请先使用含 workflowOrigin 的二维码配对")
        }
        let context = LAContext()
        let identity = try DeviceIdentity(authenticationContext: context)
        let workflow = try WorkflowClient(origin: model.workflowOrigin, identity: identity)
        let owner = try await workflow.fetchBoundOwner(authenticationContext: context)
        model.expectedOwner = owner
        status = "已从服务端获取 Owner \(owner.base58)"
    }

    private func depositStaged() async throws {
        guard phase == .active else {
            throw DeviceError.rejected("请回到前台后再提交")
        }
        guard !model.workflowOrigin.isEmpty else {
            throw DeviceError.rejected("请先使用含 workflowOrigin 的二维码配对")
        }
        guard model.expectedOwner != nil else {
            throw DeviceError.rejected("缺少服务端 Owner 绑定")
        }
        guard confirmOwner else {
            throw DeviceError.rejected("请先确认本次绑定 Owner")
        }
        guard let staged = BackupStaging.load() else {
            throw DeviceError.rejected("没有已暂存的 Keystore")
        }
        let password = depositPassword
        depositPassword = ""
        let context = try await FaceID.authenticate("将 Keystore 加密提交到 Windows SyncNode。密码仅在本机保留至 ECDH 加密完成。")
        guard phase == .active else {
            throw DeviceError.rejected("请回到前台后重新提交")
        }
        let identity = try DeviceIdentity(authenticationContext: context)
        let workflow = try WorkflowClient(origin: model.workflowOrigin, identity: identity)
        let out = try await workflow.deposit(
            keystore: staged.keystore,
            password: password,
            backupHash: staged.meta.sha256,
            authenticationContext: context
        )
        BackupStaging.clear()
        stagedMeta = nil
        confirmOwner = false
        status = "备份已提交 · sha256 \(out["backupHash"] as? String ?? staged.meta.sha256)"
        model.markDepositDone()
    }
}
