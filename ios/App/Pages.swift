import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPSync
import BPTheme
import BPUI
import SwiftUI
import UniformTypeIdentifiers

// Each page: what it reads, live, and what its presses do. Android's NavHost, page for page (MainActivity.kt).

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

struct HomePage: View {
    private let app = AppModel.shared, p = Playing.shared
    @State private var times: [Int64] = []
    @State private var hearted = 0
    @State private var bought = 0
    @State private var heardTotal = 0
    @State private var starts = Weeks.starts(nowMs())
    @State private var forYouPicks = PicksUi()
    @State private var feedPicks = PicksUi()

    var body: some View {
        let unheard = app.items.filter { !Ranking.heard($0.key, $0.albumId, app.heard) }
        let recs = app.recsView(app.recs, app.recSelection, mine: app.mineKeys, playing: p.ref?.releaseKey)
        let left = app.fansLeft, db = app.g.db, starts = starts
        HomeScreen(
            s: HomeState(feedAge: FeedModel.age(app.prefs.refreshedAt, nowMs(), refreshing: app.feedStatus == .loading), unheard: unheard.count,
                         covers: app.items.prefix(3).map { TrackRef.artUrl($0.artId, size: 16) }, owned: app.owned.count, wished: app.wished.count, following: app.followed.count,
                         playlists: app.playlists?.count ?? 0, forYou: forYou(recs), recent: app.connectedNow ? app.recent.count : 0,
                         week: WeekStats(hearted: hearted, bought: bought, perWeek: Weeks.counts(times, starts), months: Weeks.months(starts)), heardTotal: heardTotal,
                         fans: FansCard(line: !app.connectedNow ? "Not connected" : app.allFans.isEmpty ? "None yet" : left.isEmpty ? "All gone through" : "\(left.count) to go",
                                        covers: left.filter { $0.imageId > 0 }.prefix(3).map { imageUrl($0.imageId, size: 9) }),
                         radio: true, radioOn: p.onAir.playing != nil),
            onFeed: { app.openFeed(.feed) }, onPlayFeed: { p.play(feedRefs(unheard), "Playing from your feed", "feed") }, onAdmin: { app.go(.settings) },
            onForYou: { app.openFeed(.forYou) },
            onPlayForYou: { p.play(app.started(Recs.refs(recs.rows.map(\.row), origin: Origins.forYou), .forYou), "Playing from For you", recs.rows.first?.row.key ?? "foryou") },
            onRecent: { app.go(.recent) }, onHistory: { app.go(.history) }, onFans: { app.go(.fans) }, onRadio: { app.openRadio() })
        .onAppear { self.starts = Weeks.starts(nowMs()) }
        // 036: Home plays both lists from their tiles, so their picks are asked here too, not only once a list is opened.
        .picks(forYouPicks, .forYou, app.recs.filter { $0.type == "a" }.map(\.key))
        .picks(feedPicks, .feed, app.items.filter { $0.type == "a" }.map(\.key))
        .reads(starts, { await db.play.heardAlbumTimes(starts.first ?? 0) }) { times = $0 }
        .reads(starts, { await db.collection.heartedSince((starts.last ?? 0) / 1000) }) { hearted = $0 }
        .reads(starts, { await db.collection.boughtSince((starts.last ?? 0) / 1000) }) { bought = $0 }
        .reads(0, { await db.play.heardAlbumCount() }) { heardTotal = $0 }
    }

    /// 021 AC-1: the For you card, while connected. Its count and its Play follow the screen's filters.
    private func forYou(_ recs: RecView) -> ForYouCard? {
        guard let state = app.connected else { return nil }
        let standing = Recs.standing(state, drawable: recs.drawable, now: nowMs(), online: app.online)
        let count: String? = !standing.list ? nil : recs.total == 0 ? "Nothing left in this list. It is rebuilt every night."
            : app.recSelection.filtered ? "\(recs.shown) of \(recs.total) albums" : recs.counts.unheard == 1 ? "1 unheard" : "\(recs.counts.unheard) unheard"
        return ForYouCard(note: standing.note ?? (standing.loading ? "Loading…" : nil), count: count, covers: recs.rows.prefix(3).map { TrackRef.artUrl($0.row.artId, size: 16) },
                          canPlay: standing.list && !recs.rows.isEmpty)
    }
}

