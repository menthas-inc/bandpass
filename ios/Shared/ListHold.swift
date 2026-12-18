import BPData
import BPHost
import BPLogic
import BPModel
import BPUI
import SwiftUI

// What the pages of lists read and hold, on the phone and on the Mac; each draws them its own way.

/// A screen's table, read while it is drawn.
extension View {
    func reads<T: Sendable>(_ id: some Equatable & Sendable = 0, _ make: @escaping @Sendable () async -> AsyncStream<T>, _ take: @escaping @MainActor (T) -> Void) -> some View {
        task(id: id) { for await v in await make() { take(v) } }
    }
}

/// Off the main thread: ranking thousands of rows on every press made frames late on Android too.
func offMain<T: Sendable>(_ f: @escaping @Sendable () -> T) async -> T { await Task.detached(priority: .userInitiated) { f() }.value }

extension AppModel {
    func like(_ seed: LikeSeed) { likeThis?(seed) }
    var connectedNow: Bool { connected != nil }
}

func feedRefs(_ from: [FeedItem], origin: String = Origins.feed) -> [TrackRef] {
    AppModel.shared.started(from.filter { $0.featuredTrackId > 0 }.map {
        TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.itemId, trackId: $0.featuredTrackId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: true, albumId: $0.albumId, origin: origin)
    }, .feed)
}

nonisolated func unique(_ k: [String]) -> [String] { var seen = Set<String>(); return k.filter { seen.insert($0).inserted } }

/// What every list of recommended albums does on a press.
extension RecRow {
    var shared: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: itemId, trackId: trackId, title: title, artist: artist, lead: true) }
    var route: Route { .album(type: type, id: itemId, band: bandId, track: trackId) }
    var seed: LikeSeed { .release(type: type, id: itemId, albumId: 0, title: title, artist: artist) }
}

extension AppModel {
    /// Not for me on a row: whether it took. Nil where the set here was made as another fan.
    var hides: ((RecRow) async -> Bool)? { connected == nil || connected?.negOther == true ? nil : { await self.hide($0) } }
}

/// What the three share: the choice, the taste line, the scenes, a slow order's reads and the ranked rows.
@MainActor @Observable final class ListHold<Row: Rankable & Equatable & Sendable> {
    var sel = ListSelection()
    var ranked: ListRanked<Row>?
    var status = Status.loading
    let taste = TasteUi(), scenes = ScenesUi(), slow = SlowUi(), picks = PicksUi()
    @ObservationIgnored private let app = AppModel.shared

    struct Ask: Equatable { var rows: [Row], sel: ListSelection, known: Known }
    /// `playing` and `bands`: the Mac's; the phone passes neither and ranks as before.
    func ask(_ rows: [Row], _ on: SceneOn, playing: String? = nil, bands: Set<Int64> = []) -> Ask {
        Ask(rows: rows, sel: sel, known: Known(owned: app.owned, heard: app.heard, followedFans: app.followedFans, buyers: app.buyers, taste: app.tasteScores, scenes: on,
                                               playing: playing, followedBands: bands))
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
func playable(_ rows: [CollectionRow], _ origin: String, _ list: PickList) -> [TrackRef] {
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
