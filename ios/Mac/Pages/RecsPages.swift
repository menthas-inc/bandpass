import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

extension AppModel {
    /// For you, Radio and Like this are the Bandpass server's: without it they are not drawn (039 AC-47).
    var served: Bool { connected != nil }
}

/// What a page of the server's shows where there is no server.
struct MacNeedsServer: View {
    let tab: TabState, page: Page, title: String
    var body: some View {
        MacScroll(tab: tab, ready: true) { MacHead(title: title) { EmptyView() } trailing: { EmptyView() } } tools: { EmptyView() } content: {
            MacEmpty(title: "Not connected to the Bandpass server", action: "Open Settings") { AppModel.shared.nav.show(.at(.settings)) }
        }
        .names(page, title)
    }
}

/// One list of the server's albums as the Mac draws it (039 AC-14, AC-15): For you, a Like this list and a radio's, with the phone's three filters, its radios and where albums start.
struct MacRecs {
    let tab: TabState, view: RecView, sel: RecSelection, standing: RecStanding, origin: String
    let onSelect: (@escaping (RecSelection) -> RecSelection) -> Void
    let orders: [MacOrderItem], order: String, reversed: Bool
    let retry: () -> Void, play: (MacItem) -> Void
    var taste = TasteNote(), tasteRetry: () -> Void = {}
    var scenes: SceneUi?, start: StartUi?

    private func edit(_ f: @escaping (inout RecSelection) -> Void) { onSelect { var n = $0; f(&n); return n } }

    /// What the field over the list keeps.
    var items: [MacItem] {
        let q = tab.look.query, app = AppModel.shared
        return view.rows.map { MacItem($0.row, app, origin: origin) }.filter { ListText.keeps($0.title, $0.artist, q) }
    }

    func tools() -> some View {
        let c = view.counts
        return MacTools(order: order, reversed: reversed, orders: orders,
                        chips: [
                            MacChipSpec(name: "Unheard only", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } },
                            MacChipSpec(name: "New to me", count: c.newToMe, on: sel.newToMe) { edit { $0.newToMe.toggle() } },
                            MacChipSpec(name: "New releases", count: c.newOnly, on: sel.newOnly) { edit { $0.newOnly.toggle() } },
                        ],
                        filtersOn: scenes?.any == true ? 1 : 0, count: "\(items.count.formatted()) of \(view.total.formatted()) albums",
                        query: Binding { tab.look.query } set: { tab.look.query = $0 }, table: Binding { tab.look.table } set: { tab.look.table = $0 }) {
            MacTasteLine(note: taste, retry: tasteRetry)
            if let start { MacStartGroup(s: start) }
            if let scenes { MacScenes(scenes: scenes) }
        }
    }

    /// The list's note, then its albums; or in their place why there are none.
    @ViewBuilder func content() -> some View {
        if !standing.list {
            MacEmpty(title: standing.note ?? "Loading…", action: standing.retry ? "Retry" : nil, run: retry)
        } else {
            if let note = standing.note { MacNote(text: note, action: standing.retry ? "Retry" : nil, run: retry) }
            MacTasteLine(note: taste, retry: tasteRetry)
            let shown = items
            switch view.empty {
            case .noList?: MacEmpty(title: "No list yet", action: nil) {}
            case .nothingLeft?: MacEmpty(title: "Nothing left in this list", action: nil) {}
            case .filtered?: MacEmpty(title: "Nothing left under these filters", action: "Clear filters") { onSelect { _ in RecSelection() } }
            case nil: if shown.isEmpty { MacEmpty(title: "Nothing here matches", action: "Clear the field") { tab.look.query = "" } }
            }
            MacItems(items: shown, table: tab.look.table, group: nil, play: play)
        }
    }

    /// The albums by key, for the menu's Not for me.
    @MainActor static func menu(_ rows: [RecRow], misfit: ((MacItem) -> Void)? = nil) -> MacRecMenu {
        let app = AppModel.shared, by = Dictionary(rows.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
        return MacRecMenu(notForMe: app.hides == nil ? nil : { item in if let r = by[item.key] { Task { _ = await app.hide(r) } } }, misfit: misfit)
    }
}

