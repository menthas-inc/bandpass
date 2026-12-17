import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPSync
import Foundation

/// The app's one graph: the database, the engine and the pacer every Bandcamp call goes through (AC-32). The screens, the car and the background refresh all use this one.
@MainActor final class Bandpass {
    static let shared = Bandpass()

    let engine = Engine()
    nonisolated let db: Database
    nonisolated let pacer: Pacer
    nonisolated let settings: BPData.Settings
    nonisolated let fetchers: Fetchers
    nonisolated let feed: FeedStore
    nonisolated let collection: CollectionStore
    nonisolated let following: FollowingStore
    nonisolated let bands: BandStore
    nonisolated let playlists: Playlists
    nonisolated let negatives: Negatives
    nonisolated let links: LikeLinks
    nonisolated let fanPicks: FanPicks
    /// 034: Radio's names and the fan's own radios as the server last sent them.
    nonisolated let sceneNames: KeptAnswer, sceneMine: KeptAnswer
    nonisolated let sync: HeardSync
    /// 026 and 033: the fan's scores and each list's scene cuts, held in memory for as long as the app runs.
    nonisolated let taste: TasteScores, sceneCuts: TasteScores
    /// 036: the track each list's albums start on, held in memory for as long as the app runs.
    nonisolated let picks: PickBook
    nonisolated let backfill = Backfill()

