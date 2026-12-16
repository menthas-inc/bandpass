import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

// The list pages: the feed, For you, Like this, a radio's list, the collection, an artist, a fan and a playlist (MainActivity.kt, from "feed" on).

/// Feed with For you beside it. For you is there only while a token is, as on Android.
struct FeedRoot: View {
    private let app = AppModel.shared
    var body: some View {
        let header = app.connectedNow ? AnyView(SegmentedControl(["Feed", "For you"], selection: Binding(get: { app.feedPart.rawValue }, set: { app.feedPart = FeedPart(rawValue: $0) ?? .feed })).padding(.top, 4)) : nil
        if app.connectedNow, app.feedPart == .forYou { ForYouPage(header: header) } else { FeedPage(header: header) }
    }
}

struct FeedPage: View {
    let header: AnyView?
    private let app = AppModel.shared, p = Playing.shared
    @State private var taste = TasteUi()
    @State private var picks = PicksUi()
    @State private var scenes = ScenesUi()
    @State private var dates: [String: Int64] = [:]
    @State private var view: FeedView?

    private struct Ask: Equatable { var items: [FeedItem], runs: [FeedRun], sel: Selection, owned: Set<String>, heard: Set<String>, fans: Set<Int64>, buyers: [String: [Int64]], dates: [String: Int64], taste: [String: Int], on: SceneOn, playing: String? }
    private struct Dates: Equatable { var order: Order, count: Int }
    private struct Keys: Equatable { var range: FeedRange, items: [FeedItem] }
    /// 026: the feed's items inside its range are what Your taste is asked by; a filter narrows what is drawn, not what is scored.
    @State private var keys: [String] = []

    var body: some View {
        let sel = app.selection, sc = scenes.resolve(app, keys), db = app.g.db
        let ask = Ask(items: app.items, runs: app.runs, sel: sel, owned: app.owned, heard: app.heard, fans: app.followedFans, buyers: app.buyers, dates: dates, taste: app.tasteScores, on: sc.on, playing: p.ref?.releaseKey)
        let origin = sel.order == .taste ? Origins.taste(Origins.feed) : Origins.feed
        let rows = (view?.entries ?? []).compactMap { e -> FeedItem? in if case .row(let r) = e { return r.item } else { return nil } }
        FeedScreen(
            s: FeedState(view: view ?? FeedView(entries: [], shown: 0, total: 0, counts: FeedModel.view([], [], sel, Facts(nowSeconds: 0)).counts, fans: [], otherFans: 0, otherCount: 0),
                         age: FeedModel.age(app.prefs.refreshedAt, nowMs()), status: view == nil ? .loading : app.feedStatus, selection: sel, fanNames: app.fanNames, fanImages: app.fanImages, walk: app.walk,
                         taste: taste.note, scenes: sc.ui, start: app.startUi(.feed, picks.note)),
            playing: ask.playing, starting: p.starting, onRefresh: { Task { await app.refresh(pressed: true) } },
            onSelect: { f in
                let next = f(app.selection)
                // 026 AC-4: Your taste is taken once its scores land; until then the feed keeps the order it is in.
                if next.order == .taste, app.selection.order != .taste { chooseTaste(); return }
                if next.order != .taste { taste.clear() }
                let reach = next.range != app.selection.range && next.range != .all
                app.select(next)
                if reach { app.reach(next.range) }
            },
            onRebuild: { app.rebuild() }, onStop: { app.stopWalk() },
            // A track on an album opens the album, as Android's albumRoute.
            onOpen: { open($0.item) },
            onPlay: { e in p.play(feedRefs(Array(rows.drop { $0.key != e.item.key }), origin: origin), "Playing from your feed", e.item.key) },
            onLoad: { app.load($0) },
            onShare: { e in app.share(TrackRef(bandId: e.item.bandId, type: e.item.type, tralbumId: e.item.itemId, trackId: e.item.featuredTrackId, title: e.item.title, artist: e.item.artist, lead: true)) },
            onMarkHeard: { app.markHeard($0.item.key) }, onRetry: { app.retryFeed() },
            onLike: app.likeThis.map { ask in { e in ask(.release(type: e.item.type, id: e.item.itemId, albumId: e.item.albumId, title: e.item.title, artist: e.item.artist)) } },
            onTasteRetry: chooseTaste, header: header)
        // Ranking 1,500 stories on every press made a fifth of the frames late on Android: off the main thread, the last list showing meanwhile.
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
    private func chooseTaste() { taste.choose(app.connected?.fanId, keys) { var n = app.selection; n.order = .taste; n.reversed = false; app.select(n) } }
    private func open(_ i: FeedItem) {
        if i.type == "t", i.albumId > 0 { app.go(.album(type: "a", id: i.albumId, band: i.bandId, track: i.itemId)) } else { app.go(.album(type: i.type, id: i.itemId, band: i.bandId, track: i.featuredTrackId)) }
    }
}

nonisolated func unique(_ k: [String]) -> [String] { var seen = Set<String>(); return k.filter { seen.insert($0).inserted } }

/// What every list of recommended albums does on a press.
extension RecRow {
    var shared: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: itemId, trackId: trackId, title: title, artist: artist, lead: true) }
    var route: Route { .album(type: type, id: itemId, band: bandId, track: trackId) }
    var seed: LikeSeed { .release(type: type, id: itemId, albumId: 0, title: title, artist: artist) }
}

