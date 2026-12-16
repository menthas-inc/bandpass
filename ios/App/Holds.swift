import BPData
import BPHost
import BPLogic
import BPModel
import BPSync
import SwiftUI

/// Radio's radios, held while the app runs and never synced (032 AC-10).
@MainActor @Observable final class RadioHold {
    var index: SceneIndex?
    @ObservationIgnored var tag = ""
    /// false: the server has no atlas yet; nil: not known yet.
    var atlas: Bool?
    /// A radio's list order and, for Random, its shuffle's seed: the person's last choice, for every radio this visit.
    var order = SceneOrder.supporters
    var seed = 0
    var mine: [MyScene]?
    var failed = false
    var refused = false
    @ObservationIgnored var mineTag = ""
    /// Whose `mine` is, and whether the server has answered for it since the app started: until then it is the phone's copy (034).
    @ObservationIgnored var mineOf: Int64?
    @ObservationIgnored var mineAsked = false
    /// The three to discover, picked when Radio is opened from Home and kept until it is opened again.
    var discover: [Int64] = []
    /// The play counts as they were when Radio was opened: a first play would else draw Your usual over the row just pressed.
    var plays: [ScenePlay]?
    var query = ""
    /// The radio's list last opened, and whether its last ask failed.
    var list: SceneRadio?
    var listFailed = false
    @ObservationIgnored var wanted: Int64 = -1
    var selection = RecSelection()
    /// The radio being asked for by a press on Play.
    var starting: Int64?

    func startOver() { query = ""; discover = []; plays = nil }
    func forgetMine() { mineOf = nil; mine = nil; mineTag = ""; discover = [] }
}

/// The Like this list and its press (020, 027): one list, the last one asked for, with the link record it is for. Never stored.
@MainActor @Observable final class LikeHold {
    var list: LikeList?
    var selection = RecSelection()
    var order = RecOrder()
    /// Owned as it was at the press: what the list on screen left out (AC-11).
    var owned: Set<String> = []
    @ObservationIgnored var job: Task<Void, Never>?
}

extension AppModel {
    // ---- Radio ----

    func connectionChanged() {
        let fan = connected?.fanId
        Task {
            await holdScenes(fan)
            if fan != nil, online, !radio.mineAsked { await loadMine() }
        }
    }

    /// 034 AC-5: what the phone keeps of Radio, read once a start and a fan: the names for everyone, and the own radios of `fan` alone.
    private func holdScenes(_ fan: Int64?) async {
        if radio.index == nil, let kept = await g.sceneNames.read(), let index = await Task.detached(operation: { Wire.sceneNames(kept.text) }).value, radio.index == nil {
            radio.tag = kept.head; radio.atlas = true; radio.index = index
        }
        guard let fan, radio.mineOf != fan else { return }
        radio.mineOf = fan; radio.mineAsked = false; radio.mineTag = ""; radio.mine = nil
        guard let kept = await g.sceneMine.read() else { return }
        let head = kept.head.split(separator: " ", maxSplits: 1, omittingEmptySubsequences: false)
        if head.first.map(String.init) == "\(fan)", radio.mineOf == fan, radio.mine == nil, let mine = Wire.sceneMine(kept.text) {
            radio.mineTag = head.count > 1 ? String(head[1]) : ""; radio.mine = mine
        }
    }

    /// The fan's own radios, asked with the kept copy's tag.
    private func loadMine() async {
        guard let fan = radio.mineOf else { return }
        let tag = radio.mineTag
        let r = await g.sync.scenes { s, t in await s.sceneMine(token: t, tag: tag) }
        guard radio.mineOf == fan else { return }
        switch r {
        case .ok(let v):
            radio.mineAsked = true
            switch v {
            case .fresh(let tag, let value, let raw): radio.mine = value; radio.mineTag = tag; await g.sceneMine.keep("\(fan) \(tag)", raw)
            case .same: if radio.mine == nil { radio.mineTag = ""; radio.mine = [] }
            case .none: radio.mine = []; radio.mineTag = ""; await g.sceneMine.forget()
            }
        case .unreachable: radio.failed = true
        case .refused: radio.refused = true
        }
    }

