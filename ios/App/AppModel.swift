import BPData
import BPHost
import BPLogic
import BPModel
import BPSync
import BPTheme
import BPUI
import SwiftUI

enum AppTab: Hashable { case home, feed, radio, collection, search }
enum FeedPart: Int { case feed, forYou }
enum CollectionPart: Int { case owned, wishlist, playlists, following }

/// What every page reads and what every press does: Android's MainActivity `App()`, less the drawing.
@MainActor @Observable final class AppModel {
    static let shared = AppModel()
    @ObservationIgnored let g = Bandpass.shared

    // ---- The tables, live ----
    var items: [FeedItem] = []
    var runs: [FeedRun] = []
    var fanNames: [Int64: String] = [:]
    var fanImages: [Int64: Int64] = [:]
    var heard: Set<String> = []
    var mine: [Mine] = []
    var owned: Set<String> = []
    /// Wished and not owned: what a heart fills for.
    var wished: Set<String> = []
    var mineKeys: Set<String> = []
    var mineBands: Set<Int64> = []
    var followed: [FollowedBandRow] = []
    var followedFans: Set<Int64> = []
    /// Buyer lists by item key, read once as the table changes.
    var buyers: [String: [Int64]] = [:]
    var recs: [RecRow] = []
    /// Nil until the first read, so a playlist opened cold says it is opening rather than gone.
    var playlists: [PlaylistSummary]?
    var recent: [LikeLink] = []
    var allFans: [FanPick] = []
    var hiddenFans: Set<Int64> = []
    var prefs = Prefs()
    var selection = Selection()
    var recSelection = RecSelection()
    /// The Bandpass server's standing as kept; a guest has none of it (037), so every page reads `connected`.
    private var standing: SyncState?
    var connected: SyncState? { guest ? nil : standing }
    var online = true
    var session: SessionState = Session.shared.current
    var tasteScores: [String: Int] = [:]
    var sceneCuts: [String: Int] = [:]
    /// 036: the picks held, by ask; each list's choice, which lists the person has chosen on, and the radios' one setting.
    var pickMap: [String: [String: Int64]] = [:]
    var starts: [PickList: Start] = [:]
    var chosenLists: Set<PickList> = []
    var radioStart = RadioStart.default
    /// 038: "Use with my other devices", and whether the app is in front (a background refresh starts it with no window); the connection follows both.
    var devices = Settings.devicesDefault
    var front = false

    // ---- Where the person is ----
    var tab = AppTab.home
    var paths: [AppTab: [Route]] = [:]
    var feedPart = FeedPart.feed
    var collectionPart = CollectionPart.owned
    var loginOpen = false
    /// Spec 037: whether a feed was ever read on this phone (nil until known), and Listen to radios pressed on the logged-out page.
    private var everRefreshed: Bool?
    private var listening = false
    /// Nil until the phone's own state is read, and nothing is drawn: a fan never sees the guest app flash.
    var shows: LoginRules.Shows? { everRefreshed.map { LoginRules.shows(session, everRefreshed: $0, listening: listening) } }
    var guest: Bool { shows == .guest }
    var playerOpen = false
    var queueOpen = false
    var note: TideNote?
    var adding: Adding?
    struct Adding: Identifiable { let id = UUID(); var what: String, refs: [TrackRef] }

    // ---- The feed's work ----
    var feedStatus = Status.ready
    var walk: Walk?
    @ObservationIgnored private var walkJob: Task<Void, Never>?
    /// A failed range walk or Rebuild: the feed's Retry runs it again, not a refresh.
    @ObservationIgnored private var retryWalk: (() -> Void)?
    @ObservationIgnored private var feedWorking = false

    // ---- Radio (specs 032, 034), held while the app runs ----
    let radio = RadioHold()
    let liking = LikeHold()
    @ObservationIgnored private var sharing = false
    @ObservationIgnored private var lastShared: Int64 = 0

    private init() {}