func feedRefs(_ from: [FeedItem], origin: String = Origins.feed) -> [TrackRef] {
    AppModel.shared.started(from.filter { $0.featuredTrackId > 0 }.map {
        TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.itemId, trackId: $0.featuredTrackId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: true, albumId: $0.albumId, origin: origin)
    }, .feed)
}

struct FansPage: View {
    private let app = AppModel.shared
    var body: some View {
        let g = app.g, away = app.allFans.isEmpty && app.connected?.recsStanding == SyncState.unreachable
        FansScreen(fans: app.connectedNow ? app.fansLeft : [],
                   none: !app.connectedNow ? "Connect to the Bandpass server in Settings to see fans to follow." : away ? Net.shared.away("The server did not answer") : app.allFans.isEmpty ? nil
                       : "You have gone through every fan on this list. A new one comes with the next night.",
                   onOpen: { app.go(.fan($0.fanId)) }, onRemove: { app.hideFan($0) }, onRetry: away ? { Task { await g.sync.list(force: true) } } : nil)
        .task { await g.sync.list() }
    }
}

struct HistoryPage: View {
    @State private var rows: [HistoryRow] = []
    private let app = AppModel.shared
    var body: some View {
        let db = app.g.db
        HistoryScreen(rows: rows, now: nowMs(), onOpen: { r in if let band = r.bandId, let id = Int64(r.key.dropFirst()) { app.go(.album(type: "a", id: id, band: band)) } })
            .reads(0, { await db.play.history() }) { rows = $0 }
    }
}

struct RecentPage: View {
    private let app = AppModel.shared
    var body: some View { RecentScreen(links: app.recent, now: nowMs(), onOpen: { app.like(LikeLinks.seed($0)) }) }
}

// ---- Radio ----

@MainActor var radioPress: RadioPress { RadioPress(open: { AppModel.shared.go(.scene($0.id)) }, play: { Playing.shared.pressRadio($0) }) }

struct RadioRoot: View {
    private let app = AppModel.shared, p = Playing.shared
    @State private var hits: [SceneHit] = []
    @State private var page = RadioPage()

