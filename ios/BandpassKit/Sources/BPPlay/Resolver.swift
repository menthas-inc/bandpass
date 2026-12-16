import Foundation
import BPModel
import BPLogic

/// A failure that is none of the three named ones: the I/O error of Kotlin's Resolver. Words only, never a URL.
public nonisolated struct StreamFailed: Error, Sendable, Equatable {
    public var why: String
    public init(_ why: String) { self.why = why }
}

/// A track's stream at load time: the release's details through the pacer, the track's signed URL, the redirect read without cookies,
/// every call through the pacer. Held in memory for ten minutes, never stored or logged.
public actor Resolver {
    public nonisolated struct Ports: Sendable {
        public var call: Call
        /// Releases.fetch, Releases.parse and Releases.streams of BPHost.
        public var fetch: @Sendable (_ call: Call, _ type: String, _ id: Int64, _ bandId: Int64) async -> Got<String>
        public var parse: @Sendable (String) -> Got<Release>
        public var streams: @Sendable (String) -> [Int64: String]
        public var plays: @Sendable (_ trackId: Int64) async -> Int
        public var clock: @Sendable () -> Int64
        /// Where a release read for its stream is kept, so its album opens from the cache.
        public var keep: @Sendable (Release) async -> Void
        public init(call: @escaping Call, fetch: @escaping @Sendable (Call, String, Int64, Int64) async -> Got<String>, parse: @escaping @Sendable (String) -> Got<Release>,
                    streams: @escaping @Sendable (String) -> [Int64: String], plays: @escaping @Sendable (Int64) async -> Int,
                    clock: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }, keep: @escaping @Sendable (Release) async -> Void = { _ in }) {
            self.call = call; self.fetch = fetch; self.parse = parse; self.streams = streams; self.plays = plays; self.clock = clock; self.keep = keep
        }
    }

    private struct Held { var streams: [Int64: String]; var tracks: [ReleaseTrack]; var limit: Int; var at: Int64 }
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
        // A signed redirect on bandcamp.com: read natively without cookies (the page cannot, CORS), so the player only meets the media host.
        guard let u = URLComponents(string: url) else { throw StreamFailed("no stream") }
        let path = u.percentEncodedPath + (u.percentEncodedQuery.map { "?\($0)" } ?? "")
        let target: String
        switch await ports.call(Request(path, resolve: true)) {
        case .ok(let r):
            guard (200...299).contains(r.status) else { throw r.status == 0 ? Offline() : StreamFailed("redirect \(r.status)") }
            target = r.body
        case .fail(let f): throw Self.failed(f)
        }
        if !Self.onMediaHost(target) { throw StreamFailed("redirect off the media host") }
        return target
    }

    /// 036 AC-3: a lead is served its pick if that streams, else its featured track, else the first that does, each under the free-plays limit; a track chosen by hand is its own and nothing else.
    private func choose(_ ref: TrackRef, _ release: Held) async throws -> String {
        let ways = Picks.candidates(ref, release.tracks, Set(release.streams.keys))
        var limited = false
        for w in ways {
            if !PlayRules.mayPlay(limit: release.limit, plays: await ports.plays(w.id)) { limited = true; continue }
            guard let url = release.streams[w.id] else { continue }
            if ref.pick != 0 { told[ref.uri] = (w, release.tracks.first { $0.id == w.id }?.title ?? "") }
            return url
        }
        if limited { throw PlayLimitReached() }
        throw StreamFailed("no stream")
    }

    /// 036: what `url` served for this lead, once; nil for a track chosen by hand.
    public func served(_ ref: TrackRef) -> (Picks.Served, String)? { told.removeValue(forKey: ref.uri) }

    private static func onMediaHost(_ url: String) -> Bool {
        guard let u = URLComponents(string: url), u.scheme == "https", let host = u.host else { return false }
        return host.hasSuffix(".bcbits.com")
    }

    /// Askers for one release share one read.
    private func read(_ ref: TrackRef) async throws -> Held {
        let key = ref.releaseKey
        if let t = reading[key] { return try await t.value }
        let ports = ports
        let t = Task { () throws -> Held in
            let body: String
            switch await ports.fetch(ports.call, ref.type, ref.tralbumId, ref.bandId) { case .ok(let b): body = b; case .fail(let f): throw Self.failed(f) }
            let parsed: Release?
            if case .ok(let r) = ports.parse(body) { parsed = r } else { parsed = nil }
            if let parsed { await ports.keep(parsed) }
            return Held(streams: ports.streams(body), tracks: parsed?.tracks ?? [], limit: parsed?.streamingLimit ?? 0, at: ports.clock())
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