    private func watch<T: Sendable>(_ make: @escaping @Sendable () async -> AsyncStream<T>, _ take: @escaping @MainActor (T) -> Void) {
        Task { for await v in await make() { take(v) } }
    }

    /// Once a launch, the car's and a background refresh's included.
    func start() {
        let g = g, db = g.db
        Net.shared.watch()
        watch({ await db.feed.all() }) { self.items = $0 }
        watch({ await db.feed.runsFlow() }) { self.runs = $0 }
        watch({ await db.feed.fansFlow() }) { fans in
            self.fanNames = Dictionary(fans.map { ($0.fanId, $0.name) }, uniquingKeysWith: { a, _ in a })
            self.fanImages = Dictionary(fans.map { ($0.fanId, $0.imageId) }, uniquingKeysWith: { a, _ in a })
        }
        watch({ await db.play.heardFlow() }) { self.heard = Set($0) }
        watch({ await db.mine.flow() }) { rows in
            self.mine = rows; self.mineKeys = Set(rows.map(\.key))
            let owned = rows.filter(\.owned)
            self.owned = Set(owned.map(\.key)); self.wished = Set(rows.filter { !$0.owned }.map(\.key)); self.mineBands = Set(rows.map(\.bandId).filter { $0 > 0 })
        }
        watch({ await db.following.flow() }) { self.followed = $0 }
        watch({ await g.settings.following() }) { self.followedFans = $0 }
        // Thousands of lists to split: off the main thread.
        Task { for await rows in await db.cache.buyersFlow() { buyers = await Task.detached { SlowOrder.known(rows) }.value } }
        watch({ await db.recs.all() }) { self.recs = $0 }
        watch({ await g.playlists.all() }) { self.playlists = $0 }
        watch({ await g.links.listed() }) { self.recent = $0 }
        watch({ await g.fanPicks.changes() }) { self.allFans = $0 }
        watch({ await g.negatives.fans() }) { self.hiddenFans = $0 }
        watch({ await g.settings.prefs() }) { p in
            // "Updated …" reads the last refresh that landed, the background job's included; a line said before it is out of date.
            if p.refreshedAt != self.prefs.refreshedAt { self.feedStatus = FeedModel.landed(self.feedStatus) }
            self.prefs = p
            self.showing { self.everRefreshed = p.refreshedAt > 0 }
        }
        watch({ await g.settings.selection() }) { self.selection = $0 }
        watch({ await g.settings.recSelection() }) { self.recSelection = $0 }
        watch({ await g.taste.updates() }) { self.tasteScores = $0 }
        watch({ await g.sceneCuts.updates() }) { self.sceneCuts = $0 }
        watch({ await g.picks.updates() }) { self.pickMap = $0 }
        watch({ await g.settings.starts() }) { self.starts = $0 }
        watch({ await g.settings.chosen() }) { self.chosenLists = $0 }
        watch({ await g.settings.radioStart() }) { self.radioStart = $0 }
        watch({ await g.settings.devices() }) { self.devices = $0; self.linkChanged() }
        watch({ await g.settings.sync() }) { s in
            let changed = s?.fanId != self.standing?.fanId
            self.standing = s
            if changed { self.connectionChanged(); Playing.shared.link.disconnect() }
            self.linkChanged()
        }
        watch({ Net.shared.changes() }) { up in
            let back = up && !self.online
            self.online = up
            Playing.shared.player.networkChanged(online: up)
            // The background read of release details and the fan's radios stop at a lost connection and go on when it is back.
            if back { g.startBackfill(); self.connectionChanged() }
        }
        watch({ Session.shared.changes() }) { s in
            self.showing { self.session = s; if s != .lapsed { self.listening = false } }
        }
        connectionChanged()
    }

    func listen() { showing { listening = true } }
    /// The guest app and the full one each start at their own first page; what plays goes on (037 AC-5).
    private func showing(_ change: () -> Void) {
        let was = guest
        change()
        if guest == was { return }
        paths = [:]; tab = guest ? .radio : .home
        radio.startOver(); radio.selection = RecSelection()
        connectionChanged()
    }