/// Spec 021: the server's nightly list. Drawing it asks Bandcamp for nothing; a press does (AC-3).
struct ForYouPage: View {
    let header: AnyView?
    private let app = AppModel.shared, p = Playing.shared
    /// Owned and wished as they were when the screen opened: a row hearted here stays until it is opened again.
    @State private var mine: Set<String>?
    @State private var asking = false
    @State private var scenes = ScenesUi()
    @State private var picks = PicksUi()

    var body: some View {
        let g = app.g, keys = app.recs.map(\.key), sc = scenes.resolve(app, keys), playing = p.ref?.releaseKey
        let view = app.recsView(app.recs, app.recSelection, mine: mine ?? [], playing: playing, scenes: sc.on)
        RecsScreen(
            s: RecsState(heading: "For you", standing: standing(view), view: view, selection: app.recSelection, scenes: sc.ui, start: app.startUi(.forYou, picks.note)), playing: playing, starting: p.starting,
            onRetry: { if !asking { asking = true; Task { await g.sync.list(force: true); asking = false } } },
            onSelect: { app.select($0(app.recSelection)) }, onOpen: { app.go($0.route) },
            onPlay: { r in p.play(app.started(Recs.refs(Array(view.rows.map(\.row).drop { $0.key != r.key }), origin: Origins.forYou), .forYou), "Playing from For you", r.key) },
            onQueue: { p.addToQueue(type: $0.type, id: $0.itemId, bandId: $0.bandId, title: $0.title, origin: Origins.forYou) }, onMarkHeard: { app.markHeard($0.key) },
            // A set made as another fan takes no hide (AC-15), so its rows do not swipe.
            onHide: app.hides, onLike: app.likeThis.map { ask in { ask($0.seed) } }, onShare: { app.share($0.shared) }, title: "Feed", header: header)
        // One frame or two of the bare background until the snapshot is read: drawing before it would flash what is owned.
        .opacity(mine == nil ? 0 : 1)
        .task { mine = Set((await current(g.db.mine.flow()) ?? []).map(\.key)); await g.sync.list() }
        .task(id: keys) { await scenes.load(app, keys) }
        .picks(picks, .forYou, app.recs.filter { $0.type == "a" }.map(\.key))
    }
    private func standing(_ v: RecView) -> RecStanding {
        guard let state = app.connected else { return RecStanding(note: nil, list: false) }
        let s = Recs.standing(state, drawable: v.drawable, now: nowMs(), online: app.online)
        return asking && !s.list ? RecStanding(note: nil, list: false, loading: true) : s
    }
}

extension AppModel {
    /// Not for me on a row: whether it took. Nil where the set here was made as another fan.
    var hides: ((RecRow) async -> Bool)? { connected == nil || connected?.negOther == true ? nil : { await self.hide($0) } }
}