    /// The index once an open, asked with the kept copy's tag, and the fan's own radios beside it (AC-10).
    func loadScenes() async {
        radio.failed = false; radio.refused = false
        if radio.plays == nil { radio.plays = guest ? [] : await current( g.db.scenePlays.all()) ?? [] }
        let tag = radio.tag
        switch await g.sync.radios(guest: guest, { s, t in await s.sceneNames(token: t, tag: tag) }) {
        case .ok(let v):
            switch v {
            case .fresh(let tag, let value, let raw): radio.index = value; radio.tag = tag; radio.atlas = true; await g.sceneNames.keep(tag, raw)
            case .same: radio.atlas = true
            case .none: radio.index = nil; radio.tag = ""; radio.atlas = false; await g.sceneNames.forget()
            }
        case .unreachable: radio.failed = true
        case .refused: radio.refused = true; return
        }
        if connected != nil { await loadMine() }
    }

    /// The fan's own radios as Radio draws them: none without a connection, nil while not known yet.
    var ownRadios: [MyScene]? { connected == nil ? [] : radio.mine }

    func otherRadios() {
        let index = radio.index?.scenes ?? [], mine = ownRadios ?? [], guest = guest
        Task {
            let played = guest ? [] : Set((await current( g.db.scenePlays.all()) ?? []).map(\.sceneId))
            radio.discover = Kinds.discover(index, mine, played: played)
        }
    }

    func sceneRadio(_ id: Int64) async -> SceneRadio? {
        switch await g.sync.radios(guest: guest, { s, t in await s.sceneRadio(token: t, id: id) }) {
        case .ok(let v): return v
        case .refused: radio.refused = true; return nil
        case .unreachable: return nil
        }
    }

    /// A radio's list, asked on its page's open and its Retry; an answer for a radio no longer wanted is dropped (AC-7).
    func openScene(_ id: Int64) async {
        radio.wanted = id; radio.listFailed = false
        if radio.list?.id != id { radio.list = nil }
        let got = await sceneRadio(id)
        guard radio.wanted == id else { return }
        if let got { radio.list = got } else { radio.listFailed = true }
    }

    /// 034 AC-7: `ref` does not belong in the radio it plays from: kept here until the server took it, for the atlas's next build.
    func misfit(_ ref: TrackRef, _ why: String?) {
        Task {
            await g.db.play.queueMisfit(QueuedMisfit(scene: ref.scene, name: ref.sceneName, key: ref.releaseKey, track: ref.trackId, at: nowMs(), reason: why))
            say("Noted: not \(ref.sceneName)")
            await g.syncNow()
        }
    }

    func disconnect() {
        // The fan's own radios go with the token (034), in memory and on the phone; first, so the next fan's are not taken with them.
        radio.forgetMine()
        Task { await g.sceneMine.forget(); await g.sync.disconnect() }
    }

    // ---- Like this ----

    private func put(_ id: String, _ f: (inout LikeList) -> Void) { if liking.list?.id == id { f(&liking.list!) } }

    /// A thin seed's buyers (AC-24): the list the phone already holds, else its first page, one call at the press pace; never kept.
    nonisolated private static func buyersOf(_ g: Bandpass, _ type: String, _ id: Int64) async -> Got<[Int64]> {
        let held = await g.db.cache.buyers(["\(type)\(id)"]).first.map { $0.fanIds.split(separator: ",").compactMap { Int64($0) } } ?? []
        if !held.isEmpty { return .ok(held) }
        return await Collectors.fetch(g.press, type: type, id: id, pages: 1).then { .ok($0.fanIds) }
    }

    private func askLike(_ id: String, _ seed: LikeSeed) async {
        let g = g
        let owned = Set((await current( g.db.mine.flow()) ?? []).filter(\.owned).map(\.key))
        // The person's own id never goes up with a seed's buyers: the token's fan, which is the logged-in one, known even before Bandcamp is first asked who is logged in.
        let me = connected?.fanId ?? g.fan
        let out = await Like.ask(seed, me: me, like: { await g.sync.like($0, buyers: $1) }, buyers: { await Self.buyersOf(g, $0, $1) },
                                 cut: { Like.rows($0, seed, owned) }, onThin: { Task { @MainActor in self.put(id) { if $0.asking != nil { $0.asking = Like.thin } } } })
        if Task.isCancelled { return }
        switch out {
        case .listed(let l):
            // The answer's own words for what it answered name the link and head the list (027 AC-10, AC-12); with none, the phone's own.
            let named = seed.named(title: l.title, artist: l.artist, what: l.what)
            await g.links.named(id, title: named.title, artist: named.artist, what: named.what)
            if Task.isCancelled { return }
            liking.owned = owned
            put(id) { $0 = LikeList(heading: named.heading, seed: seed, asking: nil, rows: l.rows, builtAt: l.builtAt, id: id, page: l.page) }
        case .none(let why): put(id) { $0.asking = nil; $0.line = Like.line(why, online: online); $0.retry = why.retry }
        // Bandcamp would not give the buyer list: its own words, a pause's or a changed answer's.
        case .unread(let f):
            put(id) {
                $0.asking = nil
                switch f {
                case .paused: $0.retry = false; $0.line = failed(f, Like.buyersUnread)
                case .loggedOut: $0.retry = false; $0.line = Like.loggedOut
                case .shape: $0.retry = false; $0.line = Like.buyersChanged
                default: $0.retry = true; $0.line = failed(f, Like.buyersUnread)
                }
            }
        }
    }

