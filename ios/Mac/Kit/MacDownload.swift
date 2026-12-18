import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

// Downloading as a page, a cover, a row, a menu, the player and Settings draw it (AC-30, AC-31, AC-36).

/// Download with the format and about how big, and an arrow with the other formats. One record that is here or on its way says so instead.
struct DownloadMany: View {
    let items: [MacItem]
    var big = false, main = false
    var then: () -> Void = {}
    @State private var open = false
    private let store = DownloadStore.shared
    var body: some View {
        let keys = items.map(\.key).filter(store.can), one = keys.count == 1 ? keys[0] : nil
        if let one, store.busy(one), let l = store.line(one) {
            MacButton(l.held ? "Waiting" : l.state == .fetching ? "\(Int((store.part[l.id] ?? 0) * 100)) %" : l.words(nil), icon: .download, on: true, big: big) { AppModel.shared.nav.panel = .downloads }
        } else if let one, store.here[one] != nil {
            MacButton("Show in Finder", icon: .folder, on: true, big: big) { store.show(one) }
        } else if !keys.isEmpty {
            let size = store.bytes(keys, store.format).map(Downloads.size)
            HStack(spacing: 2) {
                MacButton([one == nil && keys.count == items.count ? "Download all" : "Download", [Downloads.name(store.format), size].compactMap { $0 }.joined(separator: " · ")].joined(separator: " "), icon: .download, main: main, big: big) { store.download(keys); then() }
                Button { open = true } label: { TideIcon(.collapse, size: 14).foregroundStyle(main ? Tide.onAccent : Tide.text).frame(width: big ? 38 : 30, height: big ? 44 : 34).background(main ? Tide.accent : Tide.surface2, in: Capsule()).contentShape(Capsule()) }
                    .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel("Other formats").help("Other formats")
                    .popover(isPresented: $open, arrowEdge: .bottom) { FormatList(keys: keys) { open = false; then() } }
            }
            .fixedSize()
        }
    }
}

/// The formats with their sizes; a press downloads in that one. One record's real sizes are read when the list opens.
private struct FormatList: View {
    let keys: [String], done: () -> Void
    private let store = DownloadStore.shared
    var body: some View {
        let real = keys.count == 1 ? store.sizes[keys[0]] : nil
        VStack(spacing: 0) {
            ForEach(Downloads.formats.filter { real == nil || real?[$0.key] != nil }, id: \.key) { f in
                FormatRow(name: f.name, size: store.bytes(keys, f.key).map(Downloads.size) ?? "", chosen: f.key == store.format) { store.download(keys, as: f.key); done() }
            }
        }
        .padding(8).frame(width: 220)
        .task { if keys.count == 1 { await store.look(keys[0]) } }
    }
}
private struct FormatRow: View {
    let name: String, size: String, chosen: Bool, run: () -> Void
    @State private var over = false
    var body: some View {
        Button(action: run) {
            HStack { Text(name).mac(.body).foregroundStyle(chosen ? Tide.accent : Tide.text); Spacer(minLength: 12); Text(size).mac(.number).foregroundStyle(Tide.textMuted) }
                .padding(.horizontal, 10).frame(height: 34).background(over ? Tide.surface2 : .clear, in: RoundedRectangle(cornerRadius: 8, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(.link).onHover { over = $0 }.accessibilityLabel("Download in \(name), \(size)")
    }
}

/// The one icon for a purchase: download it, how far it is, or where it is.
struct DownloadMark: View {
    let key: String, title: String
    /// Over a cover it is round; in a row and the player it is plain.
    var round = false, shown = true
    /// The plain icon's size: the player's is larger.
    var size: CGFloat = 18
    private let store = DownloadStore.shared
    var body: some View {
        if store.can(key) {
            if store.busy(key), let l = store.line(key) {
                Button { AppModel.shared.nav.panel = .downloads } label: {
                    Text(l.state == .fetching ? "\(Int((store.part[l.id] ?? 0) * 100))" : "…").mac(.number).foregroundStyle(Tide.accent).frame(width: 30, height: 30).background(round ? Tide.mapBase.opacity(0.82) : .clear, in: Circle())
                }
                .buttonStyle(.plain).pressable().accessibilityLabel("\(title), \(l.words(store.part[l.id]))").help(l.words(store.part[l.id]))
            } else if store.here[key] != nil { icon(.folder, "Show \(title) in Finder", on: true) { store.show(key) } }
            else { icon(.download, ["Download \(title)", Downloads.name(store.format), store.bytes(key, store.format).map(Downloads.size)].compactMap { $0 }.joined(separator: ", "), on: false) { store.download([key]) } }
        }
    }
    /// What is on this Mac is marked at rest too.
    @ViewBuilder private func icon(_ i: TideIcon.Name, _ label: String, on: Bool, _ run: @escaping () -> Void) -> some View {
        if round { MacFab(icon: i, label: label, size: 30, main: false, shown: shown || on, action: run) } else { MacIcon(i, label, size: size, on: on, action: run).quiet(shown || on) }
    }
}

/// A purchase's entries in its menu.
struct DownloadMenu: View {
    let key: String
    private let store = DownloadStore.shared
    var body: some View {
        if store.can(key), !store.busy(key) {
            if store.here[key] != nil { Button("Show in Finder") { store.show(key) } }
            else { Button([Downloads.name(store.format), store.bytes(key, store.format).map(Downloads.size)].compactMap { $0 }.reduce("Download") { $0 + " " + $1 }) { store.download([key]) } }
            Menu("Download as") { ForEach(Downloads.formats, id: \.key) { f in Button([f.name, store.bytes(key, f.key).map(Downloads.size)].compactMap { $0 }.joined(separator: ", ")) { store.download([key], as: f.key) } } }
        }
    }
}

/// The player's: the record that plays, or its track where that alone was bought.
struct DownloadPlaying: View {
    let ref: TrackRef
    var body: some View {
        let keys = [ref.releaseKey, "t\(ref.trackId)", "a\(ref.albumId)"]
        if let key = keys.first(where: DownloadStore.shared.can) { DownloadMark(key: key, title: ref.title, size: 24) }
    }
}