/// Spec 032 AC-7: a radio's list, For you's screen under the radio's name. Owned albums stay in.
struct ScenePage: View {
    let id: Int64
    private let app = AppModel.shared, p = Playing.shared
    @State private var picks = PicksUi()
    var body: some View {
        let r = app.radio, list = r.list?.id == id ? r.list : nil
        let named = r.index?.scenes.first { $0.id == id }, own = app.ownRadios?.first { $0.id == id }
        let name = named?.name ?? own?.name ?? (list?.name.isEmpty == false ? list!.name : "Radio")
        let hit = named?.hit(own) ?? SceneHit(id: id, name: name, sentence: "", mine: own != nil, count: own?.count ?? 0)
        let playing = p.ref?.releaseKey, air = p.onAir
        let view = app.recsView(list.map { Scenes.order($0.rows, r.order, $0.released, r.seed) } ?? [], r.selection, mine: [], playing: playing)
        RecsScreen(
            s: RecsState(heading: name, standing: r.refused ? RecStanding(note: Like.line(.refused, online: app.online), list: false) : Scenes.standing(list, failed: r.listFailed, sentence: "", drawable: view.drawable),
                         view: view, selection: r.selection, announce: true, key: "scene/\(id)", choices: SceneOrder.allCases.map(\.label), chosen: SceneOrder.allCases.firstIndex(of: r.order) ?? 0),
            playing: playing, starting: p.starting, onRetry: { Task { await app.openScene(id) } }, onSelect: { r.selection = $0(r.selection) }, onOpen: { app.go($0.route) },
            onPlay: { row in p.startScene(id, name, Array(view.rows.map(\.row).drop { $0.key != row.key }), row.key) },
            onQueue: { p.addToQueue(type: $0.type, id: $0.itemId, bandId: $0.bandId, title: $0.title, origin: Origins.scene, scene: id, sceneName: name) }, onMarkHeard: { app.markHeard($0.key) },
            onHide: app.hides, onLike: app.likeThis.map { ask in { ask($0.seed) } }, onShare: { app.share($0.shared) },
            // Random again is a new shuffle; the others are one order each.
            onChoose: { i in r.order = SceneOrder.allCases[i]; r.seed = Int(Int32.random(in: .min ... .max)) },
            head: AnyView(RadioHead(h: hit, air: air, onKind: { if let i = Kinds.all.firstIndex(of: hit.place.kind) { app.go(.kind(i, sub: hit.place.sub)) } },
                                    onPlay: { if air.playing == id { p.pressRadio(hit) } else { p.playScene(hit, shown: list == nil ? nil : view.rows.map(\.row)) } })))
        .task(id: id) { if r.list?.id != id { await app.openScene(id) } }
        .radioPicks(picks, id, (list?.rows ?? []).filter { $0.type == "a" }.map(\.key))
    }
}

/// Spec 020 B, 027 AC-11: one Like this list, at its link record's id.
struct LikePage: View {
    let id: String
    private let app = AppModel.shared, p = Playing.shared
    /// This page's own list, held on its way out too, when the one in memory is already the next page's.
    @State private var own: LikeList?
    @State private var taste = TasteUi()
    @State private var scenes = ScenesUi()
    @State private var picks = PicksUi()

