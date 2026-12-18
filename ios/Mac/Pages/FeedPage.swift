import BPData
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The feed (039 AC-3, AC-14, AC-15): the phone's FeedPage press for press, drawn as the Mac's grid by day or its table.
struct FeedPage: View {
    let tab: TabState
    private let app = AppModel.shared, p = Playing.shared
    @Environment(Picked.self) private var picked: Picked?
    @State private var taste = TasteUi()
    @State private var picks = PicksUi()
    @State private var scenes = ScenesUi()
    @State private var dates: [String: Int64] = [:]
    @State private var view: FeedView?
    /// 026: the feed's items inside its range are what Your taste is asked by; a filter narrows what is drawn, not what is scored.
    @State private var keys: [String] = []

    private struct Ask: Equatable { var items: [FeedItem], runs: [FeedRun], sel: Selection, owned: Set<String>, heard: Set<String>, fans: Set<Int64>, buyers: [String: [Int64]], dates: [String: Int64], taste: [String: Int], on: SceneOn, playing: String? }
    private struct Dates: Equatable { var order: Order, count: Int }
    private struct Keys: Equatable { var range: FeedRange, items: [FeedItem] }
    /// What the page draws in order: the stories kept by the field, and the gaps between runs.
    private enum Block { case items([FeedEntry.Row]), gap(FeedRun) }