    /// One ask at a time: `first` is the list in memory from here on, and whatever was being asked stops.
    private func ask(_ first: LikeList, _ block: @escaping @MainActor () async -> Void) {
        liking.job?.cancel(); liking.list = first
        liking.job = Task { await block() }
    }

    /// 027 AC-11: a list's page, at its record's id, on a stack once: one further down takes the pages over it away with it. `from`: a link's page that gives way to its record's.
    func showLike(_ id: String, from: String? = nil) {
        playerOpen = false; queueOpen = false
        var path = paths[tab] ?? []
        if let at = path.firstIndex(of: .like(id)) ?? from.flatMap({ path.lastIndex(of: .like($0)) }) { path.removeSubrange(at...) }
        paths[tab] = path + [.like(id)]
    }

    /// The record's list, asked for now. Retry keeps that seed's last list under its line; another seed starts with none.
    func startLike(_ id: String, _ seed: LikeSeed) {
        var l = liking.list.flatMap { $0.id == id && $0.seed == seed ? $0 : nil } ?? LikeList(heading: seed.heading, seed: seed, id: id)
        l.asking = Like.asking; l.line = nil; l.retry = false
        ask(l) { await self.askLike(id, seed) }
    }

    /// Offered only while a token is there (AC-26): with none every page is handed nil, and draws nothing.
    var likeThis: ((LikeSeed) -> Void)? {
        connected == nil ? nil : { seed in
            if seed.seeds.isEmpty { return }
            Task { let id = await self.g.links.asked(seed); self.startLike(id, seed); self.showLike(id) }
        }
    }

    /// A shared or pasted link (AC-23): found with Bandcamp's search at the press pace, three calls at most, then asked like any seed. `id`: its page's, open
    /// at once on the lookup's own line; a seed already linked keeps its own record, and the page moves to it.
    func likeLink(_ link: SeedLink, id: String = LikeLinks.newId()) {
        func tell(_ line: String, retry: Bool = false) { put(id) { $0 = LikeList(heading: "Like this", seed: nil, link: link, asking: nil, line: line, retry: retry, id: id) } }
        func fail(_ f: Failure) {
            switch f {
            case .shape: tell(Like.searchChanged)
            case .paused, .loggedOut: tell(statusText(status(f), Like.lookupFailed) ?? Like.lookupFailed)
            default: tell(statusText(status(f), Like.lookupFailed) ?? Like.lookupFailed, retry: true)
            }
        }
        ask(LikeList(heading: "Like this", seed: nil, link: link, asking: Like.looking, id: id)) { [g] in
            let hit: SearchHit
            switch await Search.lookup(g.press, link) {
            case .fail(let f): fail(f); return
            case .ok(nil): tell(link.kind == "b" ? Like.artistMiss : Like.miss); return
            case .ok(let h?): hit = h
            }
            let seed: LikeSeed
            switch hit.kind {
            case .album: seed = .release(type: "a", id: hit.id, albumId: 0, title: hit.name, artist: hit.bandName)
            case .track: seed = .release(type: "t", id: hit.id, albumId: hit.albumId, title: hit.name, artist: hit.bandName)
            default:
                // An artist or a label is asked by its releases: one discography read, kept as the artist's page keeps it.
                guard let read = try? await g.bands.band(g.press, hit.bandId) else { return }
                guard let band = read.band, !band.releases.isEmpty else { if let f = read.failure { fail(f) } else { tell(Like.noReleases) }; return }
                seed = .band(band)
            }
            let record = await g.links.asked(seed, id: id)
            if Task.isCancelled { return }
            self.put(id) { $0 = LikeList(heading: seed.heading, seed: seed, id: record, from: record == id ? "" : id) }
            await self.askLike(record, seed)
        }
        showLike(id)
    }
}
