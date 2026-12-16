import Foundation
import BPModel
import BPLogic

/// The car's tree from what the phone holds; a release's tracks and a search are the person's own presses.
public final class LibrarySources: Library.Sources, @unchecked Sendable {
    public enum ReadOutcome: Sendable, Equatable { case noFan, done(Failure?) }
    public struct Ports: Sendable {
        public var playlists: @Sendable () async -> [PlaylistSummary]
        public var playlistTracks: @Sendable (String) async -> [PlaylistTrack]
        public var heldReleases: @Sendable ([PlaylistTrack]) async -> [String: Release]
        public var plays: @Sendable ([Int64]) async -> [Int64: Int]
        public var feed: @Sendable (Order?) async -> [FeedItem]
        public var list: @Sendable (_ tab: String) async -> [CollectionRow]
        public var releaseTracks: @Sendable (_ type: String, _ id: Int64, _ bandId: Int64) async -> [TrackRef]?
        public var search: @Sendable (String) async -> [SearchHit]
        public var read: @Sendable (_ tab: String) async -> ReadOutcome
        public init(playlists: @escaping @Sendable () async -> [PlaylistSummary], playlistTracks: @escaping @Sendable (String) async -> [PlaylistTrack],
                    heldReleases: @escaping @Sendable ([PlaylistTrack]) async -> [String: Release], plays: @escaping @Sendable ([Int64]) async -> [Int64: Int],
                    feed: @escaping @Sendable (Order?) async -> [FeedItem], list: @escaping @Sendable (String) async -> [CollectionRow],
                    releaseTracks: @escaping @Sendable (String, Int64, Int64) async -> [TrackRef]?, search: @escaping @Sendable (String) async -> [SearchHit],
                    read: @escaping @Sendable (String) async -> ReadOutcome) {
            self.playlists = playlists; self.playlistTracks = playlistTracks; self.heldReleases = heldReleases; self.plays = plays; self.feed = feed; self.list = list
            self.releaseTracks = releaseTracks; self.search = search; self.read = read
        }
    }
    private let ports: Ports
    private let lock = NSLock()
    private var running: Set<String> = []
    private var readOnce: Set<String> = []

    public init(_ ports: Ports) { self.ports = ports }

    public func playlists() async -> [PlaylistSummary] { await ports.playlists() }

    // A track that can no longer play is left out of the car's list, as the phone's queue skips it.
    public func playlistTracks(_ id: String) async -> [TrackRef] {
        let all = await ports.playlistTracks(id)
        let gone = Tracks.unplayable(all, await ports.heldReleases(all), plays: await ports.plays(all.map(\.trackId)))
        return all.filter { gone[$0.trackId] == nil }.map {
            TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.tralbumId, trackId: $0.trackId, title: $0.title, artist: $0.artist, artId: $0.artId, album: $0.album)
        }
    }

    public func feed(_ order: Order?) async -> [Library.Release] {
        await ports.feed(order).map { Library.Release(type: $0.type, id: $0.itemId, bandId: $0.bandId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: $0.featuredTrackId) }
    }
    public func owned() async -> [Library.Release] { await list("owned") }
    public func wishlist() async -> [Library.Release] { await list("wishlist") }
    private func list(_ tab: String) async -> [Library.Release] {
        await ports.list(tab).filter { !$0.preorder }.map { Library.Release(type: $0.type, id: $0.itemId, bandId: $0.bandId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: $0.featuredTrackId) }
    }

    public func reading(_ tab: String) -> Bool { lock.withLock { running.contains(tab) } }

    /// Opening Owned or Wishlist in the car reads it, as opening it on the phone does: once per car session, whole the first time, then newest back.
    /// True when this call started a read; `read` then does it.
    public func begin(_ tab: String) -> Bool {
        guard tab == "owned" || tab == "wishlist" else { return false }
        return lock.withLock { readOnce.insert(tab).inserted && running.insert(tab).inserted }
    }

    public func read(_ tab: String) async {
        let outcome = await ports.read(tab)
        lock.withLock {
            running.remove(tab)
            // A read that failed is tried again the next time the tab opens.
            switch outcome {
            case .noFan: readOnce.remove(tab)
            case .done(let f): if let f, f != .spent { readOnce.remove(tab) }
            }
        }
    }

    // A track on an album opens the album here as on the phone.
    public func releaseTracks(type: String, id: Int64, bandId: Int64) async -> [TrackRef]? { await ports.releaseTracks(type, id, bandId) }

    /// Best match first: the first track or album Bandcamp's search names.
    public func search(_ query: String) async -> [TrackRef] {
        let hits = await ports.search(String(query.prefix(200)))
        guard let best = hits.first(where: { $0.kind == .track || $0.kind == .album }) else { return [] }
        if best.kind == .track { return [TrackRef(bandId: best.bandId, type: "t", tralbumId: best.id, trackId: best.id, title: best.name, artist: best.bandName, artId: best.artId)] }
        return await releaseTracks(type: "a", id: best.id, bandId: best.bandId) ?? []
    }
}