    private struct Ask: Equatable { var index: SceneIndex?, mine: [MyScene]?, query: String }
    private struct Draw: Equatable { var index: SceneIndex?, mine: [MyScene]?, plays: [ScenePlay]?, discover: [Int64] }
    var body: some View {
        let r = app.radio, own = app.ownRadios
        let line = r.refused ? Like.line(.refused, online: app.online) : Scenes.line(atlas: r.atlas, mine: app.connectedNow ? own : nil, query: r.query, hits: hits.count)
        RadioScreen(s: RadioState(text: r.query, hits: hits, line: line, failed: r.failed && !r.refused && (r.index == nil || own == nil), enabled: r.atlas == true, air: p.onAir,
                                  nothing: r.atlas == true && hits.isEmpty && !Scenes.words(r.query).isEmpty, page: page),
                    press: radioPress, onType: { r.query = $0 }, onRetry: { Task { await app.loadScenes() } }, onYours: { app.go(.yours) }, onOthers: { app.otherRadios() },
                    onKind: { k in if let i = Kinds.all.firstIndex(of: k) { app.go(.kind(i, sub: nil)) } }, onGroup: { app.go(.group($0)) }, onLogIn: app.guest ? { app.loginOpen = true } : nil, away: !app.online)
        .task { await app.loadScenes() }
        .task(id: Ask(index: r.index, mine: own, query: r.query)) {
            let index = r.index?.scenes ?? [], mine = own ?? [], q = r.query
            let found = await offMain { Scenes.search(index, mine, q) }
            if !Task.isCancelled { hits = found }
        }
        // Once the index, the own radios (or word that they are not coming) and the counts are here.
        .onChange(of: r.index != nil && (own != nil || r.failed) && r.plays != nil && r.discover.isEmpty, initial: true) { _, ready in if ready { app.otherRadios() } }
        .task(id: Draw(index: r.index, mine: own, plays: r.plays, discover: r.discover)) {
            let index = r.index?.scenes ?? [], mine = own ?? [], plays = r.plays ?? [], discover = r.discover
            let made = await offMain { () -> RadioPage in
                if index.isEmpty { return RadioPage() }
                let own = Dictionary(mine.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), byId = Dictionary(index.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
                return RadioPage(own: Scenes.own(index, mine), usual: Scenes.usual(index, mine, plays), discover: discover.compactMap { byId[$0]?.hit(own[$0]) },
                                 groups: Kinds.groups.map { ($0, Kinds.rows(index, mine, $0, each: 0)) })
            }
            if !Task.isCancelled { page = made }
        }
    }
}

struct ConnectNote: View {
    let title: String, line: String
    var body: some View {
        VStack(spacing: 16) {
            Text(line).tide(.body).foregroundStyle(Tide.textMuted).multilineTextAlignment(.center)
            Button { AppModel.shared.go(.settings) } label: { Text("Open Settings").tide(.body).foregroundStyle(Tide.accent).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }
        }
        .padding(32).frame(maxWidth: .infinity, maxHeight: .infinity).screenBackground().navigationTitle(title)
    }
}

struct YoursPage: View {
    private let app = AppModel.shared
    var body: some View {
        if app.connectedNow { YourRadiosScreen(own: Scenes.own(app.radio.index?.scenes ?? [], app.ownRadios ?? []), air: Playing.shared.onAir, press: radioPress) }
        else { ConnectNote(title: "Your radios", line: "Connect to the Bandpass server in Settings to see your radios.") }
    }
}
struct GroupPage: View {
    let name: String
    private let app = AppModel.shared
    var body: some View {
        GroupScreen(group: name, index: app.radio.index?.scenes ?? [], mine: app.ownRadios ?? [], air: Playing.shared.onAir, press: radioPress,
                    onKind: { k in if let i = Kinds.all.firstIndex(of: k) { app.go(.kind(i, sub: nil)) } })
    }
}
struct KindPage: View {
    let at: Int, sub: String?
    private let app = AppModel.shared
    var body: some View {
        if Kinds.all.indices.contains(at) {
            let kind = Kinds.all[at]
            KindScreen(kind: kind, index: app.radio.index?.scenes ?? [], mine: app.ownRadios ?? [], air: Playing.shared.onAir, press: radioPress, onGroup: { app.go(.group(kind.group)) }, first: sub)
        }
    }
}

// ---- Album and search ----

struct AlbumPage: View {
    let type: String, id: Int64, band: Int64, track: Int64
    private let app = AppModel.shared, p = Playing.shared
    @State private var release: Release?
    @State private var status = Status.loading
    @State private var plays: [Int64: Int] = [:]

    /// The album refreshes on open: the cache draws at once, Bandcamp's answer replaces it.
    private func load() async {
        status = .loading
        let g = app.g
        if let row = await g.db.cache.release("\(type)\(id)"), let held = try? JSONDecoder().decode(Release.self, from: Data(row.projection.utf8)) { release = held }
        switch await Releases.fetch(g.press, type: type, id: id, bandId: band) {
        case .fail(let f): if !Task.isCancelled { status = app.status(f) }
        case .ok(let body):
            switch Releases.parse(body) {
            case .ok(let rel):
                if let d = try? JSONEncoder().encode(rel) { await g.db.cache.putRelease(ReleaseRow(key: rel.key, projection: String(decoding: d, as: UTF8.self), fetchedAt: nowMs())) }
                release = await Tracks.wholeOf(g.releases, rel, bandId: band)
                status = .ready
            case .fail: status = .changed
            }
        }
    }
    private func refs(_ r: Release) -> [TrackRef] {
        r.tracks.filter(\.streamable).map { TrackRef(bandId: r.bandId > 0 ? r.bandId : band, type: r.type, tralbumId: r.id, trackId: $0.id, title: $0.title, artist: r.artist, artId: r.artId, album: r.title) }
    }