    var body: some View {
        let h = app.liking, l = h.list?.id == id ? h.list : own
        Group { if let l { list(l) } else { Color.clear.screenBackground() } }
            .onChange(of: h.list, initial: true) { _, new in
                if let new, new.id == id { own = new }
                // A link's page whose seed had a record already gives way to that record's page.
                if case .moved(let to) = Like.shown(new, id), app.paths[app.tab]?.last == .like(id) { app.showLike(to, from: id) }
            }
            // Nothing of a list is kept (027 AC-6): a page the one in memory is not for asks the server again from its record; with the record or the token gone, it leaves.
            .task(id: id) {
                guard case .other = Like.shown(h.list, id) else { return }
                let link = await app.g.links.one(id)
                if let link, app.connectedNow { app.startLike(id, LikeLinks.seed(link)) } else { app.back() }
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
        return RecsScreen(
            s: RecsState(heading: l.heading, standing: Like.standing(l, view.total, nowMs()), view: view, selection: h.selection, announce: true, key: id, order: order, taste: taste.note, scenes: sc.ui, start: app.startUi(.like, picks.note)),
            playing: playing, starting: p.starting,
            onRetry: { if let s = l.seed { app.startLike(id, s) } else if let link = l.link { app.likeLink(link, id: id) } },
            onSelect: { h.selection = $0(h.selection) }, onOpen: { app.go($0.route) },
            // A play from the list says the engine and the order it is in (027 AC-21), never the seed.
            onPlay: { r in p.play(app.started(Recs.refs(Array(view.rows.map(\.row).drop { $0.key != r.key }), origin: order.origin), .like, seeds: seeds), "Playing from Like this", r.key) },
            onQueue: { p.addToQueue(type: $0.type, id: $0.itemId, bandId: $0.bandId, title: $0.title, origin: order.origin) }, onMarkHeard: { app.markHeard($0.key) },
            onHide: app.hides, onLike: app.likeThis.map { ask in { ask($0.seed) } },
            onOrder: { wanted in if !wanted { taste.clear(); h.order = RecOrder() } else if order.taste { h.order = RecOrder(taste: true, reversed: !order.reversed) } else { choose() } },
            onTasteRetry: choose, onShare: { app.share($0.shared) })
        .task(id: tasteKeys) { if order.taste { await taste.follow(app.connected?.fanId, tasteKeys) } }
        .task(id: keys) { await scenes.load(app, keys) }
        .picks(picks, .like, albumKeys(tasteKeys), seeds: seeds)
    }
}

// ---- Collection, artist, fan: one list with orders and filters ----

/// What the three share: the choice, the taste line, the scenes, a slow order's reads and the ranked rows.
@MainActor @Observable final class ListHold<Row: Rankable & Equatable & Sendable> {
    var sel = ListSelection()
    var ranked: ListRanked<Row>?
    var status = Status.loading
    let taste = TasteUi(), scenes = ScenesUi(), slow = SlowUi(), picks = PicksUi()
    @ObservationIgnored private let app = AppModel.shared

    struct Ask: Equatable { var rows: [Row], sel: ListSelection, known: Known }
    func ask(_ rows: [Row], _ on: SceneOn) -> Ask {
        Ask(rows: rows, sel: sel, known: Known(owned: app.owned, heard: app.heard, followedFans: app.followedFans, buyers: app.buyers, taste: app.tasteScores, scenes: on))
    }
    func rank(_ a: Ask) async {
        let r = await offMain { ListRanking.rank(a.rows, a.sel, a.known) }
        if !Task.isCancelled { ranked = r }
    }
    /// 026 AC-4: Your taste is taken once its scores land; any other order at once, and a slow one reads what it misses.
    func select(_ f: (ListSelection) -> ListSelection, _ rows: [Row], _ keys: [String], after: Task<Void, Never>? = nil) {
        let next = f(sel)
        if next.order == .taste, sel.order != .taste { chooseTaste(keys); return }
        if next.order != .taste { taste.clear() }
        let changed = next.order != sel.order
        sel = next
        if changed { readSlow(rows, after: after) }
    }
    func chooseTaste(_ keys: [String]) { taste.choose(app.connected?.fanId, keys) { self.sel.order = .taste; self.sel.reversed = false } }
    func readSlow(_ rows: [Row], after: Task<Void, Never>? = nil) { slow.read(app, rows, sel.order, after: after) { self.status = $0 } }
    func keysCame(_ keys: [String]) async {
        if sel.order == .taste { await taste.follow(app.connected?.fanId, keys) }
        await scenes.load(app, keys)
    }
}

extension CollectionRow {
    var shared: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: itemId, trackId: featuredTrackId, title: title, artist: artist, lead: true) }
    var route: Route { .album(type: type, id: itemId, band: bandId, track: featuredTrackId) }
    var seed: LikeSeed { .release(type: type, id: itemId, albumId: albumId, title: title, artist: artist) }
}
private func playable(_ rows: [CollectionRow], _ origin: String, _ list: PickList) -> [TrackRef] {
    AppModel.shared.started(rows.filter { !$0.preorder && $0.featuredTrackId > 0 }.map {
        TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.itemId, trackId: $0.featuredTrackId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: true, albumId: $0.albumId, origin: origin)
    }, list)
}

