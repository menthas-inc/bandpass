import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// A whole list that is ranked as the phones rank it (AC-15): the collection, the wishlist's grid, an artist's releases, a fan's. A page makes one as it draws, puts `tools`
/// and `content` in its `MacScroll`, and ends with `.ranks(it)`.
@MainActor struct MacRanked<Row: Rankable & Equatable & Sendable> {
    enum Filter { case unheard, albums, notOwned, purchasable }
    let tab: TabState, l: ListHold<Row>, rows: [Row]
    /// The list's own order by name: "Newest first".
    let position: String, list: PickList, filters: [Filter]
    /// "release", "releases".
    var noun = ("release", "releases")
    /// What the list's first read waits for, so a slow order's reads come after it.
    var after: Task<Void, Never>?
    let item: (Row) -> MacItem

    var keys: [String] { unique(rows.map { Taste.key($0.key, $0.type, $0.albumId) }) }
    var ready: Bool { l.ranked != nil }
    var taste: Bool { l.sel.order == .taste }
    /// Kept by the filters, in order, and by the field over the list.
    var items: [MacItem] { let q = tab.look.query; return (l.ranked?.items ?? []).map(item).filter { ListText.keeps($0.title, $0.artist, q) } }
    private var on: SceneOn { l.scenes.resolve(AppModel.shared, keys).on }
    var ask: ListHold<Row>.Ask { l.ask(rows, on) }

    private func edit(_ f: @escaping (inout ListSelection) -> Void) { l.select({ var n = $0; f(&n); return n }, rows, keys, after: after) }
    private func choose(_ o: ListOrder) {
        edit { n in
            if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
            else if n.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
        }
    }
    func clear() { edit { $0.albumsOnly = false; $0.notOwned = false; $0.unheardOnly = false; $0.purchasable = false; $0.hiddenOnly = false } }

    /// `reading`: the list itself is still being read, so the counts are of what is here (AC-15).
    func tools(shown: Int, reading: Bool) -> some View {
        let sel = l.sel, c = l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0), sc = l.scenes.resolve(AppModel.shared, keys), held = rows.count
        let orders: [(ListOrder, String)] = [(.position, position), (.supporters, "Supporters"), (.following, "Bought by fans you follow")] + (AppModel.shared.connected == nil ? [] : [(.taste, Order.taste.label)]) + [(.random, "Random")]
        return MacTools(order: sel.orderLabel(position), reversed: sel.reversed,
                        orders: orders.map { o, name in .entry(name, chosen: sel.order == o, reversed: sel.reversed, shuffle: o == .random) { choose(o) } },
                        chips: filters.map { f in
                            switch f {
                            case .unheard: MacChipSpec(name: "Unheard", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } }
                            case .albums: MacChipSpec(name: "Albums only", count: c.albums, on: sel.albumsOnly) { edit { $0.albumsOnly.toggle() } }
                            case .notOwned: MacChipSpec(name: "Not owned", count: c.notOwned, on: sel.notOwned) { edit { $0.notOwned.toggle() } }
                            case .purchasable: MacChipSpec(name: "Purchasable", count: c.purchasable, on: sel.purchasable) { edit { $0.purchasable.toggle() } }
                            }
                        },
                        filtersOn: sc.ui?.any == true ? 1 : 0,
                        count: (shown == held ? held.formatted() : "\(shown.formatted()) of \(held.formatted())") + " " + (held == 1 ? noun.0 : noun.1) + (reading ? ", read so far" : ""),
                        query: Binding { tab.look.query } set: { tab.look.query = $0 }, table: Binding { tab.look.table } set: { tab.look.table = $0 }) {
            MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
            MacStartGroup(s: AppModel.shared.startUi(list, l.picks.note))
            if let ui = sc.ui { MacScenes(scenes: ui) }
        }
    }

    /// The lines a list says, then its items. `status`: what the list's own read ended with. `none`: the words where the list holds nothing at all.
    @ViewBuilder func content(_ items: [MacItem], status: Status, failed: String, none: String, group: MacItems.By? = nil, retry: @escaping () -> Void, play: @escaping (MacItem) -> Void) -> some View {
        if let r = l.slow.reading { MacProgress(text: "Reading \(r.done.formatted()) of \(r.of.formatted())", fraction: r.of > 0 ? Double(r.done) / Double(r.of) : 0, stop: { l.slow.stop() }) }
        else if l.slow.more > 0 { MacNote(text: "", action: "Read the next 800") { l.readSlow(rows, after: after) } }
        MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
        MacStatus(status: status, failed: failed, retry: retry)
        if rows.isEmpty { if status == .ready { MacEmpty(title: none, action: nil) {} } }
        else if let r = l.ranked {
            if r.items.isEmpty { MacEmpty(title: "Nothing left under these filters", action: "Clear filters") { clear() } }
            else if items.isEmpty { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
        }
        MacItems(items: items, table: tab.look.table, group: l.sel.order == .position ? group : nil, play: play)
    }
}

extension View {
    /// The list's own work: its ranking, the server's scores and radios for it, and the tracks its albums start on.
    func ranks<Row>(_ r: MacRanked<Row>) -> some View {
        let keys = r.keys
        return task(id: r.ask) { await r.l.rank(r.ask) }.task(id: keys) { await r.l.keysCame(keys) }.picks(r.l.picks, r.list, albumKeys(keys))
    }
}