    /// Once, when the first screen is drawn.
    func opened() {
        Task {
            let p = await g.settings.prefsNow()
            // Opening the app refreshes a feed older than five minutes (AC-7).
            if nowMs() - p.refreshedAt > 5 * 60_000 { await refresh(pressed: false) }
            // Someone who never logged in has no feed to read in the background.
            FeedSchedule.apply(await g.settings.prefsNow().refreshedAt > 0 && p.background)
            g.startBackfill()
        }
    }

    /// 038 AC-3: connected only with the switch on, a server login (a guest has none) and the app in front, or this device playing.
    func linkChanged() {
        let link = Playing.shared.link
        guard devices, connected != nil, front || link.role == .player else { link.disconnect(); return }
        if link.connected { return }
        Task { if let t = await g.remoteTransport(), devices, connected != nil, front || link.role == .player, !link.connected { link.connect(t) } }
    }

    /// Every time the app comes to the front; the sync itself keeps to once a minute.
    func cameToFront() {
        Task { await g.syncNow() }
        takeHandoff()
    }
    /// What the share sheet left for the app, taken once.
    func takeHandoff() {
        if let h = Handoff.take() { playerOpen = false; queueOpen = false; switch h.ask { case .open: openShared(h.text); case .like: likeShared(h.text) } }
    }

    // ---- Notices ----

    func say(_ text: String, _ action: String? = nil, _ onAction: (() -> Void)? = nil) { note = TideNote(text, action: action, onAction: onAction) }
    func failed(_ f: Failure?, _ words: String) -> String { failedLine(f, words, now: nowMs(), online: online) }
    func status(_ f: Failure?) -> Status { statusOf(f, now: nowMs(), online: online) }

    // ---- Getting about ----

    func go(_ r: Route) { paths[tab, default: []].append(r) }
    func back() { _ = paths[tab]?.popLast() }
    /// From the player or the queue: they close first, as on Android.
    func leavePlayer(to r: Route) { playerOpen = false; queueOpen = false; go(r) }
    func open(_ t: AppTab) { tab = t; paths[t] = [] }
    func openFeed(_ p: FeedPart) { feedPart = p; open(.feed) }
    func openCollection(_ p: CollectionPart) { collectionPart = p; open(.collection) }
    /// Opened from Home Radio starts over: its own page, and three others to discover (034 AC-2).
    func openRadio() { radio.startOver(); open(.radio) }

    // ---- The feed ----

    /// The fan's feed work, or why it cannot start: never a press that ends with no word.
    private func withFan(_ block: @Sendable (Int64) async -> RefreshResult) async -> RefreshResult {
        switch await Who.fanId(g.press) { case .ok(let me): await block(me); case .fail(let f): RefreshResult(failure: f) }
    }
    /// Another feed run (the background job) holds the feed: said to a press, never to the open's own refresh; the line is kept.
    private func landed(_ r: RefreshResult, _ before: Status, quiet: Bool = false) {
        if r.busy { feedStatus = before; if !quiet { say("The feed is already being read. Try again in a moment.") } } else { feedStatus = status(r.failure) }
    }
    private func feedRun(quiet: Bool = false, _ work: () async -> RefreshResult) async {
        if feedWorking { return }
        feedWorking = true; defer { feedWorking = false }
        let before = feedStatus
        retryWalk = nil; feedStatus = .loading
        landed(await work(), before, quiet: quiet)
    }
    func refresh(pressed: Bool) async { await feedRun(quiet: !pressed) { await g.refreshFeed(pressed ? g.press : g.background) } }
    func retryFeed() { if let r = retryWalk { r() } else { Task { await refresh(pressed: true) } } }
    func load(_ gap: FeedRun) {
        let g = g
        Task { await feedRun { await withFan { fan in (try? await g.feed.load(g.press, fanId: fan, gapBelow: gap)) ?? RefreshResult() } } }
    }

