import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        Task { await ingest() }
    }

    private func ingest() async {
        defer { extensionContext?.completeRequest(returningItems: nil) }
        guard let item = extensionContext?.inputItems.first as? NSExtensionItem,
              let providers = item.attachments else { return }
        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.json.identifier) {
                await load(provider, type: UTType.json.identifier)
                return
            }
            if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                await load(provider, type: UTType.fileURL.identifier)
                return
            }
            if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                await load(provider, type: UTType.plainText.identifier)
                return
            }
        }
    }

    private func load(_ provider: NSItemProvider, type: String) async {
        do {
            let item = try await provider.loadItem(forTypeIdentifier: type)
            var text: String?
            var name = "authorized-backup.json"
            if let url = item as? URL {
                name = url.lastPathComponent
                text = try String(contentsOf: url, encoding: .utf8)
            } else if let data = item as? Data {
                text = String(data: data, encoding: .utf8)
            } else if let s = item as? String {
                text = s
            }
            guard let text else { return }
            _ = try BackupStaging.stage(keystoreText: text, fileName: name, source: "share")
        } catch {
            // Staging failures stay silent in the extension; the host app shows empty state.
        }
    }
}
