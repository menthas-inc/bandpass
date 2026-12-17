import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// What is under way, what waits, what failed, what was bought lately and is not here, and what is on this Mac (AC-32).
struct DownloadsPane: View {
    private let store = DownloadStore.shared
    var body: some View {
        let lines = store.model.lines, going = lines.filter { $0.state != .done && $0.state != .failed && !$0.held }, held = lines.filter(\.held), failed = lines.filter { $0.state == .failed }
        let done = lines.filter { $0.state == .done && store.here[$0.key] != nil && store.rows[$0.key] != nil }.sorted { ($0.finishedAt ?? 0) > ($1.finishedAt ?? 0) }, fresh = store.fresh
        VStack(spacing: 0) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if lines.isEmpty && fresh.isEmpty { PanelEmpty(words: "No downloads") }
                    if !going.isEmpty { head("Downloading", "Stop all") { store.stopAll() }; ForEach(going, id: \.place) { Line(l: $0) } }
                    if !held.isEmpty { head("Waiting", "Start all") { store.startAll() }; ForEach(held, id: \.place) { Line(l: $0) } }
                    if !failed.isEmpty { head("Didn't download", nil) {}; ForEach(failed, id: \.place) { Line(l: $0) } }
                    if !fresh.isEmpty {
                        head("Bought lately, not on this Mac", nil) {}
                        ForEach(fresh, id: \.key) { r in
                            PanelRow(artId: r.artId, title: r.title, line: r.artist, to: .at(.album(type: r.type, id: r.itemId, band: r.bandId))) { DownloadMark(key: r.key, title: r.title) }
                        }
                    }
                    if !done.isEmpty { head("On this Mac", "Open folder") { store.showFolder() }; ForEach(done, id: \.place) { Line(l: $0) } }
                }
                .padding(12)
            }
            if fresh.count > 1 {
                DownloadMany(items: fresh.map { MacItem($0, AppModel.shared, origin: Origins.collection) }, big: true, main: true).frame(maxWidth: .infinity).padding(14)
                    .overlay(alignment: .top) { Rectangle().fill(Tide.outline).frame(height: 1) }
            }
        }
        .onAppear { store.check() }
    }
    private func head(_ title: String, _ action: String?, _ run: @escaping () -> Void) -> some View {
        HStack {
            Text(title).mac(.small).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let action { Button(action, action: run).buttonStyle(.plain).mac(.small).foregroundStyle(Tide.accent).pressable() }
        }
        .padding(.init(top: 14, leading: 6, bottom: 6, trailing: 6))
    }

    private struct Line: View {
        let l: DownloadLine
        private let store = DownloadStore.shared
        var body: some View {
            let r = store.rows[l.key], title = r?.title ?? "A purchase", part = store.part[l.id]
            PanelRow(artId: r?.artId ?? 0, title: title, line: l.words(part), to: r.map { .at(.album(type: $0.type, id: $0.itemId, band: $0.bandId)) }, part: l.state == .fetching ? part ?? 0 : nil) {
                switch l.state {
                case .done:
                    MacIcon(.folder, "Show \(title) in Finder") { store.show(l.key) }
                case .failed:
                    if l.failure == .folder { MacIcon(.folder, "Choose another folder") { store.choose() } }
                    MacIcon(.refresh, "Try again") { store.again(l.id) }
                    MacIcon(.close, "Remove \(title) from the list", size: 14) { store.clear(l.id) }
                case .unpacking: EmptyView()
                default:
                    if l.held { MacIcon(.download, "Download \(title)") { store.again(l.id) } } else { MacIcon(.close, "Stop \(title)", size: 14) { store.stop(l.id) } }
                }
            }
        }
    }
}

private extension DownloadLine {
    /// Told apart by where it stands too: a lazy list kept the old words of a line that moved to another part.
    var place: String { "\(state)/\(held)/\(id)" }
}

/// A row of the side panel: cover, name, a line, its controls, and how far it is.
private struct PanelRow<Controls: View>: View {
    let artId: Int64, title: String, line: String, to: Page?
    var part: Double?
    @ViewBuilder let controls: Controls
    var body: some View {
        HStack(spacing: 10) {
            Art(TrackRef.artUrl(artId, size: 16).flatMap(URL.init(string:)), radius: 7, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                if let to { MacLink(title, to: to) } else { Text(title).mac(.body).foregroundStyle(Tide.text).lineLimit(1) }
                Text(line).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(2)
                if let part { ProgressView(value: part).tint(Tide.accent).accessibilityHidden(true) }
            }
            Spacer(minLength: 0)
            controls
        }
        .padding(.horizontal, 6).padding(.vertical, 5).frame(minHeight: 50).accessibilityElement(children: .contain)
    }
}

/// The panel's button over the page, there while something is under way or waits to be started.
struct DownloadSwitch: View {
    private let nav = AppModel.shared.nav, store = DownloadStore.shared
    var body: some View {
        let on = nav.panel == .downloads, going = store.model.lines.filter { $0.state != .done && $0.state != .failed }.count
        if going == 0 { MacIcon(.download, "Downloads", on: on) { nav.panel = on ? nil : .downloads } }
        else { MacButton(going.formatted(), icon: .download, on: on) { nav.panel = on ? nil : .downloads }.accessibilityLabel("Downloads, \(going) under way") }
    }
}
