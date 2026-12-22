import SwiftUI

struct WelcomeView: View {
    @ObservedObject var model: OnboardingModel

    var body: some View {
        OnboardingChrome(
            title: "欢迎使用 SyncNode",
            subtitle: "安全连接您的钱包，完成设备注册和授权迁移。"
        ) {
            Text("首次注册 · 设备配对 · 钱包绑定")
                .font(.subheadline)
                .foregroundStyle(.secondary)

            OnboardingPrimaryButton(title: "开始使用 SyncNode") {
                model.advance(to: .permissions)
            }
        }
    }
}
