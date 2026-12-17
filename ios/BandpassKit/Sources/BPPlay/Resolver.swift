import Foundation
import BPModel
import BPLogic

/// A failure that is none of the three named ones: the I/O error of Kotlin's Resolver. Words only, never a URL.
public nonisolated struct StreamFailed: Error, Sendable, Equatable {
    public var why: String
    public init(_ why: String) { self.why = why }
}

/// A track's stream at load time: the release's details through the pacer (owned music: the owner's purchase, at MP3 V0), the track's signed URL, the redirect read without cookies (the owner's with the login's, falling back to 128 if refused),
/// every call through the pacer. Held in memory for ten minutes, never stored or logged.
public actor Resolver {
    public nonisolated struct Ports: Sendable {
        public var call: Call
        /// Releases.fetch, Releases.parse and Releases.streams of BPHost.
        public var fetch: @Sendable (_ call: Call, _ type: String, _ id: Int64, _ bandId: Int64) async -> Got<String>
        public var parse: @Sendable (String) -> Got<Release>
        public var streams: @Sendable (String) -> [Int64: String]
        public var clock: @Sendable () -> Int64
        /// Where a release read for its stream is kept, so its album opens from the cache.
        public var keep: @Sendable (Release) async -> Void
        /// The owned purchase to ask a track's streams of (they come as MP3 V0), or nil: not owned, a guest, or the owned list never read.
        public var owned: @Sendable (TrackRef) async -> OwnedPurchase?
        /// Collections.fetchOwn of BPHost.
        public var ownStreams: @Sendable (_ call: Call, _ purchase: OwnedPurchase) async -> Got<OwnStreams>
        public init(call: @escaping Call, fetch: @escaping @Sendable (Call, String, Int64, Int64) async -> Got<String>, parse: @escaping @Sendable (String) -> Got<Release>,
                    streams: @escaping @Sendable (String) -> [Int64: String],
                    clock: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }, keep: @escaping @Sendable (Release) async -> Void = { _ in },
                    owned: @escaping @Sendable (TrackRef) async -> OwnedPurchase? = { _ in nil },
                    ownStreams: @escaping @Sendable (Call, OwnedPurchase) async -> Got<OwnStreams> = { _, _ in .fail(.shape) }) {
            self.call = call; self.fetch = fetch; self.parse = parse; self.streams = streams; self.clock = clock; self.keep = keep; self.owned = owned; self.ownStreams = ownStreams
        }
    }

    /// `owner`: the streams are the owner's (MP3 V0): their redirect needs the login's cookies, and a refusal falls back to the 128 ones.
    private struct Held { var streams: [Int64: String]; var tracks: [ReleaseTrack]; var at: Int64; var owner = false }
    private static let keepMs: Int64 = 10 * 60_000
    private static let most = 20
    private let ports: Ports
    private var held: [String: Held] = [:]
    /// Insertion order, as Kotlin's LinkedHashMap keeps it: a release read again keeps its place.
    private var order: [String] = []
    private var reading: [String: Task<Held, Error>] = [:]
    /// 036: what was served for a lead's pick, by the ref's address, until the player takes it.
    private var told: [String: (Picks.Served, String)] = [:]

    public init(_ ports: Ports) { self.ports = ports }

    /// `fresh`: ask again, whatever is held (a retry after a refusal).
    public func url(_ ref: TrackRef, fresh: Bool = false) async throws -> String {
        let release: Held
        if !fresh, let h = held[ref.releaseKey], ports.clock() - h.at < Self.keepMs { release = h } else { release = try await read(ref) }
        let url = try await choose(ref, release)
        if Self.onMediaHost(url) { return url }
        // A signed redirect on bandcamp.com: read natively (the page cannot, CORS), so the player only meets the media host.
        // The owner's own redirect is asked with the login's cookies; refused (or landing off the media host) the release plays its 128 streams instead.
        guard let u = URLComponents(string: url) else { throw StreamFailed("no stream") }
        let path = u.percentEncodedPath + (u.percentEncodedQuery.map { "?\($0)" } ?? "")
        var target: String?
        switch await ports.call(Request(path, resolve: true, asOwner: release.owner)) {
        case .ok(let r):
            if (200...299).contains(r.status) { target = r.body }
            else if r.status == 0 { throw Offline() }
            else if !release.owner { throw StreamFailed("redirect \(r.status)") }
        case .fail(let f):
            var refused = false
            if release.owner { switch f { case .http, .shape, .loggedOut: refused = true; default: break } }
            if !refused { throw Self.failed(f) }
        }
        if let t = target, Self.onMediaHost(t) { return t }
        if release.owner { try await read(ref, ownerFirst: false); return try await self.url(ref) }
        throw StreamFailed("redirect off the media host")
    }

    /// 036 AC-3: a lead is served its pick if that streams, else its featured track, else the first that does, a track chosen by hand is its own and nothing else.
    private func choose(_ ref: TrackRef, _ release: Held) async throws -> String {
        let ways = Picks.candidates(ref, release.tracks, Set(release.streams.keys))
        for w in ways {
            guard let url = release.streams[w.id] else { continue }
            if ref.pick != 0 { told[ref.uri] = (w, release.tracks.first { $0.id == w.id }?.title ?? "") }
            return url
        }
        throw StreamFailed("no stream")
    }

    /// 036: what `url` served for this lead, once; nil for a track chosen by hand.
    public func served(_ ref: TrackRef) -> (Picks.Served, String)? { told.removeValue(forKey: ref.uri) }

    private static func onMediaHost(_ url: String) -> Bool {
        guard let u = URLComponents(string: url), u.scheme == "https", let host = u.host else { return false }
        return host.hasSuffix(".bcbits.com")
    }

    private var detailing: Set<String> = []

    /// The album page still opens with no connection: its details are read after the stream is out, once a release, and kept. A failure here is silent.
    private func keepDetails(_ ref: TrackRef) {
        guard detailing.insert(ref.releaseKey).inserted else { return }
        let ports = ports, key = ref.releaseKey
        Task {
            if case .ok(let b) = await ports.fetch(ports.call, ref.type, ref.tralbumId, ref.bandId), case .ok(let r) = ports.parse(b) { await ports.keep(r) }
            self.detailed(key)
        }
    }
    private func detailed(_ key: String) { detailing.remove(key) }

    /// Askers for one release share one read.
    @discardableResult
    private func read(_ ref: TrackRef, ownerFirst: Bool = true) async throws -> Held {
        let key = ref.releaseKey
        if let t = reading[key] { return try await t.value }
        let ports = ports
        let t = Task { () throws -> Held in
            // Music the person owns streams as MP3 V0 from their own collection call; tralbum_details says 128 to everybody. Anything but "offline or paused" falls back to it.
            if ownerFirst, let o = await ports.owned(ref) {
                switch await ports.ownStreams(ports.call, o) {
                case .fail(let f):
                    switch f { case .network, .rateLimited, .paused: throw Self.failed(f); default: break }
                case .ok(let own):
                    if let first = Picks.candidates(ref, own.tracks, Set(own.streams.keys)).first, own.streams[first.id] != nil {
                        if !o.cached { await self.keepDetails(ref) }
                        return Held(streams: own.streams, tracks: own.tracks, at: ports.clock(), owner: true)
                    }
                }
            }
            let body: String
            switch await ports.fetch(ports.call, ref.type, ref.tralbumId, ref.bandId) { case .ok(let b): body = b; case .fail(let f): throw Self.failed(f) }
            let parsed: Release?
            if case .ok(let r) = ports.parse(body) { parsed = r } else { parsed = nil }
            if let parsed { await ports.keep(parsed) }
            return Held(streams: ports.streams(body), tracks: parsed?.tracks ?? [], at: ports.clock())
        }
        reading[key] = t
        defer { reading[key] = nil }
        let h = try await t.value
        if held[key] == nil { order.append(key) }
        held[key] = h
        while order.count > Self.most { held[order.removeFirst()] = nil }
        return h
    }

    private static func failed(_ f: Failure) -> Error {
        switch f {
        case .paused(let until, let why): return CallsPaused(until: until, why: why)
        case .rateLimited: return CallsPaused(until: 0, why: .limit)
        case .network: return Offline()
        default: return StreamFailed("\(f)")
        }
    }
}
