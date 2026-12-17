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
    @Environment(\.windowWidth) private var window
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
        let items = (band?.releases ?? []).map(BandItem.init), keys = unique(items.map { Taste.key($0.key, $0.type, $0.albumId) })
        let sc = l.scenes.resolve(app, keys), ask = l.ask(items, sc.on), q = tab.look.query
        let rows = (l.ranked?.items ?? []).filter { ListText.keeps($0.release.title, $0.release.artist, q) }
        let origin = l.sel.order == .taste ? Origins.taste(Origins.band) : Origins.band
        let byKey = Dictionary(items.map { ($0.key, $0.release) }, uniquingKeysWith: { a, _ in a })
        let play: (MacItem) -> Void = { i in if let r = byKey[i.key] { p.playReleases([r], "Playing \(r.title)", origin: origin) } }
        MacScroll(tab: tab, ready: l.ranked != nil) {
            if let b = band { hero(b, rows, origin) }
        } tools: {
            if band != nil { tools(items, keys, sc, rows.count) }
        } content: {
            if let b = band {
                if let r = l.slow.reading { MacProgress(text: "Reading \(r.done.formatted()) of \(r.of.formatted())", fraction: r.of > 0 ? Double(r.done) / Double(r.of) : 0, stop: { l.slow.stop() }) }
                else if l.slow.more > 0 { MacNote(text: "", action: "Read the next 800") { l.readSlow(items) } }
                MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
                MacStatus(status: l.status, failed: "Couldn't refresh", retry: { Task { await load() } })
                if items.isEmpty { MacEmpty(title: "No releases here yet", action: nil) {} }
                else if (l.ranked?.items ?? []).isEmpty { MacEmpty(title: "Nothing left under these filters", action: "Clear filters") { clear() } }
                else if rows.isEmpty { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
                MacItems(items: rows.map { var i = MacItem($0, app); i.origin = origin; return i }, table: tab.look.table, byDay: false, play: play)
                    .names(.at(.band(id)), b.name, art: imageUrl(b.imageId, size: 10).flatMap(URL.init(string:)))
            } else if l.status != .loading, l.status != .ready { MacEmpty(title: statusText(l.status, "This page can't be opened right now") ?? "", action: "Try again") { Task { await load() } } }
            else { MacEmpty(title: "Opening…", action: nil) {} }
        }
        .task { if band == nil { await load() } }
        .task(id: ask) { await l.rank(ask) }
        .task(id: keys) { await l.keysCame(keys) }
        .picks(l.picks, .artist, albumKeys(keys))
    }

    private func clear() { l.sel.albumsOnly = false; l.sel.notOwned = false; l.sel.unheardOnly = false }

    private func hero(_ b: Band, _ rows: [BandItem], _ origin: String) -> some View {
        let isLabel = b.kind == .label, art: CGFloat = window < Mac.narrow ? 150 : 196, own = b.releases.filter { app.owned.contains($0.key) }.count
        let line = [b.releases.count == 1 ? "1 release" : "\(b.releases.count.formatted()) releases", own > 0 ? "you own \(own)" : nil,
                    isLabel || b.location.isEmpty ? nil : b.location, isLabel ? nil : label.flatMap { $0.isEmpty ? nil : "on \($0)" }].compactMap { $0 }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .bottom, spacing: 28) {
                Art(imageUrl(b.imageId, size: 10).flatMap(URL.init(string:)), radius: isLabel ? 18 : art / 2, size: art)
                VStack(alignment: .leading, spacing: 0) {
                    Text(isLabel ? "Label" : "Artist").mac(.body).foregroundStyle(Tide.textMuted)
                    Text(b.name).mac(.hero).lineLimit(3).padding(.top, 6).padding(.bottom, 10).accessibilityAddTraits(.isHeader)
                    Text(line).mac(.body).foregroundStyle(Tide.textMuted)
                    HStack(spacing: 8) {
                        if !isLabel { MacButton("Play", icon: .play, main: true, big: true) { p.playReleases(rows.map(\.release), "Playing \(b.name)", origin: origin) }.disabled(rows.isEmpty) }
                        if let like = app.likeThis, !b.releases.isEmpty, MacPage.has(.at(.like(""))) { MacButton("More like this", icon: .moreLike, big: true) { like(.band(b)) } }
                    }
                    .padding(.top, 16)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if isLabel, !b.roster.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("Artists").mac(.body).foregroundStyle(Tide.textMuted)
                    MacFlow(gap: 12) { ForEach(b.roster, id: \.bandId) { MacLink($0.name, .body, color: Tide.text, to: .at(.band($0.bandId))) } }
                }
            }
        }
        .padding(.bottom, 32)
    }

    private func tools(_ items: [BandItem], _ keys: [String], _ sc: (on: SceneOn, ui: SceneUi?), _ kept: Int) -> some View {
        let sel = l.sel, c = l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0)
        func edit(_ f: @escaping (inout ListSelection) -> Void) { l.select({ var n = $0; f(&n); return n }, items, keys) }
        let orders: [(ListOrder, String)] = [(.position, "Newest first"), (.supporters, "Supporters"), (.following, "Bought by fans you follow"), (.taste, Order.taste.label), (.random, "Random")]
        let held = items.count, read = l.status == .loading
        return MacTools(order: sel.orderLabel("Newest first"), reversed: sel.reversed,
                        orders: orders.map { o, name in
                            .entry(name, chosen: sel.order == o, reversed: sel.reversed, shuffle: o == .random) {
                                l.select({ cur in
                                    var n = cur
                                    if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
                                    else if cur.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
                                    return n
                                }, items, keys)
                            }
                        },
                        chips: [
                            MacChipSpec(name: "Unheard", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } },
                            MacChipSpec(name: "Albums only", count: c.albums, on: sel.albumsOnly) { edit { $0.albumsOnly.toggle() } },
                            MacChipSpec(name: "Not owned", count: c.notOwned, on: sel.notOwned) { edit { $0.notOwned.toggle() } },
                        ],
                        filtersOn: sc.ui?.any == true ? 1 : 0, count: (kept == held ? "\(held.formatted())" : "\(kept.formatted()) of \(held.formatted())") + (held == 1 ? " release" : " releases") + (read ? ", read so far" : ""),
                        query: Binding(get: { tab.look.query }, set: { tab.look.query = $0 }), table: Binding(get: { tab.look.table }, set: { tab.look.table = $0 })) {
            MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
            MacStartGroup(s: app.startUi(.artist, l.picks.note))
            if let ui = sc.ui { MacScenes(scenes: ui) }
        }
    }
}