/// Owned's or Wishlist's read outlives its page, so opening an album mid-read does not cut it.
@MainActor @Observable final class CollectionHold {
    static let shared = CollectionHold()
    var reading: Reading?
    var status = Status.ready
    @ObservationIgnored private(set) var job: Task<Void, Never>?
    @ObservationIgnored private var list: String?
    @ObservationIgnored private var running: UUID?

    /// Read when opened, never in the background: whole the first time, then newest back; a read still running from the last visit to this list goes on.
    func load(_ kind: Collections.Kind) {
        let name = CollectionStore.list(of: kind)
        if running != nil, list == name { return }
        job?.cancel()
        list = name; status = .ready; reading = nil
        let app = AppModel.shared, g = app.g, me = UUID()
        running = me
        let total = kind == .owned ? app.owned.count : app.wished.count
        job = Task {
            defer { if running == me { running = nil; reading = nil } }
            let fan: Int64
            switch await Who.fanId(g.press) { case .ok(let id): fan = id; case .fail(let f): if running == me { status = app.status(f) }; return }
            // The summary's count, read now: the wishlist is read whole once a day while the two differ.
            let listed = kind == .wishlist ? await g.db.mine.count(false) : nil
            guard let f = try? await g.collection.read(g.press, kind, fanId: fan, listed: listed, progress: { n in Task { @MainActor in if self.running == me { self.reading = Reading(done: n, of: max(n, total)) } } }) as Failure?? else { return }
            if f == .loggedOut { Session.shared.lapsed() }
            if running == me { status = app.status(f) }
        }
    }
    func stop() { job?.cancel(); running = nil; reading = nil }
}

struct CollectionRoot: View {
    private let app = AppModel.shared
    var body: some View {
        let header = AnyView(SegmentedControl(["Owned", "Wishlist", "Playlists", "Following"], selection: Binding(get: { app.collectionPart.rawValue }, set: { app.collectionPart = CollectionPart(rawValue: $0) ?? .owned })).padding(.top, 4))
        switch app.collectionPart {
        case .owned: CollectionPage(tab: .owned, header: header).id(CollectionPart.owned)
        case .wishlist: CollectionPage(tab: .wishlist, header: header).id(CollectionPart.wishlist)
        case .playlists: PlaylistsPage(header: header)
        case .following: FollowingPage(header: header)
        }
    }
}

struct CollectionPage: View {
    let tab: CollectionTab, header: AnyView
    private let app = AppModel.shared, p = Playing.shared, hold = CollectionHold.shared
    @State private var l = ListHold<CollectionRow>()
    @State private var rows: [CollectionRow] = []
    @State private var whole = false
    @State private var slowStatus: Status?

