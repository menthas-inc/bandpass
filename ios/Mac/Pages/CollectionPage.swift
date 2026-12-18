import BPData
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The collection (039 AC-14, AC-15, AC-38): shelves, everything by month, or the artists. The phone's Owned page press for press; its read is `CollectionHold`'s.
struct CollectionPage: View {
    let tab: TabState
    static let built = true
    private enum Seg: String, CaseIterable { case shelves = "Shelves", everything = "Everything", artists = "Artists" }
    private let app = AppModel.shared, p = Playing.shared, hold = CollectionHold.shared, store = DownloadStore.shared
    private var seg: Seg { tab.look.part.flatMap(Seg.init(rawValue:)) ?? .shelves }
    @State private var l = ListHold<CollectionRow>()
    @State private var rows: [CollectionRow] = []
    @State private var slowStatus: Status?
    @State private var shelves = CollectionShelves()
    @State private var byKey: [String: CollectionRow] = [:]
    @State private var arts: [String: [Int64]] = [:]
    @State private var asking: PlaylistAsk?

    private struct ShelfAsk: Equatable { var rows: [CollectionRow], heard: Set<String> }

    var body: some View {
        let db = app.g.db, list = CollectionStore.list(of: .owned)
        let origin = l.sel.order == .taste ? Origins.taste(Origins.collection) : Origins.collection
        let r = MacRanked(tab: tab, l: l, rows: rows, position: "Purchase order", list: .owned, filters: [.albums, .byFollowed], noun: ("purchase", "purchases"), after: hold.job,
                          extra: (MacChipSpec(name: "Not downloaded", count: rows.count { store.here[$0.key] == nil }, on: tab.look.on == "nodl") { tab.look.on = tab.look.on == "nodl" ? nil : "nodl" }, { store.here[$0.key] == nil })) { MacItem($0, app, origin: origin) }
        let items = r.items, status = slowStatus ?? hold.status, n = app.owned.count
        let retry = { slowStatus = nil; hold.load(.owned); l.readSlow(rows, after: hold.job) }
        MacScroll(tab: tab, ready: r.ready) {
            MacHead(title: "Collection") { Text(n == 1 ? "1 purchase" : "\(n.formatted()) purchases") } trailing: {
                HStack(spacing: 8) {
                    // The prototype's head: what Everything shows, from its top or shuffled.
                    if seg == .everything, let first = items.first(where: \.playable) {
                        MacButton("Play", icon: .play, main: true) { p.play(playable(items.compactMap { byKey[$0.key] }, origin, .owned), "Playing from your collection", first.key) }
                        MacButton("Shuffle", icon: .shuffle) { app.shuffle(items, "Playing from your collection") }
                    }
                    MacSegments(items: Seg.allCases.map { (value: $0, title: $0.rawValue, icon: nil) }, selection: seg) { tab.look.part = $0.rawValue }.accessibilityElement(children: .contain).accessibilityLabel("Show")
                }
            }
        } tools: {
            if seg == .everything { r.tools(shown: items.count, reading: hold.reading != nil) }
        } content: {
            if let rd = hold.reading { MacProgress(text: "Reading \(rd.done.formatted()) of \(rd.of.formatted())", fraction: rd.of > 0 ? Double(rd.done) / Double(rd.of) : 0, stop: { hold.stop(); l.slow.stop() }) }
            switch seg {
            case .everything:
                r.content(items, status: status, failed: "Couldn't refresh", none: "Nothing owned yet", group: .month, retry: retry) { i in
                    let rest = items.drop { $0.key != i.key }.compactMap { byKey[$0.key] }
                    p.play(playable(Array(rest), origin, .owned), "Playing from your collection", i.key)
                }
            case .shelves:
                MacStatus(status: status, failed: "Couldn't refresh", retry: retry)
                if rows.isEmpty && status == .ready && hold.reading == nil { MacEmpty(title: "Nothing owned yet", action: nil) {} }
                else { shelvesView(origin) }
            case .artists:
                MacStatus(status: status, failed: "Couldn't refresh", retry: retry)
                if shelves.artists.isEmpty { if rows.isEmpty && status == .ready && hold.reading == nil { MacEmpty(title: "Nothing owned yet", action: nil) {} } }
                else {
                    let faces = Dictionary(app.followed.map { ($0.bandId, $0.imageId) }, uniquingKeysWith: { a, _ in a })
                    MacGrid { ForEach(shelves.artists, id: \.bandId) { BandTile(id: $0.bandId, name: $0.name, imageId: faces[$0.bandId] ?? 0, line: "\($0.count.formatted()) owned") } }.padding(.top, 18)
                }
            }
        }
        .names(.collection, "Collection")
        .playlistAsks($asking)
        // A heart taken off in a shelf is not here: owned things have none.
        .task { hold.load(.owned); if app.connected != nil { await app.loadScenes() } }
        .reads(list, { await db.collection.flow(list) }) { rows = $0 }
        .task(id: ShelfAsk(rows: rows, heard: app.heard)) {
            let all = rows, heard = app.heard
            let made = await offMain { (CollectionShelves.make(all, heard: heard), Dictionary(all.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })) }
            if !Task.isCancelled { shelves = made.0; byKey = made.1 }
        }
        .task(id: app.playlists) { arts = await app.playlistArts() }
        .onChange(of: l.status) { _, s in slowStatus = s == .ready ? nil : s }
        .ranks(r)
    }

    /// Every shelf with something in it, in the order of AC-38.
    @ViewBuilder private func shelvesView(_ origin: String) -> some View {
        let lists = app.playlists ?? [], mine = app.connected == nil ? [] : Scenes.own(app.radio.index?.scenes ?? [], app.ownRadios ?? [])
        VStack(alignment: .leading, spacing: 36) {
            MacShelf(title: "Playlists", count: nil, go: .playlists, ids: lists.map(\.id) + ["new"]) { id in
                if let pl = lists.first(where: { $0.id == id }) {
                    PlaylistTile(p: pl, arts: arts[pl.id] ?? []) { Button("Rename") { asking = .rename(pl) }; Button("Delete", role: .destructive) { asking = .delete(pl) } }
                } else { newCard }
            }
            keys("Bought recently", shelves.recent)
            keys("Bought and never played", shelves.never)
            if !shelves.artists.isEmpty {
                let faces = Dictionary(app.followed.map { ($0.bandId, $0.imageId) }, uniquingKeysWith: { a, _ in a }), top = Array(shelves.artists.prefix(24))
                MacShelf(title: "Artists and labels you buy most", count: nil, go: nil, ids: top.map { String($0.bandId) }) { id in
                    if let a = top.first(where: { String($0.bandId) == id }) { BandTile(id: a.bandId, name: a.name, imageId: faces[a.bandId] ?? 0, line: "\(a.count.formatted()) owned") }
                }
            }
            keys("Whole albums", shelves.whole)
            if !mine.isEmpty {
                MacShelf(title: "Radios around your collection", count: nil, go: .at(.yours), ids: mine.map { String($0.id) }) { id in
                    if let h = mine.first(where: { String($0.id) == id }) { RadioTile(h: h) }
                }
            }
            ForEach(shelves.years, id: \.year) { y in keys("Bought in \(String(y.year))", y.keys) }
        }
        .padding(.top, 18)
    }

    @ViewBuilder private func keys(_ title: String, _ keys: [String]) -> some View {
        if !keys.isEmpty {
            let origin = Origins.collection, here = keys.compactMap { byKey[$0] }
            MacShelf(title: title, count: nil, go: nil, ids: keys) { key in
                if let row = byKey[key] {
                    MacCard(item: MacItem(row, app, origin: origin)) { i in p.play(playable(Array(here.drop { $0.key != i.key }), origin, .owned), "Playing from your collection", i.key) }
                }
            }
        }
    }

    /// The last card of the playlists shelf.
    private var newCard: some View {
        Button { asking = .new } label: {
            VStack(spacing: 7) {
                Color.clear.aspectRatio(1, contentMode: .fit).overlay { TideIcon(.plus, size: 34).foregroundStyle(Tide.textMuted) }
                    .background(Tide.surface2, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                Text("New playlist").mac(.strong).foregroundStyle(Tide.text).lineLimit(1)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(.link)
    }
}
