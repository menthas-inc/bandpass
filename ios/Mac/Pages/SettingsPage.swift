import AppKit
import BPData
import BPHost
import BPLogic
import BPModel
import BPSync
import BPTheme
import BPUI
import SwiftUI
import UniformTypeIdentifiers

/// What the phone's Settings has that a Mac can do (039 AC-46b, AC-50, AC-51).
struct SettingsPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared
    @State private var pacing: PacingRow?
    @State private var note: String?
    @State private var waiting = 0
    @State private var token = ""
    @State private var keys = true

    var body: some View {
        let g = app.g, state = app.connected, now = nowMs()
        MacScroll(tab: tab, ready: true) {
            MacHead(title: "Settings") { EmptyView() } trailing: { EmptyView() }
        } tools: {
            EmptyView()
        } content: {
            VStack(alignment: .leading, spacing: 0) {
                if state != nil {
                    row("Radio albums start on", nil) { MacSegments(items: RadioStart.allCases.map { (value: $0, title: $0.label, icon: TideIcon.Name?.none) }, selection: app.radioStart) { r in Task { await g.settings.radioStart(r) } } }
                }
                row("Download in", nil) {
                    MacFlow(gap: 6) { ForEach(Downloads.formats, id: \.key) { f in MacChip(f.name, on: f.key == DownloadStore.shared.format) { DownloadStore.shared.choose(format: f.key) } } }.frame(maxWidth: 400)
                }
                row("Downloads folder", DownloadStore.shared.folder.pathComponents.suffix(2).joined(separator: " / ")) { MacButton("Change") { DownloadStore.shared.choose() } }
                row("Media keys", nil) { Toggle("Media keys", isOn: Binding { keys } set: { on in keys = on; Task { await g.settings.mediaKeys(on) } }).labelsHidden().toggleStyle(.switch).tint(Tide.accent) }
                if g.sync.hasServer {
                    row("Bandpass server", note ?? HeardSync.statusLine(state, waiting: waiting, now: now, online: app.online)) {
                        if state != nil { MacButton("Disconnect") { app.disconnect(); note = nil; token = "" } }
                    }
                    if state == nil || state?.error == SyncState.refused || state?.error == SyncState.other {
                        row("Token", nil) {
                            SecureField("", text: $token, prompt: Text("Paste your token").foregroundStyle(Tide.textMuted)).textFieldStyle(.plain).mac(.body).frame(width: 240)
                                .padding(.horizontal, 10).frame(height: 34).background(Tide.surface2, in: RoundedRectangle(cornerRadius: 9, style: .continuous)).textContentType(.none).autocorrectionDisabled()
                                .accessibilityLabel("Paste your token").onSubmit { connect() }
                            MacButton("Connect", main: true) { connect() }.disabled(token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                    }
                    if state != nil {
                        row("Use with my other devices", nil) {
                            Toggle("Use with my other devices", isOn: Binding { app.devices } set: { on in Task { await g.settings.devices(on) } }).labelsHidden().toggleStyle(.switch).tint(Tide.accent)
                        }
                    }
                }
                row("Playlists", nil) { HStack(spacing: 8) { MacButton("Export") { export() }; MacButton("Import") { importFile() } } }
                row("Calls to Bandcamp", pacingLine(now)) { MacButton("Reset") { Task { await g.pacer.reset(); app.feedStatus = .ready } } }
                row("Bandcamp account", "Logged in") { MacButton("Log out") { logOut() } }
                row("Version", Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") { EmptyView() }
            }
            .frame(maxWidth: 720, alignment: .leading)
        }
        .names(.at(.settings), "Settings")
        .reads(0, { await g.db.pacing.flow() }) { pacing = $0 }
        .reads("keys", { await g.settings.mediaKeys() }) { keys = $0 }
        .task(id: state) { if let s = state { waiting = await g.db.play.heardSince(s.pushedAt - 1000).count + g.negatives.pending() } else { waiting = 0 } }
        .onDisappear { token = "" }
    }

    private func row<C: View>(_ title: String, _ note: String?, @ViewBuilder _ control: () -> C) -> some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).mac(.body).foregroundStyle(Tide.text)
                if let note, !note.isEmpty { Text(note).mac(.small).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.updatesFrequently) }
            }
            Spacer(minLength: 14)
            control()
        }
        .padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .overlay(alignment: .top) { Rectangle().fill(Tide.outline).frame(height: 1) }
        .accessibilityElement(children: .contain)
    }

    private func pacingLine(_ now: Int64) -> String {
        var s = "\((pacing?.hourCount ?? 0).formatted()) this hour of 2,000 · \((pacing?.dayCount ?? 0).formatted()) today of 5,000"
        if let until = pacing?.pausedUntil, until > now { s += " · paused until \(Date(timeIntervalSince1970: Double(until) / 1000).formatted(date: .omitted, time: .shortened))" }
        return s
    }

    /// The token goes up once and is cleared; it is never shown, kept or logged here.
    private func connect() {
        let t = token.trimmingCharacters(in: .whitespacesAndNewlines), g = app.g
        if t.isEmpty { return }
        token = ""; note = "Checking that token"
        Task {
            switch await g.sync.connect(t) {
            case .refused: note = "That token was not accepted. Check it and paste it again."
            case .unreachable: note = "Cannot reach the server. The token was not saved."
            default: note = nil
            }
        }
    }

    private func logOut() {
        let a = NSAlert(); a.messageText = "Log out of Bandcamp?"; a.informativeText = "Your tabs and their queues close. Playlists and settings stay."
        a.addButton(withTitle: "Log out"); a.addButton(withTitle: "Cancel")
        if a.runModal() == .alertFirstButtonReturn { app.nav.logOut() }
    }

    private func export() {
        let g = app.g
        if (app.playlists ?? []).isEmpty { app.say("No playlists to export yet"); return }
        Task {
            let text = await g.playlists.export()
            let panel = NSSavePanel(); panel.nameFieldStringValue = "bandpass-playlists.json"; panel.allowedContentTypes = [.json]
            guard panel.runModal() == .OK, let url = panel.url else { return }
            do { try Data(text.utf8).write(to: url, options: .atomic); app.say("Playlists exported") } catch { app.say("Couldn't save the file") }
        }
    }

    private func importFile() {
        let g = app.g
        let panel = NSOpenPanel(); panel.allowedContentTypes = [.json, .plainText]; panel.allowsMultipleSelection = false
        guard panel.runModal() == .OK, let url = panel.url else { return }
        Task {
            guard let text = await offMain({ Self.read(url) }) else { app.say("Couldn't read that file"); return }
            switch await g.playlists.import(text) {
            case nil: app.say("That file has no playlists")
            case 0: app.say("Those playlists are already here")
            case 1: app.say("Imported 1 playlist")
            case let n?: app.say("Imported \(n) playlists")
            }
        }
    }
    /// At most a byte past what the import takes, so a huge file is refused there and never held whole.
    nonisolated private static func read(_ url: URL) -> String? {
        let open = url.startAccessingSecurityScopedResource()
        defer { if open { url.stopAccessingSecurityScopedResource() } }
        guard let f = try? FileHandle(forReadingFrom: url), let d = try? f.read(upToCount: 8_000_001) else { return nil }
        return String(decoding: d, as: UTF8.self)
    }
}
