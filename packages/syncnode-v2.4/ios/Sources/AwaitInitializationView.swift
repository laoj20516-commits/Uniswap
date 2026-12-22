import SwiftUI
import UIKit

struct AwaitInitializationView: View {
    @ObservedObject var model: OnboardingModel
    @Environment(\.scenePhase) private var phase
    @State private var status = "请在 Windows 浏览器打开 /workflow/，发起 InitializeOnly。然后在本机拉取并批准计划。"
    @State private var planText = ""
    @State private var pending: [String: Any]?
    @State private var client: RelayClient?
    @State private var reviewed = false
    @State private var busy = false
    @State private var showAdvanced = false

    private var isMigration: Bool {
        (pending?["plan"] as? [String: Any])?["purpose"] as? String
            == "SyncNode.V25.OwnerKeyMigration.InitializeOnly"
    }

    var body: some View {
        ScrollView {
            OnboardingChrome(
                title: model.step == .ready ? "首次初始化完成" : "首次 Owner 初始化",
                subtitle: model.step == .ready
                    ? "Owner KeyVault READY。本阶段不广播交易。"
                    : "Windows 完成 V3 解密、地址验证与本地 Vault 加密保存。本机仅批准 InitializeOnly，不签署权限交易。"
            ) {
                if model.step == .ready {
                    Label("Owner KeyVault READY", systemImage: "checkmark.shield.fill")
                        .font(.headline)
                    Text("交易签名数量：0 · 广播数量：0")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                } else {
                    Text("流程：Windows `/workflow/` → 本机拉取计划 → Face ID 批准 → Vault READY")
                        .font(.footnote)
                        .foregroundStyle(.secondary)

                    OnboardingPrimaryButton(title: busy ? "拉取中…" : "拉取授权计划", enabled: !busy) {
                        onboardingRun(busy: $busy, status: $status) {
                            try await fetchPlan()
                        }
                    }

                    if !planText.isEmpty {
                        ScrollView {
                            Text(planText)
                                .font(.system(.caption2, design: .monospaced))
                                .textSelection(.enabled)
                        }
                        .frame(minHeight: 160)
                        .padding(8)
                        .background(Color(.secondarySystemBackground))
                        .clipShape(RoundedRectangle(cornerRadius: 8))

                        Toggle(
                            isMigration
                                ? "我明确授权仅进行首次密钥托管；不签署任何交易"
                                : "我批准此计划中的会话登录、Owner 批准与 Owner 交易",
                            isOn: $reviewed
                        )

                        OnboardingPrimaryButton(
                            title: busy ? "提交中…" : "批准确切设备计划",
                            enabled: !busy && reviewed && pending != nil
                        ) {
                            onboardingRun(busy: $busy, status: $status) {
                                guard reviewed, let c = client, let p = pending, phase == .active else {
                                    throw DeviceError.rejected("请在前台审阅计划后再批准")
                                }
                                try await c.approve(p)
                                pending = nil
                                reviewed = false
                                status = "DeviceApproval 已接受。请在 Windows 确认 Vault READY。"
                                model.markReady()
                            }
                        }
                    }

                    OnboardingPrimaryButton(title: "Windows 已显示 READY — 标记完成", enabled: !busy) {
                        model.markReady()
                        status = "已标记 Owner KeyVault READY（本机确认）"
                    }
                }

                Text(status)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)

                DisclosureGroup("高级 / 调试入口", isExpanded: $showAdvanced) {
                    Text("中继 \(model.origin)")
                        .font(.system(.caption2, design: .monospaced))
                    Text("Deposit \(model.workflowOrigin)")
                        .font(.system(.caption2, design: .monospaced))
                    Text("设备 \(model.deviceIdPrefix)…")
                        .font(.system(.caption2, design: .monospaced))
                }
                .font(.caption)
            }
        }
        .onChange(of: phase) { _, value in
            if value != .active {
                reviewed = false
                pending = nil
            }
        }
    }

    private func fetchPlan() async throws {
        guard phase == .active else {
            throw DeviceError.rejected("请回到前台后再拉取计划")
        }
        guard !model.origin.isEmpty else {
            throw DeviceError.rejected("请先完成扫码注册")
        }
        let context = try await FaceID.authenticate("使用设备密钥拉取待批准计划。")
        let relay: RelayClient
        if let client {
            relay = client
        } else {
            relay = try RelayClient(origin: model.origin)
        }
        client = relay
        pending = try await relay.pending(authenticationContext: context)
        reviewed = false
        if let pending {
            planText = String(data: try canonicalJSON(pending), encoding: .utf8) ?? ""
            status = reviewStatus(pending)
        } else {
            planText = ""
            status = "暂无待批准的 DeviceApproval。请先在 Windows 发起 InitializeOnly。"
        }
    }

    private func reviewStatus(_ request: [String: Any]) -> String {
        if (request["plan"] as? [String: Any])?["purpose"] as? String
            == "SyncNode.V25.OwnerKeyMigration.InitializeOnly"
        {
            return "首次密钥托管初始化。请核对钱包 A、备份哈希、接收服务器、有效期与完整上下文。此步不批准 Owner 交易或广播。"
        }
        return "请完整审阅计划。广播需另行批准。"
    }
}
