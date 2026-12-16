import Foundation
import BPModel

/// Where a release's tracks come from: the cache, the call and the parser, as closures, so the logic stays pure.
public struct ReleaseSource: Sendable {
    public var cached: @Sendable (String) async -> ReleaseRow?
    public var store: @Sendable (ReleaseRow) async -> Void
    public var fetch: @Sendable (_ type: String, _ id: Int64, _ bandId: Int64) async -> Got<String>
    public var parse: @Sendable (String) -> Got<Release>
    /// A release's public pages from the same body (a share only).
    public var pages: @Sendable (String) -> Pages
    public var now: @Sendable () -> Int64
    public init(cached: @escaping @Sendable (String) async -> ReleaseRow?, store: @escaping @Sendable (ReleaseRow) async -> Void,
                fetch: @escaping @Sendable (String, Int64, Int64) async -> Got<String>, parse: @escaping @Sendable (String) -> Got<Release>,
                pages: @escaping @Sendable (String) -> Pages, now: @escaping @Sendable () -> Int64) {
        self.cached = cached; self.store = store; self.fetch = fetch; self.parse = parse; self.pages = pages; self.now = now
    }
}

/// What the app and the car both need to turn releases into tracks, and the feed into the phone's own order.
public enum Tracks {
    private static let reading = AsyncMutex()
    private static let keepMs: Int64 = 30 * 86_400_000, dayMs: Int64 = 86_400_000

    /// A release's tracks, or nil; `read` says why not.
    public static func releaseOf(_ src: ReleaseSource, _ type: String, _ id: Int64, _ bandId: Int64) async -> Release? {
        if case .ok(let r) = await read(src, type, id, bandId) { return r }
        return nil
    }

    /// A release's tracks, from a cache under thirty days old, else one call that fills it; asks for the same release share that call.
    public static func read(_ src: ReleaseSource, _ type: String, _ id: Int64, _ bandId: Int64) async -> Got<Release> {
        // One at a time is the pacer's rule anyway; holding the lock means a car's retried ask finds the first answer cached (host-page review).
        await reading.withLock {
            if let row = await src.cached("\(type)\(id)") {
                let age = src.now() - row.fetchedAt
                // A track that could not play may since have come out (a preorder's): such a copy holds for a day, not thirty.
                if let rel = try? JSONDecoder().decode(Release.self, from: Data(row.projection.utf8)), age < keepMs, age < dayMs || rel.tracks.allSatisfy(\.streamable) { return .ok(rel) }
            }
            let body: String
            switch await src.fetch(type, id, bandId) { case .ok(let b): body = b; case .fail(let f): return .fail(f) }
            let rel: Release
            switch src.parse(body) { case .ok(let r): rel = r; case .fail(let f): return .fail(f) }
            if let data = try? JSONEncoder().encode(rel), let json = String(data: data, encoding: .utf8) {
                await src.store(ReleaseRow(key: rel.key, projection: json, fetchedAt: src.now()))
            }
            return .ok(rel)
        }
    }

    /// Track id to why it cannot play, from the held releases; a release not held yet says nothing.
    public static func unplayable(_ tracks: [PlaylistTrack], _ releases: [String: Release], plays: [Int64: Int]) -> [Int64: String] {
        var out: [Int64: String] = [:]
        for t in tracks {
            guard let rel = releases["\(t.type)\(t.tralbumId)"] else { continue }
            let held = rel.tracks.first { $0.id == t.trackId }
            if held == nil || !held!.streamable { out[t.trackId] = "Unavailable" }
            else if rel.streamingLimit > 0 && (plays[t.trackId] ?? 0) >= rel.streamingLimit { out[t.trackId] = "Play limit reached" }
        }
        return out
    }

    /// The held releases behind some rows of the cache, by key; one that does not decode is left out.
    public static func heldReleases(_ rows: [ReleaseRow]) -> [String: Release] {
        var out: [String: Release] = [:]
        for r in rows { if let rel = try? JSONDecoder().decode(Release.self, from: Data(r.projection.utf8)) { out[r.key] = rel } }
        return out
    }

    /// A lead track stands for its album, so the album is shared; a track chosen for itself, or a single, shares that track.
    public static func shareText(_ ref: TrackRef, _ releaseTitle: String, _ pages: Pages) -> String? {
        let album = ref.lead && ref.type == "a"
        guard let link = (album ? nil : pages.tracks[ref.trackId]) ?? (pages.release.isEmpty ? nil : pages.release) else { return nil }
        return "\(album ? releaseTitle : ref.title) by \(ref.artist)\n\(link)"
    }

