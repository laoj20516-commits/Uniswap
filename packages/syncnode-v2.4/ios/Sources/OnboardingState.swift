import Foundation
import SwiftUI

/// Persistent first-run steps for a user who has never used SyncNodeDevice.
enum OnboardingStep: String, CaseIterable {
    case welcome
    case permissions
    case pair
    case bindAndDeposit
    case awaitInit
    case ready
}

enum OnboardingStorage {
    static let stepKey = "onboardingStep"
    static let deviceIdKey = "pairedDeviceIdPrefix"
    static let originKey = "relayOrigin"
    static let workflowKey = "workflowOrigin"
}

@MainActor
final class OnboardingModel: ObservableObject {
    @Published var step: OnboardingStep {
        didSet { UserDefaults.standard.set(step.rawValue, forKey: OnboardingStorage.stepKey) }
    }
    @Published var origin: String {
        didSet { UserDefaults.standard.set(origin, forKey: OnboardingStorage.originKey) }
    }
    @Published var workflowOrigin: String {
        didSet { UserDefaults.standard.set(workflowOrigin, forKey: OnboardingStorage.workflowKey) }
    }
    @Published var deviceIdPrefix: String {
        didSet { UserDefaults.standard.set(deviceIdPrefix, forKey: OnboardingStorage.deviceIdKey) }
    }
    /// Filled from authenticated `/api/owner-backup/target` — never a built-in wallet constant.
    @Published var expectedOwner: BackupStaging.ExpectedOwner?

    init() {
        let defaults = UserDefaults.standard
        let raw = defaults.string(forKey: OnboardingStorage.stepKey) ?? OnboardingStep.welcome.rawValue
        step = OnboardingStep(rawValue: raw) ?? .welcome
        origin = defaults.string(forKey: OnboardingStorage.originKey) ?? ""
        workflowOrigin = defaults.string(forKey: OnboardingStorage.workflowKey) ?? ""
        deviceIdPrefix = defaults.string(forKey: OnboardingStorage.deviceIdKey) ?? ""
    }

    /// Resume after reopen: skip welcome/pair if already registered.
    func resumeIfNeeded() {
        guard !origin.isEmpty else { return }
        switch step {
        case .welcome, .permissions, .pair:
            step = .bindAndDeposit
        case .bindAndDeposit, .awaitInit, .ready:
            break
        }
    }

    func advance(to next: OnboardingStep) {
        step = next
    }

    func markPaired(deviceId: String, origin: String, workflowOrigin: String) {
        self.origin = origin
        self.workflowOrigin = workflowOrigin
        self.deviceIdPrefix = String(deviceId.prefix(16))
        step = .bindAndDeposit
    }

    func markDepositDone() {
        step = .awaitInit
    }

    func markReady() {
        step = .ready
    }
}