    var body: some View {
        let db = app.g.db, ids = release?.tracks.map(\.id) ?? []
        AlbumScreen(
            s: AlbumState(release: release, status: status, highlight: track > 0 ? track : type == "t" ? id : 0, playingTrack: p.ref?.trackId,
                          startingTrack: p.starting.flatMap { $0.hasPrefix("track") ? Int64($0.dropFirst(5)) : nil }, plays: plays),
            onPlayAll: { if let r = release { p.playInQueue(refs(r), "Playing \(r.title)", "track\(r.tracks.first?.id ?? 0)") } },
            onPlayTrack: { tid in if let r = release { p.playInQueue(Array(refs(r).drop { $0.trackId != tid }), "Playing \(r.title)", "track\(tid)") } },
            onRetry: { if status != .loading { Task { await load() } } },
            onArtist: { if let r = release { app.go(.band(r.bandId > 0 ? r.bandId : band)) } },
            onAddAlbum: { if let r = release, case let l = refs(r), !l.isEmpty { app.adding = .init(what: r.title, refs: l) } },
            onAddTrack: { tid in if let r = release, let t = refs(r).first(where: { $0.trackId == tid }) { app.adding = .init(what: t.title, refs: [t]) } },
            onLike: app.likeThis.map { ask in { if let r = release { ask(.release(type: r.type, id: r.id, albumId: r.albumId, title: r.title, artist: r.artist)) } } },
            onShareAlbum: { if let r = release { app.share(TrackRef(bandId: band, type: r.type, tralbumId: r.id, trackId: 0, title: r.title, artist: r.artist, lead: true)) } },
            onShareTrack: { tid in if let r = release, let t = r.tracks.first(where: { $0.id == tid }) { app.share(TrackRef(bandId: band, type: r.type, tralbumId: r.id, trackId: tid, title: t.title, artist: r.artist)) } })
        .task { if release == nil || status != .ready { await load() } }
        .reads(ids, { await db.play.playsFor(ids) }) { plays = Dictionary($0.map { ($0.trackId, $0.count) }, uniquingKeysWith: { a, _ in a }) }
    }
}

struct SearchPage: View {
    private let app = AppModel.shared, p = Playing.shared
    /// A pasted link is offered as a seed (020 AC-23), not searched for as words.
    @State private var query = SearchQuery { text, filter in
        let g = await Bandpass.shared
        if Search.link(text) != nil, (await current(g.settings.sync()) ?? nil) != nil { return .ok([]) }
        return await Search.fetch(g.press, text: text, filter: filter, fanId: g.fan)
    }
    @State private var s = SearchState()

    var body: some View {
        let q = query
        SearchScreen(s: s, playing: p.ref.map { "t\($0.trackId)" }, starting: p.starting, onType: { t in s.text = t; Task { await q.type(t) } }, onChip: { f in Task { await q.chip(f) } },
                     onRetry: { Task { await q.chip(s.filter) } }, onBand: { app.go(.band($0.bandId)) }, onAlbum: { app.go(.album(type: "a", id: $0.id, band: $0.bandId)) },
                     onTrack: { p.play([ref($0, Origins.search)], "Playing from search", "t\($0.id)") }, onAddTrack: { app.adding = .init(what: $0.name, refs: [ref($0)]) },
                     onLike: app.likeThis.map { ask in { h in ask(.release(type: h.kind == .album ? "a" : "t", id: h.id, albumId: h.albumId, title: h.name, artist: h.bandName)) } },
                     onLink: app.connectedNow ? { if let l = Search.link($0) { app.likeLink(l) } } : nil,
                     onShare: { app.share(TrackRef(bandId: $0.bandId, type: $0.kind == .album ? "a" : "t", tralbumId: $0.id, trackId: $0.kind == .album ? 0 : $0.id, title: $0.name, artist: $0.bandName, lead: $0.kind == .album)) },
                     isLink: { Search.link($0) != nil }, online: app.online)
        .reads(0, { await q.updates() }) { new in var n = new; n.text = s.text; s = n }
    }
    private func ref(_ h: SearchHit, _ origin: String = "") -> TrackRef { TrackRef(bandId: h.bandId, type: "t", tralbumId: h.id, trackId: h.id, title: h.name, artist: h.bandName, artId: h.artId, origin: origin) }
}

// ---- Settings ----

struct SettingsPage: View {
    private let app = AppModel.shared
    @State private var pacing: PacingRow?
    @State private var note: String?
    @State private var waiting = 0
    @State private var exporting: PlaylistFile?
    @State private var importing = false