    private init() {
        let folder = URL.applicationSupportDirectory.appending(path: "Bandpass", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // A database that cannot be opened leaves the app nothing to show and nothing to lose by stopping: memory would look like an empty collection.
        db = try! Database(url: folder.appending(path: "bandpass.db"))
        let engine = engine, db = db
        var caller: any Caller = engine, reload: @Sendable () async -> Void = { await engine.reload() }
        #if DEBUG
        if Self.demo { caller = Offline(); reload = {} }
        #endif
        pacer = Pacer(caller: caller, store: SQLitePacingStore(db), reload: reload)
        settings = BPData.Settings(file: folder.appending(path: "settings.json"), box: KeychainBox())
        fetchers = Fetchers(
            feedOlder: { await Feed.older($0, fanId: $1, olderThanSeconds: $2) },
            release: { await Releases.fetch($0, type: $1, id: $2, bandId: $3).then(Releases.parse) },
            buyers: { await Collectors.fetch($0, type: $1, id: $2) },
            collection: { await Collections.fetch($0, kind: $1, fanId: $2, cursor: $3, nowMs: $4) },
            following: { await Following.fetch($0, fanId: $1, cursor: $2, nowMs: $3) },
            band: { await Bands.fetch($0, bandId: $1) },
            summary: { await Summary.fetch($0) })
        feed = FeedStore(db, fetchers: fetchers)
        collection = CollectionStore(db, fetchers: fetchers)
        following = FollowingStore(db, fetchers: fetchers)
        bands = BandStore(db, fetchers: fetchers)
        playlists = Playlists(db)
        negatives = Negatives(db, owner: settings.negativesFan)
        links = LikeLinks(db)
        fanPicks = FanPicks(file: folder.appending(path: "fans.json"))
        sceneNames = KeptAnswer(file: folder.appending(path: "scene-names.txt"))
        sceneMine = KeptAnswer(file: folder.appending(path: "scene-mine.txt"))
        // The address is the build's (Config/Local.xcconfig); with none the app sends nothing.
        let host = Self.syncHost
        let sync = HeardSync(server: host.isEmpty ? nil : HttpServer(base: "https://\(host)"), store: settings.syncStore, heard: HeardTable(db), lists: playlists,
                             listens: ListenLog(db), negatives: negatives, recs: RecTable(db, picks: fanPicks), actions: ActionOutbox(db), misfits: MisfitOutbox(db))
        self.sync = sync
        taste = TasteScores({ await sync.taste($0) }, online: { Net.shared.online })
        sceneCuts = TasteScores({ await sync.sceneAlbum($0) }, online: { Net.shared.online })
        picks = PickBook { ask, keys in await sync.picks(ask, keys) }
    }

    static var syncHost: String {
        #if DEBUG
        if demo { return "" }
        #endif
        return Bundle.main.object(forInfoDictionaryKey: "SyncHost") as? String ?? ""
    }

    #if DEBUG
    /// `-demo` (debug builds only): a session of a made-up fan, and every call to Bandcamp or the server answers "no connection" inside the process. The one place that says so.
    nonisolated static let demo = ProcessInfo.processInfo.arguments.contains("-demo")
    private struct Offline: Caller { func call(_ request: Request) async -> Reply { Reply(id: 0, status: 0) } }
    #endif

    /// 038: the held connection to the other devices, nil with no server, no token or no id (a guest has no token).
    func remoteTransport() async -> HttpRemote? {
        let host = Self.syncHost
        guard !host.isEmpty, let server = HttpServer(base: "https://\(host)"), await settings.syncStore.token() != nil else { return nil }
        return server.remote(token: { [store = settings.syncStore] in await store.token() }, device: await settings.deviceId(), name: Native.kind)
    }

    /// The person's own press: one second apart.
    nonisolated var press: Call { let p = pacer; return { await p.call($0, pace: .press) } }
    /// Work the person did not press: two seconds apart.
    nonisolated var background: Call { let p = pacer; return { await p.call($0, pace: .background) } }

    /// The fan logged in to Bandcamp on this phone, when the app knows.
    nonisolated var fan: Int64? { if case .in(let id) = Session.shared.current { id } else { nil } }

    /// One sync from a trigger. A failure is the Settings line's to say and the next trigger's to retry.
    nonisolated func syncNow() async { _ = await sync.run(fan: fan) }

    nonisolated func refreshFeed(_ call: @escaping Call) async -> RefreshResult {
        (try? await BPData.refreshFeed(call, fetchers: fetchers, db: db, settings: settings, store: feed,
                                       session: SessionHooks(loggedIn: { Session.shared.loggedIn(fanId: $0) }, lapsed: { Session.shared.lapsed() }))) ?? RefreshResult()
    }

    /// The background read of release details (BG-03); nothing when one runs already.
    nonisolated func startBackfill() {
        let settings = settings
        _ = backfill.start(prefs: { await settings.prefsNow() }, store: feed, call: background)
    }

    /// A release read through the cache, at the press pace.
    nonisolated var releases: ReleaseSource {
        let db = db, press = press
        return ReleaseSource(cached: { await db.cache.release($0) }, store: { await db.cache.putRelease($0) },
                             fetch: { await Releases.fetch(press, type: $0, id: $1, bandId: $2) }, parse: { Releases.parse($0) }, pages: { Releases.pages($0) }, now: { wallClockMs() })
    }
}

/// The player and what hangs on it, one for the screens, the lock screen and the car.
extension Bandpass {
    nonisolated func makeHearts() -> Hearts {
        let db = db
        return Hearts(.init(mine: { await db.mine.one($0) }, putMine: { await db.mine.put($0) }, removeMine: { await db.mine.remove($0) }, queueAction: { await db.play.queueAction($0) },
                            fanId: { await Who.fanId($0) },
                            set: { call, fan, type, id, band, on in await Wishlist.set(call, fanId: fan, itemType: type, itemId: id, bandId: band, on: on).then { _ in .ok(on) } }))
    }

    /// The purchase to ask `ref`'s MP3 V0 streams of: its row in the owned list (release, else the track alone, else its album), or nil for a guest, a track not owned, or an owned list never read.
    nonisolated static func ownedPurchase(_ db: Database, _ ref: TrackRef) async -> OwnedPurchase? {
        guard !ref.guest, case .in(let fan) = Session.shared.current else { return nil }
        var row = await db.collection.one("owned", ref.releaseKey)
        if row == nil { row = await db.collection.one("owned", "t\(ref.trackId)") }
        if row == nil, ref.albumId > 0 { row = await db.collection.one("owned", "a\(ref.albumId)") }
        guard let row, row.added > 0 else { return nil }
        return OwnedPurchase(fanId: fan, key: row.key, at: row.added, same: await db.collection.boughtAt("owned", row.added), cached: await db.cache.release(ref.releaseKey) != nil)
    }