    var body: some View {
        let kind: Collections.Kind = tab == .owned ? .owned : .wishlist, list = CollectionStore.list(of: kind), db = app.g.db, pick: PickList = tab == .owned ? .owned : .wishlist
        let keys = unique(rows.map { Taste.key($0.key, $0.type, $0.albumId) }), sc = l.scenes.resolve(app, keys), ask = l.ask(rows, sc.on), items = l.ranked?.items ?? []
        CollectionScreen(
            s: CollectionState(tab: tab, rows: items, held: rows.count, total: tab == .owned ? app.owned.count : app.wished.count, counts: l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0),
                               selection: l.sel, status: slowStatus ?? hold.status, reading: hold.reading, slow: l.slow.reading, moreToRead: l.slow.more, taste: l.taste.note, whole: whole, scenes: sc.ui, start: app.startUi(pick, l.picks.note)),
            playing: p.ref?.releaseKey, starting: p.starting, onSelect: { l.select($0, rows, keys, after: hold.job) },
            onStop: { hold.stop(); l.slow.stop() }, onReadNext: { l.readSlow(rows, after: hold.job) }, onRetry: { slowStatus = nil; hold.load(kind); l.readSlow(rows, after: hold.job) },
            onOpen: { app.go($0.route) },
            onPlay: { r in
                let origin = tab == .owned ? Origins.collection : Origins.wishlist
                p.play(playable(Array(items.drop { $0.key != r.key }), l.sel.order == .taste ? Origins.taste(origin) : origin, pick), tab == .owned ? "Playing from your collection" : "Playing from your wishlist", r.key)
            },
            onArtist: { app.go(.band($0.bandId)) }, onLike: app.likeThis.map { ask in { ask($0.seed) } }, onShare: { app.share($0.shared) }, onTasteRetry: { l.chooseTaste(keys) }, header: header)
        // A heart taken off here takes the row with it.
        .environment(\.hearts, HeartUi(state: { p.heart($0) }, press: { item, _ in p.press(item, off: { Task { await db.collection.remove(list, item.key) } }) }))
        .task { hold.load(kind) }
        .reads(list, { await db.collection.flow(list) }) { rows = $0 }
        .reads(list, { await db.collection.readFlow(list) }) { whole = $0?.complete == true }
        .task(id: ask) { await l.rank(ask) }
        .task(id: keys) { await l.keysCame(keys) }
        .picks(l.picks, pick, albumKeys(keys))
        .onChange(of: l.status) { _, s in slowStatus = s == .ready ? nil : s }
    }
}

struct PlaylistsPage: View {
    let header: AnyView
    private let app = AppModel.shared
    var body: some View {
        let lists = app.g.playlists
        PlaylistsScreen(all: app.playlists ?? [], onCreate: { app.createPlaylist($0) }, onOpen: { app.go(.playlist($0.id)) }, onRename: { pl, name in Task { await lists.rename(pl.id, name) } },
                        onDelete: { pl in Task { await lists.delete(pl.id) } }, onPin: { ids in Task { await lists.pin(ids) } }, header: header)
    }
}

struct PlaylistPage: View {
    let id: String
    private let app = AppModel.shared, p = Playing.shared
    @State private var tracks: [PlaylistTrack]?
    @State private var held: [String: Release] = [:]
    @State private var plays: [Int64: Int] = [:]

    var body: some View {
        let lists = app.g.playlists, db = app.g.db, all = tracks ?? [], name = app.playlists?.first { $0.id == id }?.name
        let gone = Tracks.unplayable(all, held, plays: plays), ids = all.map(\.trackId)
        PlaylistScreen(
            name: name, tracks: all, playingTrack: p.ref?.trackId, starting: p.starting,
            onPlay: { i in
                guard all.indices.contains(i) else { return }
                p.play(all.dropFirst(i).filter { gone[$0.trackId] == nil }.map { TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.tralbumId, trackId: $0.trackId, title: $0.title, artist: $0.artist, artId: $0.artId, album: $0.album, origin: Origins.playlist) },
                       "Playing \(name ?? "")", "t\(all[i].trackId)")
            },
            onMove: { a, b in Task { await lists.moveTrack(id, from: a, to: b) } }, onRemove: { t in Task { await lists.remove(id, [t.trackId]) } },
            onRename: { n in Task { await lists.rename(id, n) } }, onDelete: { Task { await lists.delete(id) }; app.back() }, loading: app.playlists == nil || tracks == nil, unplayable: gone,
            onArtist: { app.go(.band($0.bandId)) }, onLike: app.likeThis.map { ask in { ask(.release(type: $0.type, id: $0.tralbumId, albumId: 0, title: $0.title, artist: $0.artist, album: $0.album)) } })
        .reads(id, { await lists.tracks(id) }) { tracks = $0 }
        .task(id: ids) {
            let rows = await db.cache.releasesFor(unique(all.map { "\($0.type)\($0.tralbumId)" }))
            let h = await offMain { Tracks.heldReleases(rows) }
            if !Task.isCancelled { held = h }
        }
        .reads(ids, { await db.play.playsFor(ids) }) { plays = Dictionary($0.map { ($0.trackId, $0.count) }, uniquingKeysWith: { a, _ in a }) }
    }
}

