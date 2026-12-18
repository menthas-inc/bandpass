import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// A whole list that is ranked as the phones rank it (AC-15): the collection, the wishlist's grid, an artist's releases, a fan's. A page makes one as it draws, puts `tools`
/// and `content` in its `MacScroll`, and ends with `.ranks(it)`.
@MainActor struct MacRanked<Row: Rankable & Equatable & Sendable> {
    enum Filter { case unheard, albums, notOwned, purchasable, byFollowed, bothHave }
    let tab: TabState, l: ListHold<Row>, rows: [Row]
    /// The list's own order by name: "Newest first".
    let position: String, list: PickList, filters: [Filter]
    /// "release", "releases".
    var noun = ("release", "releases")
    /// What the list's first read waits for, so a slow order's reads come after it.
    var after: Task<Void, Never>?
    /// One filter of the page's own over the ranked items, as the wishlist's Not in cart.
    var extra: (chip: MacChipSpec, keeps: (MacItem) -> Bool)?
    /// The rows carry a release date: the Release date order is offered.
    var dated = false
    let item: (Row) -> MacItem

    var keys: [String] { unique(rows.map { Taste.key($0.key, $0.type, $0.albumId) }) }
    var ready: Bool { l.ranked != nil }
    var taste: Bool { l.sel.order == .taste }
    /// Kept by the filters, in order, and by the field over the list.
    var items: [MacItem] { let q = tab.look.query; let own = extra.flatMap { $0.chip.on ? $0.keeps : nil }
        return (l.ranked?.items ?? []).map(item).filter { ListText.keeps($0.title, $0.artist, q) && own?($0) != false }
    }
    var anyFilter: Bool { let s = l.sel; return s.albumsOnly || s.notOwned || s.unheardOnly || s.purchasable || s.hiddenOnly || s.byFollowed || s.bothHave || extra?.chip.on == true || l.scenes.resolve(AppModel.shared, keys).ui?.any == true }
    private var on: SceneOn { l.scenes.resolve(AppModel.shared, keys).on }
    /// The record that plays stays under Unheard, as on the feed (the person, 2026-12-18).
    var ask: ListHold<Row>.Ask { let app = AppModel.shared; return l.ask(rows, on, playing: Playing.shared.ref?.releaseKey, bands: Set(app.followed.map(\.bandId))) }

    private func edit(_ f: @escaping (inout ListSelection) -> Void) { l.select({ var n = $0; f(&n); return n }, rows, keys, after: after) }
    private func choose(_ o: ListOrder) {
        edit { n in
            if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
            else if n.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
        }
    }
    func clear() {
        edit { $0.albumsOnly = false; $0.notOwned = false; $0.unheardOnly = false; $0.purchasable = false; $0.hiddenOnly = false; $0.byFollowed = false; $0.bothHave = false }
        if let e = extra, e.chip.on { e.chip.toggle() }
        l.scenes.resolve(AppModel.shared, keys).ui?.none(); tab.look.query = ""
    }

    var orders: [MacOrderItem] {
        let sel = l.sel
        let all: [(ListOrder, String)] = [(.position, position), (.supporters, "Supporters"), (.following, "Bought by fans you follow")] + (dated ? [(.released, Order.released.label)] : []) + (AppModel.shared.connected == nil ? [] : [(.taste, Order.taste.label)]) + [(.random, "Random")]
        return all.map { o, name in .entry(name, chosen: sel.order == o, reversed: sel.reversed, shuffle: o == .random) { choose(o) } }
    }
    var chips: [MacChipSpec] {
        let sel = l.sel, c = l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0)
        return (extra.map { [$0.chip] } ?? []) + filters.map { f in
            switch f {
            case .unheard: MacChipSpec(name: "Unheard", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } }
            case .albums: MacChipSpec(name: "Albums only", count: c.albums, on: sel.albumsOnly) { edit { $0.albumsOnly.toggle() } }
            case .notOwned: MacChipSpec(name: "Not owned", count: c.notOwned, on: sel.notOwned) { edit { $0.notOwned.toggle() } }
            case .purchasable: MacChipSpec(name: "Purchasable", count: c.purchasable, on: sel.purchasable) { edit { $0.purchasable.toggle() } }
            case .byFollowed: MacChipSpec(name: "By artists you follow", count: c.byFollowed, on: sel.byFollowed) { edit { $0.byFollowed.toggle() } }
            case .bothHave: MacChipSpec(name: "You both have", count: c.bothHave, on: sel.bothHave) { edit { $0.bothHave.toggle() } }
            }
        }
    }

    /// `reading`: the list itself is still being read, so the counts are of what is here (AC-15).
    func tools(shown: Int, reading: Bool) -> some View {
        let sel = l.sel, held = rows.count
        return MacTools(order: sel.orderLabel(position), reversed: sel.reversed, orders: orders, chips: chips,
                        filtersOn: filtersOn,
                        count: (shown == held ? held.formatted() : "\(shown.formatted()) of \(held.formatted())") + " " + (held == 1 ? noun.0 : noun.1) + (reading ? ", read so far" : ""),
                        query: Binding { tab.look.query } set: { tab.look.query = $0 }, table: Binding { tab.look.table } set: { tab.look.table = $0 }) { filterGroups }
    }
    var filtersOn: Int { l.scenes.resolve(AppModel.shared, keys).ui?.any == true ? 1 : 0 }
    @ViewBuilder var filterGroups: some View {
        MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
        MacStartGroup(s: AppModel.shared.startUi(list, l.picks.note))
        if let ui = l.scenes.resolve(AppModel.shared, keys).ui { MacScenes(scenes: ui) }
    }

    /// The lines a list says, then its items. `status`: what the list's own read ended with. `none`: the words where the list holds nothing at all.
    @ViewBuilder func content(_ items: [MacItem], status: Status, failed: String, none: String, group: MacItems.By? = nil, retry: @escaping () -> Void, play: @escaping (MacItem) -> Void) -> some View {
        if let r = l.slow.reading { MacProgress(text: "Reading \(r.done.formatted()) of \(r.of.formatted())", fraction: r.of > 0 ? Double(r.done) / Double(r.of) : 0, stop: { l.slow.stop() }) }
        else if l.slow.more > 0 { MacNote(text: "", action: "Read the next 800") { l.readSlow(rows, after: after) } }
        MacTasteLine(note: l.taste.note, retry: { l.chooseTaste(keys) })
        MacStatus(status: status, failed: failed, retry: retry)
        if rows.isEmpty { if status == .ready { MacEmpty(title: none, action: nil) {} } }
        else if let r = l.ranked {
            if items.isEmpty { MacEmpty(title: r.items.isEmpty || anyFilter ? "Nothing left under these filters" : "Nothing here matches", action: "Clear filters") { clear() } }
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
