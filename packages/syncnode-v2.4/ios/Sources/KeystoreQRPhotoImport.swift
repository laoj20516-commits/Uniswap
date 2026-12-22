import SwiftUI
import PhotosUI
import Vision
import UIKit

/// Same-device backup: TronLink shows Keystore QR → user screenshots/saves → SyncNodeDevice imports from Photos.
struct KeystoreQRPhotoImport: View {
    let onStaged: (BackupStaging.Meta) -> Void
    let onFailure: (String) -> Void
    @State private var item: PhotosPickerItem?

    var body: some View {
        PhotosPicker(selection: $item, matching: .images, photoLibrary: .shared()) {
            Text("Import Keystore QR from Photos")
        }
        .onChange(of: item) { _, newItem in
            guard let newItem else { return }
            Task { await load(newItem) }
        }
    }

    private func load(_ item: PhotosPickerItem) async {
        do {
            guard let data = try await item.loadTransferable(type: Data.self),
                  let image = UIImage(data: data),
                  let cgImage = image.cgImage else {
                throw BackupStagingError.rejected("Could not read the selected photo")
            }
            let text = try await decodeQR(cgImage)
            if BackupStaging.isPairingQRPayload(text) {
                throw BackupStagingError.rejected("Photo contains a SyncNode pairing QR, not a TronLink Keystore")
            }
            let meta = try BackupStaging.stage(keystoreText: text, fileName: "tronlink-qr-photo.json", source: "qr-photo")
            await MainActor.run { onStaged(meta) }
        } catch BackupStagingError.rejected(let reason) {
            await MainActor.run { onFailure(reason) }
        } catch {
            await MainActor.run { onFailure(error.localizedDescription) }
        }
    }

    private func decodeQR(_ cgImage: CGImage) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            let request = VNDetectBarcodesRequest { request, error in
                if let error {
                    continuation.resume(throwing: BackupStagingError.rejected(error.localizedDescription))
                    return
                }
                let payloads = (request.results as? [VNBarcodeObservation])?
                    .compactMap(\.payloadStringValue) ?? []
                guard let text = payloads.first, !text.isEmpty else {
                    continuation.resume(throwing: BackupStagingError.rejected("No QR code found in the photo"))
                    return
                }
                continuation.resume(returning: text)
            }
            request.symbologies = [.qr]
            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
            do { try handler.perform([request]) }
            catch { continuation.resume(throwing: BackupStagingError.rejected(error.localizedDescription)) }
        }
    }
}