struct FollowingPage: View {
    let header: AnyView
    private let app = AppModel.shared
    @State private var order = FollowOrder.followed
    @State private var reversed = false
    @State private var status = Status.ready
    @State private var reading = false
    @State private var newest: [Int64: Int64] = [:]
    @State private var held: Set<Int64> = []
    @State private var slow = SlowUi()

    private func load() async {
        let g = app.g
        guard !reading else { return }
        switch await Who.fanId(g.press) {
        case .fail(let f): status = app.status(f)
        case .ok(let fan):
            reading = true; defer { reading = false }
            if let f = try? await g.following.read(g.press, fanId: fan) as Failure?? { status = app.status(f) }
        }
    }
    /// Most recent release reads each band's page, as a slow order: only on this choice, 800 a press.
    private func readSlow() {
        let missing = FollowingStore.missing(app.followed, .release, bandsHeld: held), g = app.g
        if missing.isEmpty { slow.more = 0; return }
        let batch = Array(missing.prefix(SlowOrder.perPress))
        slow.run {
            slow.reading = Reading(done: 0, of: batch.count)
            for (i, b) in batch.enumerated() {
                guard let r = try? await g.bands.band(g.background, b.bandId), !Task.isCancelled else { return }
                switch r.failure {
                case nil, .http, .shape: break
                case let f?: status = app.status(f); slow.more = max(0, missing.count - batch.count); return
                }
                // A dead band or a changed answer is kept as an empty row, so no later press asks again.
                if r.band == nil { await g.db.following.putBand(BandRow(bandId: b.bandId, projection: "", fetchedAt: nowMs())) }
                slow.reading = Reading(done: i + 1, of: batch.count)
            }
            slow.more = max(0, missing.count - batch.count)
        }
    }
    var body: some View {
        let db = app.g.db
        FollowingScreen(
            s: FollowingState(bands: FollowingStore.order(app.followed, order, reversed: reversed, newest: newest), order: order, reversed: reversed, status: status, slow: slow.reading, moreToRead: slow.more, reading: reading),
            onOrder: { o in if o == order { reversed.toggle() } else { order = o; reversed = false; if o == .release { readSlow() } } },
            onStop: { slow.stop() }, onReadNext: { readSlow() }, onRetry: { Task { await load() } }, onOpen: { app.go(.band($0.bandId)) }, header: header)
        .task { await load() }
        .task {
            for await rows in await db.following.bandsFlow() {
                held = Set(rows.map(\.bandId))
                newest = await offMain { Dictionary(rows.compactMap { r in BandStore.decode(r).map { (r.bandId, BandStore.newest($0)) } }.filter { $0.1 > 0 }, uniquingKeysWith: { a, _ in a }) }
            }
        }
    }
}

struct BandPage: View {
    let id: Int64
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
        let items = (band?.releases ?? []).map(BandItem.init), keys = unique(items.map { Taste.key($0.key, $0.type, $0.albumId) })
        let sc = l.scenes.resolve(app, keys), ask = l.ask(items, sc.on), rows = l.ranked?.items ?? [], origin = l.sel.order == .taste ? Origins.taste(Origins.band) : Origins.band
        BandScreen(
            s: BandState(band: band, label: label, status: l.status, rows: rows, held: items.count, counts: l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0), selection: l.sel,
                         owned: app.owned, slow: l.slow.reading, moreToRead: l.slow.more, taste: l.taste.note, scenes: sc.ui, start: app.startUi(.artist, l.picks.note)),
            playing: p.ref?.releaseKey, starting: p.starting, onPlayAll: { p.playReleases(rows.map(\.release), "Playing \(band?.name ?? "")", origin: origin) },
            onSelect: { l.select($0, items, keys) }, onStop: { l.slow.stop() }, onReadNext: { l.readSlow(items) }, onRetry: { Task { await load() } },
            onOpen: { app.go(.album(type: $0.type, id: $0.id, band: $0.bandId)) }, onPlay: { p.playReleases([$0], "Playing \($0.title)", origin: origin) }, onArtist: { app.go(.band($0.bandId)) },
            onReleaseArtist: { if $0.bandId != id { app.go(.band($0.bandId)) } },
            // An artist or a label is asked by the releases this page shows, its twenty newest.
            onLike: app.likeThis.map { ask in { if let b = band { ask(.band(b)) } } }, onLikeRelease: app.likeThis.map { ask in { ask(.release(type: $0.type, id: $0.id, albumId: 0, title: $0.title, artist: $0.artist)) } },
            onShare: { app.share(TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.id, trackId: 0, title: $0.title, artist: $0.artist, lead: true)) }, onTasteRetry: { l.chooseTaste(keys) })
        .task { if band == nil { await load() } }
        .task(id: ask) { await l.rank(ask) }
        .task(id: keys) { await l.keysCame(keys) }
        .picks(l.picks, .artist, albumKeys(keys))
    }
}

