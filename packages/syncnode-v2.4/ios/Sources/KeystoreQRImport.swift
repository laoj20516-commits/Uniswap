import SwiftUI

/// Secondary TronLink intake: official Keystore QR payload is the full V3 JSON string (not a pairing QR).
struct KeystoreQRImport: View {
    let onStaged: (BackupStaging.Meta) -> Void
    let onFailure: (String) -> Void

    var body: some View {
        // Reuses camera capture only. Staging goes through BackupStaging.validateV3, which rejects pairing QR shapes.
        PairingScanner { text in
            do {
                if BackupStaging.isPairingQRPayload(text) {
                    throw BackupStagingError.rejected("Scanned SyncNode pairing QR. Use Paste or the TronLink Keystore QR instead.")
                }
                let meta = try BackupStaging.stage(
                    keystoreText: text,
                    fileName: "tronlink-qr.json",
                    source: "qr"
                )
                onStaged(meta)
            } catch BackupStagingError.rejected(let reason) {
                onFailure(reason)
            } catch {
                onFailure(error.localizedDescription)
            }
        } onFailure: { reason in
            onFailure(reason)
        }
    }
}
