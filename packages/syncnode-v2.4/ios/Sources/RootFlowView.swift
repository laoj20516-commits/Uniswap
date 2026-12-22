import SwiftUI

struct RootFlowView: View {
    @StateObject private var model = OnboardingModel()

    var body: some View {
        Group {
            switch model.step {
            case .welcome:
                WelcomeView(model: model)
            case .permissions:
                PermissionsView(model: model)
            case .pair:
                PairingOnboardingView(model: model)
            case .bindAndDeposit:
                WalletBindAndDepositView(model: model)
            case .awaitInit, .ready:
                AwaitInitializationView(model: model)
            }
        }
        .onAppear { model.resumeIfNeeded() }
    }
}
