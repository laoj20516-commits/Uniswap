import SwiftUI

/// Shared chrome for first-run screens: one job per screen, Chinese-first copy.
struct OnboardingChrome<Content: View>: View {
    let title: String
    let subtitle: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 8) {
                Text(title)
                    .font(.largeTitle.weight(.bold))
                Text(subtitle)
                    .font(.body)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            // Explicit VStack avoids SwiftUI picking Group's TableRowBuilder overload.
            VStack(alignment: .leading, spacing: 16) {
                content()
            }
            Spacer(minLength: 0)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

struct OnboardingPrimaryButton: View {
    let title: String
    var enabled: Bool = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.headline)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
        }
        .buttonStyle(.borderedProminent)
        .disabled(!enabled)
    }
}

@MainActor
func onboardingRun(
    busy: Binding<Bool>,
    status: Binding<String>,
    _ action: @escaping @MainActor () async throws -> Void
) {
    busy.wrappedValue = true
    Task { @MainActor in
        defer { busy.wrappedValue = false }
        do { try await action() }
        catch DeviceError.rejected(let reason) { status.wrappedValue = "失败：\(reason)" }
        catch BackupStagingError.rejected(let reason) { status.wrappedValue = "失败：\(reason)" }
        catch { status.wrappedValue = "失败：\(error.localizedDescription)" }
    }
}