    /// What to share for a track: one press call, its links read fresh and not kept (AC-2); a failure says why.
    public static func share(_ src: ReleaseSource, _ ref: TrackRef) async -> Got<String> {
        let body: String
        switch await src.fetch(ref.type, ref.tralbumId, ref.bandId) { case .ok(let b): body = b; case .fail(let f): return .fail(f) }
        var title = ref.album
        if case .ok(let r) = src.parse(body) { title = r.title }
        return shareText(ref, title, src.pages(body)).map { .ok($0) } ?? .fail(.shape)
    }

    /// Where an add goes: next, behind what was added before it.
    public static func queueAt(_ queue: [TrackRef], _ current: Int) -> Int {
        ((current + 1)..<max(queue.count, current + 1)).first { !queue[$0].queued } ?? queue.count
    }

    /// A press inside an album (the person, 2026-11-17): its tracks go right after the playing item and the rest of the queue stays,
    /// so the list it came from carries on after the album. An earlier press in the same album is taken out first, played or not;
    /// a list's own row for the album (a lead) stays. Answers the new queue and where the press starts.
    public static func insertAlbum(_ queue: [TrackRef], _ current: Int, _ refs: [TrackRef]) -> ([TrackRef], Int) {
        guard queue.indices.contains(current), let first = refs.first else { return (refs, 0) }
        let key = first.releaseKey
        func earlier(_ r: TrackRef) -> Bool { r.releaseKey == key && !r.lead }
        var before = queue.prefix(current).filter { !earlier($0) }
        if !earlier(queue[current]) { before.append(queue[current]) }
        return (before + refs + queue.dropFirst(current + 1).filter { !earlier($0) }, before.count)
    }

    /// The album a queued track belongs to: a track on an album counts as that album.
    private static func albumOf(_ r: TrackRef) -> String { r.type == "t" && r.albumId > 0 ? "a\(r.albumId)" : r.releaseKey }

    /// The player's |<< and >>| (the person, 2026-11-19), as up and down step the run on the web: `delta` 1 answers the first track
    /// of the next release in the queue, -1 the start of the release before this one; nil with none there.
    public static func albumStep(_ queue: [TrackRef], _ index: Int, _ delta: Int) -> Int? {
        guard queue.indices.contains(index) else { return nil }
        func start(_ i: Int) -> Int { var s = i; while s > 0 && albumOf(queue[s - 1]) == albumOf(queue[i]) { s -= 1 }; return s }
        if delta > 0 { return ((index + 1)..<max(queue.count, index + 1)).first { albumOf(queue[$0]) != albumOf(queue[index]) } }
        let s = start(index)
        return s > 0 ? start(s - 1) : nil
    }

    /// A track on an album opens the album: Bandcamp's details for the track alone hold just that track. A single stays as it is.
    public static func wholeOf(_ src: ReleaseSource, _ rel: Release, bandId: Int64) async -> Release {
        if rel.type != "t" || rel.albumId <= 0 { return rel }
        return await releaseOf(src, "a", rel.albumId, rel.bandId > 0 ? rel.bandId : bandId) ?? rel
    }

    public static func refsOf(_ rel: Release, bandId: Int64) -> [TrackRef] {
        rel.tracks.filter(\.streamable).map { TrackRef(bandId: rel.bandId > 0 ? rel.bandId : bandId, type: rel.type, tralbumId: rel.id, trackId: $0.id, title: $0.title, artist: rel.artist, artId: rel.artId, album: rel.title) }
    }
    public static func leadOf(_ rel: Release, bandId: Int64) -> TrackRef? {
        let all = refsOf(rel, bandId: bandId)
        guard var lead = all.first(where: { $0.trackId == rel.featuredTrackId }) ?? all.first else { return nil }
        lead.lead = true
        return lead
    }

    /// A car order keeps the phone's range and filters (the person, 2026-11-03). The car has no reshuffle: Random is new each day, and still while it reads the list again.
    public static func carSelection(_ phone: Selection, order: Order?, now: Int64) -> Selection {
        guard let order else { return phone }
        var s = phone; s.order = order; s.reversed = false; s.seed = now / 86_400_000
        return s
    }

    /// The feed in the order, range and filters chosen on the phone (AC-31), as the feed screen ranks it.
    public static func feed(items: [FeedItem], runs: [FeedRun], selection phone: Selection, order: Order? = nil, owned: Set<String>, heard: Set<String>, following: Set<Int64>,
                            buyers: [String: [Int64]], releases: [ReleaseRow], now: Int64) -> [FeedItem] {
        let selection = carSelection(phone, order: order, now: now)
        let facts = Facts(nowSeconds: now / 1000, owned: owned, heard: heard, followedFans: following, buyers: buyers,
                          releaseDates: selection.order == .released ? FeedModel.releaseDates(releases) : [:])
        return FeedModel.view(items, runs, selection, facts).entries.compactMap { if case .row(let r) = $0 { return r.item } else { return nil } }
    }
}