    var body: some View {
        let sel = app.selection, sc = scenes.resolve(app, keys), db = app.g.db
        let ask = Ask(items: app.items, runs: app.runs, sel: sel, owned: app.owned, heard: app.heard, fans: app.followedFans, buyers: app.buyers, dates: dates, taste: app.tasteScores, on: sc.on, playing: p.ref?.releaseKey)
        let origin = sel.order == .taste ? Origins.taste(Origins.feed) : Origins.feed
        let status = view == nil ? Status.loading : app.feedStatus, v = view
        let q = tab.look.query, reading = status == .loading || app.walk != nil
        let blocks = blocks(v, q)
        let rows = blocks.flatMap { b -> [FeedEntry.Row] in if case .items(let r) = b { r } else { [] } }
        let play: (MacItem) -> Void = { i in p.play(feedRefs(Array(rows.map(\.item).drop { $0.key != i.key }), origin: origin), "Playing from your feed", i.key) }
        MacScroll(tab: tab, ready: view != nil) {
            MacHead(title: "Feed") { age } trailing: {
                if let first = rows.first {
                    HStack(spacing: 8) {
                        MacButton("Play", icon: .play, main: true) { play(MacItem(first, app)) }
                        MacButton("Shuffle", icon: .shuffle) { app.shuffle(rows.map { MacItem($0, app) }, "Playing from your feed") }
                    }
                }
            }
        } tools: {
            tools(sel, v, sc, q, reading, kept: rows.count)
        } content: {
            if let w = app.walk { MacProgress(text: "Reading back · \(w.done) of \(w.of) days", fraction: Double(w.done) / Double(max(w.of, 1)), stop: { app.stopWalk() }) }
            MacTasteLine(note: taste.note, retry: chooseTaste).padding(.top, 6)
            MacStatus(status: status, failed: "Couldn't refresh", retry: { app.retryFeed() })
            if v?.total ?? 0 == 0 && status == .loading { MacEmpty(title: "Reading your feed…", action: nil) {} }
            else if v?.total ?? 0 == 0 { MacEmpty(title: "Nothing in your feed yet", action: "Refresh") { Task { await app.refresh(pressed: true) } } }
            else if (v?.shown ?? 0) == 0 { MacEmpty(title: "Nothing left under these filters", action: "Clear filters") { app.select(app.selection.clearFilters()) } }
            else if rows.isEmpty, !q.isEmpty { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
            ForEach(Array(blocks.enumerated()), id: \.offset) { _, b in
                switch b {
                case .items(let r): MacItems(items: r.map { var i = MacItem($0, app); i.origin = origin; return i }, table: tab.look.table, group: sel.order == .newest ? .day : nil, play: play, lists: false)
                case .gap(let run):
                    // While the feed is read the row says so and takes no press.
                    if status == .loading { Text("Loading older stories…").mac(.body).foregroundStyle(Tide.textMuted).frame(minHeight: 44) }
                    else { Button { app.load(run) } label: { Text("Older stories not loaded · Load").mac(.body).foregroundStyle(Tide.accent).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(.plain).pointerStyle(.link) }
                }
            }
        }
        .names(.feed, "Feed")
        .onChange(of: rows.map(\.item.key), initial: true) { picked?.list = rows.map { MacItem($0, app) } }
        // Ranking 1,500 stories on every press made frames late: off the main thread, the last list showing meanwhile.
        .task(id: ask) {
            let facts = Facts(nowSeconds: nowMs() / 1000, owned: ask.owned, heard: ask.heard, followedFans: ask.fans, buyers: ask.buyers, releaseDates: ask.dates, playing: ask.playing, taste: ask.taste, scenes: ask.on)
            let v = await offMain { FeedModel.view(ask.items, ask.runs, ask.sel, facts) }
            if !Task.isCancelled { view = v }
        }
        // Release dates only for the release-date order: one decode per held release.
        .task(id: Dates(order: sel.order, count: app.items.count)) {
            guard sel.order == .released else { return }
            let rows = await db.cache.releases()
            let d = await offMain { FeedModel.releaseDates(rows) }
            if !Task.isCancelled { dates = d }
        }
        .picks(picks, .feed, albumKeys(keys))
        .task(id: Keys(range: sel.range, items: app.items)) {
            let items = app.items, floor = sel.range == .all ? Int64.min : nowMs() / 1000 - sel.range.seconds
            let k = await offMain { unique(items.filter { $0.newestStoryDate >= floor }.map { Taste.key($0.key, $0.type, $0.albumId) }) }
            if Task.isCancelled { return }
            keys = k
            if sel.order == .taste { await taste.follow(app.connected?.fanId, k) }
            await scenes.load(app, k)
        }
    }

    /// "Updated 5 min ago" and Refresh, under the title.
    private var age: some View {
        HStack(spacing: 4) {
            Text(FeedModel.age(app.prefs.refreshedAt, nowMs(), refreshing: app.feedStatus == .loading)).mac(.body).foregroundStyle(Tide.textMuted)
            MacIcon(.refresh, "Refresh the feed", size: 14) { Task { await app.refresh(pressed: true) } }
        }
    }

    private func blocks(_ v: FeedView?, _ q: String) -> [Block] {
        var out: [Block] = [], run: [FeedEntry.Row] = []
        for e in v?.entries ?? [] {
            switch e {
            case .row(let r): if ListText.keeps(r.item.title, r.item.artist, q) { run.append(r) }
            case .gap(let g): if q.isEmpty { if !run.isEmpty { out.append(.items(run)); run = [] }; out.append(.gap(g.run)) }
            }
        }
        return run.isEmpty ? out : out + [.items(run)]
    }

    private func chooseTaste() { taste.choose(app.connected?.fanId, keys) { var n = app.selection; n.order = .taste; n.reversed = false; app.select(n) } }

    /// A change of the choice: Your taste waits for its scores, a wider range walks back to read it (026 AC-4, FEED-07).
    private func select(_ f: @escaping (Selection) -> Selection) {
        let next = f(app.selection)
        if next.order == .taste, app.selection.order != .taste { chooseTaste(); return }
        if next.order != .taste { taste.clear() }
        let reach = next.range != app.selection.range && next.range != .all
        app.select(next)
        if reach { app.reach(next.range) }
    }
    private func edit(_ f: @escaping (inout Selection) -> Void) { select { var n = $0; f(&n); return n } }

    private func tools(_ sel: Selection, _ v: FeedView?, _ sc: (on: SceneOn, ui: SceneUi?), _ q: String, _ reading: Bool, kept: Int) -> some View {
        let c = v?.counts ?? Counts(unheard: 0, releases: 0, notOwned: 0, purchasable: 0, albums: 0)
        let total = v?.total ?? 0, shown = q.isEmpty ? v?.shown ?? 0 : kept
        let words = "\(shown == total ? total.formatted() : "\(shown.formatted()) of \(total.formatted())") stories" + (reading ? ", read so far" : "")
        return MacTools(order: sel.orderLabel, reversed: sel.reversed,
                        orders: Order.allCases.map { o in
                            .entry(o.label, chosen: sel.order == o, reversed: sel.reversed, shuffle: o == .random) {
                                edit { n in
                                    if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
                                    else if n.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
                                }
                            }
                        },
                        range: sel.range, pickRange: { r in edit { $0.range = r } },
                        chips: [
                            MacChipSpec(name: "Unheard only", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } },
                            MacChipSpec(name: "New releases", count: c.releases, on: sel.releasesOnly) { edit { $0.releasesOnly.toggle() } },
                            MacChipSpec(name: "Not owned", count: c.notOwned, on: sel.notOwned) { edit { $0.notOwned.toggle() } },
                            MacChipSpec(name: "Purchasable", count: c.purchasable, on: sel.purchasable) { edit { $0.purchasable.toggle() } },
                            MacChipSpec(name: "Albums only", count: c.albums, on: sel.albumsOnly) { edit { $0.albumsOnly.toggle() } },
                        ],
                        filtersOn: (sel.fansOff.isEmpty && !sel.otherOff ? 0 : 1) + (sc.ui?.any == true ? 1 : 0), count: words,
                        query: Binding(get: { tab.look.query }, set: { tab.look.query = $0 }), table: Binding(get: { tab.look.table }, set: { tab.look.table = $0 })) {
            filters(sel, v, sc.ui)
        }
    }

    @ViewBuilder private func filters(_ sel: Selection, _ v: FeedView?, _ scenes: SceneUi?) -> some View {
        MacTasteLine(note: taste.note, retry: chooseTaste)
        MacStartGroup(s: app.startUi(.feed, picks.note))
        if let scenes { MacScenes(scenes: scenes) }
        if let v, !v.fans.isEmpty {
            let ids = Set(v.fans.map(\.id))
            HStack {
                MacPopHead(title: "Who bought")
                Spacer(minLength: 8)
                Button("All") { edit { $0.fansOff.subtract(ids); $0.otherOff = false } }.buttonStyle(.plain).foregroundStyle(Tide.accent).pointerStyle(.link).accessibilityLabel("Show every fan")
                Button("None") { edit { $0.fansOff.formUnion(ids); $0.otherOff = true } }.buttonStyle(.plain).foregroundStyle(Tide.accent).pointerStyle(.link).accessibilityLabel("Hide every fan")
            }
            ForEach(v.fans, id: \.id) { f in
                MacSwitch(title: app.fanNames[f.id].flatMap { $0.isEmpty ? nil : $0 } ?? "A fan", count: f.count, on: f.on) { edit { if f.on { $0.fansOff.insert(f.id) } else { $0.fansOff.remove(f.id) } } }
            }
            if v.otherFans > 0 { MacSwitch(title: "Everyone else · \(v.otherFans) fans", count: v.otherCount, on: !sel.otherOff) { edit { $0.otherOff.toggle() } } }
        }
        MacButton(app.walk == nil ? "Rebuild feed" : "Reading back…") { app.rebuild() }.disabled(app.walk != nil)
    }
}