/// The server's nightly list (039 AC-15, 047): the phone's For you, kept as it was drawn until Refresh list.
struct ForYouPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    /// Owned and wished as they were when the page opened: a row hearted here stays until it is opened again.
    @State private var mine: Set<String>?
    /// The list as it was when the page opened and its first ask came back; a newer one waits for Refresh list.
    @State private var kept: [RecRow]?
    @State private var asking = false
    @State private var scenes = ScenesUi()
    @State private var picks = PicksUi()

    private func standing(_ state: SyncState, _ v: RecView) -> RecStanding {
        let s = Recs.standing(state, drawable: v.drawable, now: nowMs(), online: app.online)
        return asking && !s.list ? RecStanding(note: nil, list: false, loading: true) : s
    }
    private func refresh() {
        if asking { return }
        asking = true
        Task { await app.g.sync.list(force: true); asking = false; kept = app.recs }
    }

    var body: some View {
        if let state = app.connected { list(state) } else { MacNeedsServer(tab: tab, page: .forYou, title: "For you") }
    }

    private func list(_ state: SyncState) -> some View {
        let g = app.g, rows = kept ?? app.recs, keys = rows.map(\.key), sc = scenes.resolve(app, keys)
        let view = app.recsView(rows, app.recSelection, mine: mine ?? [], playing: p.ref?.releaseKey, scenes: sc.on)
        let r = MacRecs(tab: tab, view: view, sel: app.recSelection, standing: standing(state, view), origin: Origins.forYou, onSelect: { app.select($0(app.recSelection)) },
                        orders: [], order: "", reversed: false, retry: refresh,
                        play: { i in p.play(app.started(Recs.refs(Array(view.rows.map(\.row).drop { $0.key != i.key }), origin: Origins.forYou), .forYou), "Playing from For you", i.key) },
                        scenes: sc.ui, start: app.startUi(.forYou, picks.note))
        let first = r.items.first(where: \.playable)
        return MacScroll(tab: tab, ready: mine != nil) {
            MacHead(title: "For you") { EmptyView() } trailing: {
                HStack(spacing: 8) {
                    MacIcon(.refresh, "Refresh the list") { refresh() }
                    if let first { MacButton("Play", icon: .play, main: true) { r.play(first) }; MacButton("Shuffle", icon: .shuffle) { app.shuffle(r.items, "Playing from For you") } }
                }
            }
        } tools: {
            if mine != nil, r.standing.list { r.tools() }
        } content: {
            if mine != nil {
                if let kept, kept != app.recs { MacNote(text: "A newer list is ready", action: "Refresh list") { self.kept = app.recs } }
                r.content()
            }
        }
        .environment(\.recMenu, MacRecs.menu(rows))
        .names(.forYou, "For you")
        .task { mine = Set((await current(g.db.mine.flow()) ?? []).map(\.key)); await g.sync.list(); kept = app.recs }
        .task(id: keys) { await scenes.load(app, keys) }
        .picks(picks, .forYou, albumKeys(keys))
    }
}

/// Spec 020 B, 027 AC-11: one Like this list, at its link record's id, in its own tab.
struct LikePage: View {
    let tab: TabState, id: String
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    /// This page's own list, held on its way out too, when the one in memory is already the next page's.
    @State private var own: LikeList?
    @State private var taste = TasteUi()
    @State private var scenes = ScenesUi()
    @State private var picks = PicksUi()

    var body: some View {
        if !app.served { MacNeedsServer(tab: tab, page: .at(.like(id)), title: "Like this") } else {
            let h = app.liking, l = Like.shown(h.list, id) != .other ? h.list : own
            Group { if let l { list(l) } else { Color.clear } }
                // A link whose seed had a record already shows that record's list under its own address: the tab does not go on to the record's page, so Back is not trapped.
                .onChange(of: h.list, initial: true) { _, new in if let new, Like.shown(new, id) != .other { own = new } }
                // Nothing of a list is kept (027 AC-6): a page the one in memory is not for asks the server again from its record; with the record or the token gone, it leaves.
                .task(id: id) {
                    guard case .other = Like.shown(h.list, id) else { return }
                    let link = await app.g.links.one(id)
                    if let link, app.served { app.startLike(id, LikeLinks.seed(link)) } else { tab.back() }
                }
        }
    }