    private typealias Progress = @Sendable (Int64, Int64) -> Void
    /// A range walk or a Rebuild: one at a time, Stop cancels it, and what landed stays (AC-10).
    private func startWalk(_ block: @escaping @Sendable (Int64, @escaping Progress) async throws -> RefreshResult) {
        walkJob?.cancel(); retryWalk = nil
        walkJob = Task {
            let mine = UUID(); walkId = mine
            let r = await withFan { fan in
                (try? await block(fan) { done, of in Task { @MainActor in if self.walkId == mine { self.walk = Walk(done: done / 86_400, of: max(1, of / 86_400)) } } }) ?? RefreshResult(failure: nil)
            }
            guard walkId == mine else { return }
            walkId = nil; walk = nil
            if Task.isCancelled { return }
            landed(r, feedStatus)
            if r.failure != nil { retryWalk = { self.startWalk(block) } }
        }
    }
    @ObservationIgnored private var walkId: UUID?
    func stopWalk() { walkJob?.cancel(); walkId = nil; walk = nil }
    /// A range reaching past what is held walks back at the background pace; the store says when it is held already.
    func reach(_ range: FeedRange) {
        let g = g
        startWalk { fan, p in try await g.feed.reach(g.background, fanId: fan, until: nowMs() / 1000 - range.seconds, progress: p) }
    }
    func rebuild() {
        let g = g, now = nowMs() / 1000
        let floor = selection.range == .all ? (runs.last?.oldest ?? now - 30 * 86_400) : now - selection.range.seconds
        startWalk { fan, p in try await g.feed.rebuild(g.background, fanId: fan, floor: floor, progress: p) }
    }
    func select(_ s: Selection) { selection = s; Task { await g.settings.selection(s) } }
    func select(_ s: RecSelection) { recSelection = s; Task { await g.settings.recSelection(s) } }

    // ---- Small presses ----

    func markHeard(_ key: String) { let db = g.db; Task { await db.play.heard([Heard(key: key, at: nowMs())]) } }

    /// The system's share sheet with the item's page; the link is read for this press and not kept. One at a time.
    func share(_ ref: TrackRef) {
        if sharing { return }
        sharing = true
        Task {
            defer { sharing = false }
            say("Getting the link…")
            let asked = note?.id
            let r = await Tracks.share(g.releases, ref)
            if note?.id == asked { note = nil }
            switch r { case .ok(let text): ShareSheet.show(text); case .fail(let f): say(failed(f, "Couldn't share this")) }
        }
    }

    // ---- Playlists ----

    /// An add offers Undo; a press on a filled playlist takes the tracks out instead (AC-27).
    func toggle(_ p: PlaylistSummary, _ refs: [TrackRef]) {
        let lists = g.playlists
        Task {
            let added = await lists.toggle(p.id, refs)
            note = nil
            if !added.isEmpty { say("Added to \(p.name)", "Undo") { Task { await lists.remove(p.id, added) } } }
        }
    }
    func createPlaylist(_ name: String, _ refs: [TrackRef] = []) {
        let lists = g.playlists
        Task {
            guard let id = await lists.create(name, first: refs) else { return }
            // Undo of a playlist made for this add takes the playlist away too, not only the tracks.
            if !refs.isEmpty { say("Added to \(name)", "Undo") { Task { await lists.delete(id) } } }
        }
    }

    // ---- Not for me (021) and fans to follow (030) ----

