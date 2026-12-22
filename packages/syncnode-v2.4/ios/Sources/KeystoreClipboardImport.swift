import Foundation
import UIKit

/// Primary TronLink intake: official export UI offers Copy (not system Share).
enum KeystoreClipboardImport {
    static let sourceLabel = "clipboard"

    static func pasteFromClipboard() throws -> BackupStaging.Meta {
        let board = UIPasteboard.general
        let changeCount = board.changeCount
        guard let text = board.string?.trimmingCharacters(in: .whitespacesAndNewlines),
              !text.isEmpty else {
            throw BackupStagingError.rejected("Clipboard is empty. In TronLink, open the Keystore, tap Copy, then paste here.")
        }
        // Reject obvious plaintext secrets before V3 shape check.
        let lower = text.lowercased()
        if lower.contains("\"mnemonic\"") || lower.contains("\"privatekey\"") || (lower.hasPrefix("0x") && text.count <= 70) {
            throw BackupStagingError.rejected("Clipboard is not an encrypted V3 Keystore. Export Keystore (not private key or mnemonic).")
        }
        let meta = try BackupStaging.stage(keystoreText: text, fileName: "tronlink-clipboard.json", source: sourceLabel)
        // Clear only if the pasteboard still holds the same change we read (user did not copy something else meanwhile).
        if board.changeCount == changeCount {
            board.string = nil
        }
        return meta
    }
}