    var body: some View {
        let g = app.g, state = app.connected
        AdminScreen(
            s: AdminState(hour: pacing?.hourCount ?? 0, day: pacing?.dayCount ?? 0, pausedUntil: pacing?.pausedUntil ?? 0, background: app.prefs.background,
                          version: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "", radio: app.radioStart),
            now: nowMs(), onReset: { Task { await g.pacer.reset(); app.feedStatus = .ready } },
            onBackground: { on in Task { await g.settings.set { @Sendable p in var p = p; p.background = on; return p }; FeedSchedule.apply(on) } },
            onLogOut: { app.logOut() }, onPretend429: pretend, onExport: { if (app.playlists ?? []).isEmpty { app.say("No playlists to export yet") } else { Task { exporting = PlaylistFile(text: await g.playlists.export()) } } },
            onImport: { importing = true },
            sync: SyncUi(line: note ?? HeardSync.statusLine(state, waiting: waiting, now: nowMs(), online: app.online), connected: state != nil,
                         asking: state == nil || state?.error == SyncState.refused || state?.error == SyncState.other, hasServer: g.sync.hasServer, devices: app.devices),
            onConnect: { token in
                note = "Checking that token"
                Task {
                    switch await g.sync.connect(token) {
                    case .refused: note = "That token was not accepted. Check it and paste it again."
                    case .unreachable: note = "Cannot reach the server. The token was not saved."
                    default: note = nil
                    }
                }
            },
            onDisconnect: { app.disconnect(); note = nil }, onRadioStart: { r in Task { await g.settings.radioStart(r) } }, onDevices: { on in Task { await g.settings.devices(on) } })
        .reads(0, { await g.db.pacing.flow() }) { pacing = $0 }
        .task(id: state) { if let s = state { waiting = await g.db.play.heardSince(s.pushedAt - 1000).count + g.negatives.pending() } else { waiting = 0 } }
        .fileExporter(isPresented: Binding(get: { exporting != nil }, set: { if !$0 { exporting = nil } }), document: exporting, contentType: .json, defaultFilename: "bandpass-playlists") { r in
            if case .failure = r { app.say("Couldn't save the file") } else { app.say("Playlists exported") }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json, .plainText, .data]) { r in
            guard case .success(let url) = r else { return }
            Task {
                guard let text = await offMain({ Self.read(url) }) else { app.say("Couldn't read that file"); return }
                switch await g.playlists.import(text) {
                case nil: app.say("That file has no playlists")
                case 0: app.say("Those playlists are already here")
                case 1: app.say("Imported 1 playlist")
                case let n?: app.say("Imported \(n) playlists")
                }
            }
        }
    }
    private var pretend: (() -> Void)? {
        #if DEBUG
        let g = app.g
        return { Task { await g.pacer.pretend429(); app.feedStatus = app.status(.rateLimited) } }
        #else
        return nil
        #endif
    }
    /// At most a byte past what the import takes, so a huge file is refused there and never held whole.
    nonisolated private static func read(_ url: URL) -> String? {
        let open = url.startAccessingSecurityScopedResource()
        defer { if open { url.stopAccessingSecurityScopedResource() } }
        guard let f = try? FileHandle(forReadingFrom: url), let d = try? f.read(upToCount: 8_000_001) else { return nil }
        return String(decoding: d, as: UTF8.self)
    }
}

nonisolated struct PlaylistFile: FileDocument {
    static let readableContentTypes: [UTType] = [.json]
    let text: String
    init(text: String) { self.text = text }
    init(configuration: ReadConfiguration) throws { text = String(decoding: configuration.file.regularFileContents ?? Data(), as: UTF8.self) }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: Data(text.utf8)) }
}