    func makePlayer(session: any AudioSessionPort) -> Player {
        let db = db, press = press
        // The release read to play a track is the album page's too, so the playing and the next tracks' albums open with no connection.
        let resolver = Resolver(.init(call: press, fetch: { await Releases.fetch($0, type: $1, id: $2, bandId: $3) }, parse: { Releases.parse($0) }, streams: { Releases.streams($0) },
                                      keep: { rel in if let d = try? JSONEncoder().encode(rel) { await db.cache.putRelease(ReleaseRow(key: rel.key, projection: String(decoding: d, as: UTF8.self), fetchedAt: wallClockMs())) } },
                                      owned: { ref in await Bandpass.ownedPurchase(db, ref) }, ownStreams: { await Collections.fetchOwn($0, $1) }))
        return Player(ports: PlayerPorts(
            resolve: { try await resolver.url($0, fresh: $1) }, served: { await resolver.served($0) },
            heard: { await db.play.heard($0) }, listen: { await db.play.listen($0) }, dropListens: { await db.play.dropListens($0) },
            syncNow: { await Bandpass.shared.syncNow() }, queue: { await db.play.queue($0) }, putQueue: { await db.play.putQueue($0) }, dropQueue: { await db.play.dropQueue($0) }, online: { Net.shared.online }, loggedIn: { if case .in = Session.shared.current { true } else { false } },
            beginBackgroundTask: { Native.backgroundTask() }, session: session))
    }

    nonisolated func makeLibrary() -> LibrarySources {
        let db = db, settings = settings, playlists = playlists, press = press, releases = releases, collection = collection
        return LibrarySources(.init(
            playlists: { await current(playlists.all()) ?? [] }, playlistTracks: { await current(playlists.tracks($0)) ?? [] },
            heldReleases: { tracks in Tracks.heldReleases(await db.cache.releasesFor(Array(Set(tracks.map { "\($0.type)\($0.tralbumId)" })))) },
            feed: { order in
                let mine = await current(db.mine.flow()) ?? []
                let selection = await current(settings.selection()) ?? Selection()
                return Tracks.feed(items: await current(db.feed.all()) ?? [], runs: await db.feed.runs(), selection: selection, order: order, owned: Set(mine.filter(\.owned).map(\.key)),
                                   heard: Set(await current(db.play.heardFlow()) ?? []), following: await current(settings.following()) ?? [],
                                   buyers: SlowOrder.known(await current(db.cache.buyersFlow()) ?? []), releases: await db.cache.releases(), now: wallClockMs())
            },
            list: { tab in await db.collection.list(CollectionStore.list(of: tab == "owned" ? .owned : .wishlist)) },
            releaseTracks: { type, id, band in
                guard let rel = await Tracks.releaseOf(releases, type, id, band) else { return nil }
                return Tracks.refsOf(await Tracks.wholeOf(releases, rel, bandId: band), bandId: band)
            },
            search: { q in
                let fan: Int64? = if case .in(let id) = Session.shared.current { id } else { nil }
                if case .ok(let hits) = await Search.fetch(press, text: q, filter: .all, fanId: fan) { return hits }
                return []
            },
            read: { tab in
                guard case .ok(let fan) = await Who.fanId(press) else { return .noFan }
                let f: Failure?
                do { f = try await collection.read(press, tab == "owned" ? .owned : .wishlist, fanId: fan) } catch { f = nil }
                if f == .loggedOut { Session.shared.lapsed() }
                return .done(f)
            }))
    }
}

func nowMs() -> Int64 { wallClockMs() }
/// What a table holds now: the first value its stream gives.
nonisolated func current<T: Sendable>(_ s: AsyncStream<T>) async -> T? { for await v in s { return v }; return nil }
