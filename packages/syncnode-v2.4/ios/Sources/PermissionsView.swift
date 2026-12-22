import SwiftUI
import AVFoundation
import LocalAuthentication

struct PermissionsView: View {
    @ObservedObject var model: OnboardingModel
    @State private var status = "需要相机扫描配对二维码，以及 Face ID 保护设备密钥。"
    @State private var cameraOK = false
    @State private var faceIDOK = false
    @State private var busy = false

    var body: some View {
        OnboardingChrome(
            title: "设备安全环境",
            subtitle: "首次使用前检查相机与 Face ID。此步不会创建设备密钥；密钥在注册时由 Face ID 保护写入 Secure Enclave。"
        ) {
            VStack(alignment: .leading, spacing: 12) {
                Label(cameraOK ? "相机可用" : "相机未就绪", systemImage: cameraOK ? "checkmark.circle.fill" : "camera")
                Label(faceIDOK ? "Face ID 可用" : "Face ID 未就绪", systemImage: faceIDOK ? "checkmark.circle.fill" : "faceid")
            }
            .font(.body)

            Text(status)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

            OnboardingPrimaryButton(title: busy ? "检查中…" : "检查权限并继续", enabled: !busy) {
                onboardingRun(busy: $busy, status: $status) {
                    try await checkAndContinue()
                }
            }

            if cameraOK && faceIDOK {
                OnboardingPrimaryButton(title: "进入二维码配对") {
                    model.advance(to: .pair)
                }
            }
        }
        .onAppear {
            refreshFaceID()
        }
    }

    private func refreshFaceID() {
        let context = LAContext()
        var error: NSError?
        faceIDOK = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
            && context.biometryType == .faceID
        if !faceIDOK {
            status = "需要支持 Face ID 的实体 iPhone。模拟器或未录入面容无法完成注册。"
        }
    }

    private func checkAndContinue() async throws {
        refreshFaceID()
        guard faceIDOK else {
            throw DeviceError.rejected("Face ID 不可用")
        }
        let granted = await requestCamera()
        cameraOK = granted
        guard granted else {
            throw DeviceError.rejected("请在系统设置中允许 SyncNodeDevice 使用相机")
        }
        status = "权限就绪。下一步扫描 Windows 上的配对二维码。"
        model.advance(to: .pair)
    }

    private func requestCamera() async -> Bool {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            return true
        case .notDetermined:
            return await withCheckedContinuation { cont in
                AVCaptureDevice.requestAccess(for: .video) { cont.resume(returning: $0) }
            }
        default:
            return false
        }
    }
}
