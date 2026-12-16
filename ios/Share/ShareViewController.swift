import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Share to Bandpass: the shared link, and what to do with it. Open finds its page in the app; More like this asks for its list. iOS cannot hand a tapped
/// bandcamp.com link to the app, so Open stands in for that here.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .dark
        Task { [weak self] in
            guard let self else { return }
            let text = await shared()
            let host = UIHostingController(rootView: ShareChoice(found: text != nil, pick: { [weak self] ask in if let text { self?.send(text, ask) } }, close: { [weak self] in self?.finish() }))
            addChild(host); host.view.frame = view.bounds; host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(host.view); host.didMove(toParent: self)
        }
    }

    /// The first link, else the first text. Read, never followed.
    private func shared() async -> String? {
        let all = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for p in all where p.hasItemConformingToTypeIdentifier(UTType.url.identifier) { if let u = try? await p.loadItem(forTypeIdentifier: UTType.url.identifier) as? URL, !u.isFileURL { return u.absoluteString } }
        for p in all where p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) { if let t = try? await p.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String { return t } }
        return nil
    }

    private func send(_ text: String, _ ask: Handoff.Ask) {
        Handoff.put(text, ask)
        // An extension has no direct way to open its app; if iOS refuses this one, the app picks the link up the next time it is opened.
        var r: UIResponder? = self
        while let next = r { if let app = next as? UIApplication { app.open(URL(string: "bandpass://shared")!, options: [:], completionHandler: nil); break }; r = next.next }
        finish()
    }
    private func finish() { extensionContext?.completeRequest(returningItems: nil) }
}

private struct ShareChoice: View {
    let found: Bool, pick: (Handoff.Ask) -> Void, close: () -> Void
    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                if found {
                    row("Open", "arrow.up.forward.app") { pick(.open) }
                    row("More like this", "sparkles") { pick(.like) }
                } else { Text("Nothing here that Bandpass can open.").foregroundStyle(.secondary).padding(.top, 24) }
                Spacer()
            }
            .padding(16)
            .navigationTitle("Bandpass").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(role: .cancel, action: close) } }
        }
        .presentationDetents([.medium])
    }
    private func row(_ name: String, _ icon: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) { Label(name, systemImage: icon).font(.body.weight(.medium)).frame(maxWidth: .infinity, minHeight: 52) }.buttonStyle(.glass)
    }
}