    private func list(_ l: LikeList) -> some View {
        let h = app.liking, order = h.order, playing = p.ref?.releaseKey
        // 026 AC-8, AC-9: the list's own order, or the fan's taste over the whole answer, cut again once sorted.
        let rows = order.taste ? l.page.flatMap { page in l.seed.map { Like.rows(page, $0, h.owned, taste: app.tasteScores, reversed: order.reversed) } } ?? l.rows : l.rows
        let tasteKeys = (l.page?.items ?? []).filter { $0.type == "a" }.map(\.key), keys = rows.map(\.key), sc = scenes.resolve(app, keys)
        let view = app.recsView(rows, h.selection, mine: h.owned, playing: playing, scenes: sc.on)
        let choose = { taste.choose(app.connected?.fanId, tasteKeys) { h.order = RecOrder(taste: true) } }
        // 036: the seeds of the list, as item keys, are what Best fit is asked by.
        let seeds = (l.seed?.seeds ?? []).map { "\($0.type)\($0.id)" }
        let onOrder: (Bool) -> Void = { wanted in if !wanted { taste.clear(); h.order = RecOrder() } else if order.taste { h.order = RecOrder(taste: true, reversed: !order.reversed) } else { choose() } }
        let r = MacRecs(tab: tab, view: view, sel: h.selection, standing: Like.standing(l, view.total, nowMs()), origin: order.origin, onSelect: { h.selection = $0(h.selection) },
                        orders: [.entry("List order", chosen: !order.taste, reversed: false) { onOrder(false) }, .entry("Your taste", chosen: order.taste, reversed: order.reversed) { onOrder(true) }],
                        order: order.label, reversed: order.reversed,
                        retry: { if let s = l.seed { app.startLike(id, s) } else if let link = l.link { app.likeLink(link, id: id) } },
                        // A play from the list says the engine and the order it is in (027 AC-21), never the seed.
                        play: { i in p.play(app.started(Recs.refs(Array(view.rows.map(\.row).drop { $0.key != i.key }), origin: order.origin), .like, seeds: seeds), "Playing from Like this", i.key) },
                        taste: taste.note, tasteRetry: choose, scenes: sc.ui, start: app.startUi(.like, picks.note))
        let first = r.items.first(where: \.playable)
        return MacScroll(tab: tab, ready: true) {
            MacHead(title: l.heading) { if let by = l.seed?.artist, !by.isEmpty { Text(by) } } trailing: {
                if let first { HStack(spacing: 8) { MacButton("Play", icon: .play, main: true) { r.play(first) }; MacButton("Shuffle", icon: .shuffle) { app.shuffle(r.items, "Playing \(l.heading)") } } }
            }
        } tools: {
            if r.standing.list { r.tools() }
        } content: {
            r.content()
        }
        .environment(\.recMenu, MacRecs.menu(rows))
        .names(.at(.like(id)), l.heading)
        .task(id: tasteKeys) { if order.taste { await taste.follow(app.connected?.fanId, tasteKeys) } }
        .task(id: keys) { await scenes.load(app, keys) }
        .picks(picks, .like, albumKeys(tasteKeys), seeds: seeds)
    }
}

/// The lists Like this made, newest first (the phone's Recent lists): a press opens one in this tab, ⌘ in another.
struct RecentPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared

    var body: some View {
        MacScroll(tab: tab, ready: true) { MacHead(title: "Recent lists") { EmptyView() } trailing: { EmptyView() } } tools: { EmptyView() } content: {
            if app.recent.isEmpty { MacEmpty(title: "No lists yet", action: nil) {} }
            ForEach(app.recent, id: \.id) { RecentRow(link: $0) }
        }
        .names(.at(.recent), "Recent lists")
    }
}

private struct RecentRow: View {
    let link: LikeLink
    @State private var over = false
    var body: some View {
        let page = Page.at(.like(link.id))
        Button { AppModel.shared.nav.show(page) } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(link.title).mac(.strong).foregroundStyle(Tide.text).lineLimit(1)
                Text([link.artist, FeedModel.age(link.at, nowMs()).replacingOccurrences(of: "Updated ", with: "")].filter { !$0.isEmpty }.joined(separator: " · ")).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
            }
            .padding(.horizontal, 10).frame(maxWidth: .infinity, minHeight: 56, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(.link).onHover { over = $0 }.opensInTab(page)
        .background(over ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .contextMenu {
            Button("Open") { AppModel.shared.nav.front.go(page) }
            Button("Open in a new tab") { AppModel.shared.nav.open(page) }
        }
        .accessibilityAddTraits(.isLink)
    }
}
