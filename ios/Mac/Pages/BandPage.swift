import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// An artist or a label (039 AC-15): the phone's BandPage press for press, its releases in the Mac's grid or table.
struct BandPage: View {
    let tab: TabState, id: Int64
    private let app = AppModel.shared, p = Playing.shared
    @State private var l = ListHold<BandItem>()
    @State private var band: Band?
    @State private var label: String?

    private func load() async {
        let g = app.g
        l.status = .loading
        guard let read = try? await g.bands.band(g.press, id) else { return }
        band = read.band ?? band
        l.status = read.failure.map { app.status($0) } ?? .ready
        // The artist's line names the label of its newest release: one release read, kept in the release cache.
        if let b = read.band, b.kind == .artist, let r = b.releases.first { label = await Tracks.releaseOf(g.releases, r.type, r.id, r.bandId)?.label }
    }

    var body: some View {
        let origin = l.sel.order == .taste ? Origins.taste(Origins.band) : Origins.band
        let r = MacRanked(tab: tab, l: l, rows: (band?.releases ?? []).map(BandItem.init), position: "Newest first", list: .artist, filters: [.unheard, .albums, .notOwned], dated: true) { var i = MacItem($0, app); i.origin = origin; return i }
        let items = r.items, byKey = Dictionary((band?.releases ?? []).map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
        MacScroll(tab: tab, ready: r.ready) {
            if let b = band { hero(b, items.compactMap { byKey[$0.key] }, origin) }
        } tools: {
            if band != nil { r.tools(shown: items.count, reading: l.status == .loading) }
        } content: {
            if let b = band {
                r.content(items, status: l.status, failed: "Couldn't refresh", none: "No releases here yet", retry: { Task { await load() } }) { i in if let x = byKey[i.key] { p.playReleases([x], "Playing \(x.title)", origin: origin) } }
                    .names(.at(.band(id)), b.name, art: imageUrl(b.imageId, size: 10).flatMap(URL.init(string:)))
            } else if l.status != .loading, l.status != .ready { MacEmpty(title: statusText(l.status, "This page can't be opened right now") ?? "", action: "Try again") { Task { await load() } } }
            else { MacEmpty(title: "Opening…", action: nil) {} }
        }
        .task { if band == nil { await load() } }
        .ranks(r)
    }

    private func hero(_ b: Band, _ shown: [BandRelease], _ origin: String) -> some View {
        let isLabel = b.kind == .label, own = b.releases.filter { app.owned.contains($0.key) }.count
        let line = [b.releases.count == 1 ? "1 release" : "\(b.releases.count.formatted()) releases", own > 0 ? "you own \(own)" : nil,
                    isLabel || b.location.isEmpty ? nil : b.location, isLabel ? nil : label.flatMap { $0.isEmpty ? nil : "on \($0)" }].compactMap { $0 }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 0) {
            MacHero(kind: isLabel ? "Label" : "Artist", title: b.name) { s in
                Face(name: b.name, url: imageUrl(b.imageId, size: 10), radius: isLabel ? 18 : s / 2, size: s)
            } facts: { Text(line) } actions: {
                MacButton("Play", icon: .play, main: true, big: true) { p.playReleases(shown, "Playing \(b.name)", origin: origin) }.disabled(shown.isEmpty)
                MacButton("Shuffle", icon: .shuffle, big: true) { p.playReleases(shown.shuffled(), "Playing \(b.name)", origin: origin) }.disabled(shown.isEmpty)
                FollowButton(bandId: b.id, name: b.name, imageId: b.imageId, big: true)
                if let like = app.likeThis, !b.releases.isEmpty { MacButton("More like this", icon: .moreLike, big: true) { like(.band(b)) } }
            }
            if isLabel, !b.roster.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("Artists").mac(.body).foregroundStyle(Tide.textMuted)
                    MacFlow(gap: 12) { ForEach(b.roster, id: \.bandId) { MacLink($0.name, .body, color: Tide.text, to: .at(.band($0.bandId))) } }
                }
                .padding(.top, -14).padding(.bottom, 28)
            }
        }
    }
}