public struct CarRow: Sendable, Equatable, Hashable, Identifiable {
    public var id: String
    public var title: String, subtitle: String?
    public var artURL: String?
    public var browsable: Bool, playable: Bool
    public init(id: String, title: String, subtitle: String? = nil, artURL: String? = nil, browsable: Bool = false, playable: Bool = false) {
        self.id = id; self.title = title; self.subtitle = subtitle; self.artURL = artURL; self.browsable = browsable; self.playable = playable
    }
}
public enum CarLevel: Sendable, Equatable { case rows([CarRow]), failed(String) }
public enum CarPlayed: Sendable, Equatable { case started, refused(String) }
/// A level whose rows changed: the playlists when they do, an Owned or Wishlist read when it lands (`count` nil).
public struct CarChange: Sendable, Equatable { public var parent: String; public var count: Int? }

/// The car's data for the CarPlay templates the app draws: Library's nodes as plain rows, the changes, the presses and the voice.
public final class CarModel {
    public static let tabs: [CarRow] = [("playlists", "Playlists"), ("feed", "Feed"), ("wishlist", "Wishlist"), ("owned", "Owned")].map { CarRow(id: $0.0, title: $0.1, browsable: true) }
    private static let lapsedLine = "Log in on your phone"
    private static let refusedLine = "Couldn't open this right now"

    private let sources: LibrarySources
    private let library: Library
    private let player: Player
    private let lapsed: @Sendable () -> Bool
    private var listeners: [Int: AsyncStream<CarChange>.Continuation] = [:]
    private var nextListener = 0
    private var watcher: Task<Void, Never>?

    /// `playlists`: the person's playlists as they change; `lapsed`: the session is logged out.
    public init(sources: LibrarySources, player: Player, lapsed: @escaping @Sendable () -> Bool, playlists: AsyncStream<[PlaylistSummary]>) {
        self.sources = sources; self.library = Library(sources); self.player = player; self.lapsed = lapsed
        watcher = Task { [weak self] in
            var last: [PlaylistSummary]?
            for await lists in playlists where lists != last {
                last = lists
                for (id, n) in Library.changed(lists) { self?.tell(CarChange(parent: id, count: n)) }
            }
        }
    }
    deinit { watcher?.cancel() }

    /// A stream of every change from now on.
    public func changes() -> AsyncStream<CarChange> {
        let id = nextListener; nextListener += 1
        let (stream, c) = AsyncStream<CarChange>.makeStream()
        listeners[id] = c
        c.onTermination = { [weak self] _ in Task { @MainActor in self?.listeners[id] = nil } }
        return stream
    }
    private func tell(_ c: CarChange) { listeners.values.forEach { $0.yield(c) } }

    private func row(_ n: CarNode) -> CarRow { CarRow(id: n.id, title: n.title ?? "", subtitle: n.subtitle, artURL: n.artUrl, browsable: n.browsable, playable: n.playable) }

    public func open(_ parent: String, page: Int = 0, pageSize: Int = Library.level) async -> CarLevel {
        if lapsed() { return .failed(Self.lapsedLine) }
        // Owned and Wishlist are read when the car opens them; the tab says "Reading…" and fills when the read lands.
        if sources.begin(parent) { Task { [sources] in await sources.read(parent); self.tell(CarChange(parent: parent, count: nil)) } }
        guard let nodes = await library.childrenOrNull(parent, page: page, pageSize: pageSize) else { return .failed(Self.refusedLine) }
        return .rows(nodes.map(row))
    }

    /// A press in the tree: its level from that track, with the words.
    public func play(_ id: String) async -> CarPlayed {
        switch CarPlay.decide(lapsed: lapsed(), mayBrowse: true, [CarNode(id: id)]) {
        case .refuse: return .refused(Self.lapsedLine)
        case .expand(let mid):
            if let (queue, at) = await library.queueFor(mid) {
                let refs = queue.compactMap(\.ref)
                guard refs.count == queue.count, !refs.isEmpty else { return .refused(Self.refusedLine) }
                player.play(refs, source: await library.sourceOf(mid), start: at)
                return .started
            }
            // Only a track's own address may be queued: anything else would make the player ask for an arbitrary stream.
            guard var one = Library.trackRef(id: mid) else { return .refused(Self.refusedLine) }
            one.origin = Origins.car
            player.play([one], source: "Playing in the car")
            return .started
        case .resume, .search, .asGiven: return .refused(Self.refusedLine)
        }
    }

    /// A voice ask: its words search, a blank one resumes the last queue.
    public func voice(_ query: String) async -> CarPlayed {
        switch CarPlay.decide(lapsed: lapsed(), mayBrowse: true, [CarNode(id: "", searchQuery: query)]) {
        case .refuse: return .refused(Self.lapsedLine)
        case .resume:
            if player.queue.isEmpty { await player.restore() }
            guard !player.queue.isEmpty else { return .refused("Nothing to resume yet") }
            player.play()
            return .started
        case .search(let q):
            let refs = await library.search(q).compactMap(\.ref)
            guard !refs.isEmpty else { return .refused("No match for that") }
            player.play(refs, source: "Playing in the car")
            return .started
        case .expand, .asGiven: return .refused(Self.refusedLine)
        }
    }

    public func search(_ query: String) async -> [CarRow] { await library.search(query).map(row) }
}