    /// Stored at once, then the notice with Undo; it teaches the lists and hides nothing. Whether it took.
    func hide(_ row: RecRow) async -> Bool {
        guard let fan = connected?.fanId else { return false }
        let n = g.negatives
        guard took(await n.hide(row.key, fan: fan)) else { return false }
        say("Not for me: \(row.title)", "Undo") { Task { await n.restore(row.key); await self.g.syncNow() } }
        Task { await g.syncNow() }
        return true
    }
    func hideFan(_ f: FanPick) {
        guard let fan = connected?.fanId else { return }
        let n = g.negatives
        Task {
            guard took(await n.hideFan(f.fanId, fan: fan)) else { return }
            say("Removed \(f.name)", "Undo") { Task { await n.restoreFan(f.fanId); await self.g.syncNow() } }
            await g.syncNow()
        }
    }
    private func took(_ h: Hid) -> Bool {
        switch h {
        case .done: return true
        case .full: say("Not for me is full."); return false
        case .notYours: say("This phone's Not for me list belongs to another Bandcamp account."); return false
        }
    }
    var fansLeft: [FanPick] { allFans.filter { !hiddenFans.contains($0.fanId) } }

    // ---- What a list of recommended albums is drawn from ----

    func recsView(_ rows: [RecRow], _ sel: RecSelection, mine: Set<String>, playing: String?, scenes: SceneOn = SceneOn()) -> RecView {
        // A guest's phone may hold a fan's lists: none of them is read for a guest.
        guest ? Recs.view(rows, sel, RecFacts(mine: [], heard: [], playing: playing, bands: [])) :
        Recs.view(rows, sel, RecFacts(mine: mine, heard: heard, playing: playing, bands: mineBands.union(followed.map(\.bandId)), scenes: scenes))
    }

    // ---- Shared text and links (020 AC-23) ----

    /// "More like this" on a shared link, or the Search page's pasted one. Anything that is not a link is answered in one sentence that does not repeat it.
    func likeShared(_ text: String) {
        let link = Search.shared(text)
        Task {
            let now = nowMs()
            let held = await current(g.settings.sync()) ?? nil
            if shows != .full { say(Like.loggedOut) }
            else if held == nil { say(Like.notConnected) }
            else if link == nil { say(Like.notALink) }
            // Another app sharing again and again would spend the person's Bandcamp calls: one shared link a half minute.
            else if now - lastShared < 30_000 { say(Like.sharedSoon) }
            else if let link { lastShared = now; likeLink(link) }
        }
    }
    /// "Open" on a shared link: found by Bandcamp's search and opened on its page; what cannot be found opens in the browser.
    func openShared(_ text: String) {
        Task {
            if shows != .full { say(Like.loggedOut); return }
            guard let link = Search.shared(text) else { say(Like.notALink); return }
            switch await Search.lookup(g.press, link) {
            case .ok(let hit?):
                switch hit.kind {
                case .album: go(.album(type: "a", id: hit.id, band: hit.bandId))
                case .track: go(.album(type: "t", id: hit.id, band: hit.bandId))
                default: go(.band(hit.bandId))
                }
            case .ok(nil): browse("https://\(link.host)\(link.path)")
            case .fail(let f):
                // The browser would be as offline as the app: say why, and keep the link for Retry.
                switch f { case .network, .paused: offer(f, text); default: browse("https://\(link.host)\(link.path)") }
            }
        }
    }
    private func offer(_ f: Failure, _ text: String) { say(failed(f, "Couldn't open this link"), "Retry") { self.openShared(text) } }

    // ---- The session ----

    /// A login just passed: what opening the app does, which the logged-out open could not.
    func loggedIn() { feedStatus = .ready; opened(); Task { await g.syncNow() } }
    /// Ends the session only; everything kept stays.
    func logOut() { let e = g.engine; Task { await e.logOut(session: .shared) } }
}

@MainActor func browse(_ url: String) { if let u = URL(string: url) { UIApplication.shared.open(u, options: [:], completionHandler: nil) } }

/// The system's share sheet over whatever is on top.
@MainActor enum ShareSheet {
    static func show(_ text: String) {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
        guard var top = scene?.keyWindow?.rootViewController else { return }
        while let p = top.presentedViewController { top = p }
        top.present(UIActivityViewController(activityItems: [text], applicationActivities: nil), animated: true)
    }
}