/// Spec 030 AC-8: a fan from Fans to follow, their purchases read a hundred a press as the person and kept on the phone for a while.
struct FanPage: View {
    let id: Int64
    private let app = AppModel.shared, p = Playing.shared
    @State private var l = ListHold<CollectionRow>()
    @State private var rows: [CollectionRow] = []
    @State private var complete: Bool?
    @State private var count: Int?
    @State private var job: Task<Void, Never>?
    @State private var run: UUID?

    /// Whole on the first open, a hundred a call, the count on a loading page; Stop keeps what landed and Download the rest runs it again.
    private func download() {
        if run != nil { return }
        let g = app.g, me = UUID()
        run = me; l.status = .loading
        job = Task {
            let f = try? await g.collection.openFan(g.press, id, progress: { n in Task { @MainActor in if run == me { count = n } } }) as Failure??
            if run == me { run = nil; count = nil }
            if let f { if f == .loggedOut { Session.shared.lapsed() }; l.status = app.status(f) } else { l.status = .ready }
        }
    }
    var body: some View {
        if let pick = app.allFans.first(where: { $0.fanId == id }) { page(pick) } else { Color.clear.screenBackground().onAppear { app.back() } }
    }
    private func page(_ pick: FanPick) -> some View {
        let list = CollectionStore.fanList(id), db = app.g.db, heard = app.heard
        let keys = unique(rows.map { Taste.key($0.key, $0.type, $0.albumId) }), sc = l.scenes.resolve(app, keys), ask = l.ask(rows, sc.on), items = l.ranked?.items ?? []
        let origin = l.sel.order == .taste ? Origins.taste(Origins.fan) : Origins.fan
        return FanPageScreen(
            s: FanPageState(name: pick.name, username: pick.username, imageId: pick.imageId, rows: items, status: l.status, more: complete == false, held: rows.count,
                            counts: l.ranked?.counts ?? ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0), selection: l.sel, taste: l.taste.note, slow: l.slow.reading, moreToRead: l.slow.more,
                            reading: count, total: pick.bought, scenes: sc.ui, start: app.startUi(.fan, l.picks.note)),
            playing: p.ref?.releaseKey, starting: p.starting, now: nowMs(), onFollow: { browse("https://bandcamp.com/\(pick.username)") }, onOpen: { app.go($0.route) },
            onPlay: { r in p.play(playable(Array(items.drop { $0.key != r.key }), origin, .fan), "Playing from \(pick.name)", r.key) }, onMore: { download() },
            isHeard: { Ranking.heard($0.key, $0.albumId, heard) }, onSelect: { l.select($0, rows, keys) }, onPlayAll: { p.play(playable(items, origin, .fan), "Playing from \(pick.name)", items.first?.key ?? "fan") },
            onShare: { app.share($0.shared) }, onMarkHeard: { app.markHeard($0.key) }, onLike: app.likeThis.map { ask in { ask($0.seed) } }, onTasteRetry: { l.chooseTaste(keys) },
            onStop: { job?.cancel(); l.slow.stop() }, onReadNext: { l.readSlow(rows) })
        .task { if job == nil { await app.g.collection.sweepFans(); download() } }
        .reads(list, { await db.collection.flow(list) }) { rows = $0 }
        .reads(list, { await db.collection.readFlow(list) }) { complete = $0?.complete }
        .task(id: ask) { await l.rank(ask) }
        .task(id: keys) { await l.keysCame(keys) }
        .picks(l.picks, .fan, albumKeys(keys))
    }
}
