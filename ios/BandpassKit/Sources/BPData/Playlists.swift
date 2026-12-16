import BPModel
import Foundation

/// Bandpass's own playlists (feature spec item 15, AC-27, AC-28): a name and an ordered list of tracks, each track once.
/// The top three follow recency until the person drags them; then they are pinned.
public final class Playlists: PlaylistPort, Sendable {
    private let db: Database
    private let clock: Millis
    private let newId: @Sendable () -> String

    public init(_ db: Database, clock: @escaping Millis = systemMillis, newId: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() }) { self.db = db; self.clock = clock; self.newId = newId }

    /// Pinned ones first in the person's order, then the rest by the last add (frame 09, the sheet's "the rest").
    public func all() async -> AsyncStream<[PlaylistSummary]> { await Self.map(db.playlists.all(), Self.order) }
    /// One list for the player, the notification and the car (AC-28).
    public func topThree() async -> AsyncStream<[PlaylistSummary]> { await Self.map(db.playlists.all()) { Array(Self.order($0).prefix(3)) } }
    public func tracks(_ id: String) async -> AsyncStream<[PlaylistTrack]> { await db.playlists.tracks(id) }
    /// Playlist id to how many of `trackIds` it holds.
    public func holding(_ trackIds: [Int64]) async -> AsyncStream<[String: Int]> { await Self.map(db.playlists.holding(trackIds)) { rows in Dictionary(rows.map { ($0.playlistId, $0.n) }, uniquingKeysWith: { _, b in b }) } }

    private static func map<A: Sendable, B: Sendable>(_ s: AsyncStream<A>, _ f: @escaping @Sendable (A) -> B) -> AsyncStream<B> {
        AsyncStream(bufferingPolicy: .bufferingNewest(1)) { out in
            let t = Task { for await a in s { out.yield(f(a)) }; out.finish() }
            out.onTermination = { _ in t.cancel() }
        }
    }

    /// Nil for a blank name. The first tracks go in on create (frame 04).
    public func create(_ name: String, first: [TrackRef] = []) async -> String? {
        guard let clean = Self.clean(name) else { return nil }
        let now = clock()
        let id = newId()
        let rows = Self.distinct(first).enumerated().map { Self.row(id, $1, $0, now) }
        await db.transaction { d in
            await d.playlists.put(Playlist(id: id, name: clean, createdAt: now, updatedAt: now, lastAddedAt: now))
            await d.playlists.putTracks(rows)
        }
        return id
    }

    public func rename(_ id: String, _ name: String) async {
        guard let clean = Self.clean(name), var p = await db.playlists.one(id) else { return }
        p.name = clean; p.updatedAt = clock()
        await db.playlists.put(p)
    }

    /// The playlist stays as a mark for the sync (006 AC-27); its tracks go, since nothing is taken for a deleted playlist.
    public func delete(_ id: String) async {
        let now = clock()
        await db.transaction { d in await d.playlists.clearTracks(id); await d.playlists.delete(id, now) }
    }

    /// Adds what is missing at the end and returns the ids it added; when every track is already there, takes them all out and returns none.
    public func toggle(_ id: String, _ tracks: [TrackRef]) async -> [Int64] {
        let now = clock()
        return await db.transaction { d in
            guard var p = await d.playlists.one(id) else { return [] }
            let held = await d.playlists.trackList(id)
            let have = Set(held.map(\.trackId))
            let missing = Self.distinct(tracks).filter { !have.contains($0.trackId) }
            if missing.isEmpty {
                await d.playlists.removeTracks(id, tracks.map(\.trackId), now)
                p.updatedAt = now; await d.playlists.put(p)
                return []
            }
            let next = (held.map(\.position).max() ?? -1) + 1
            await d.playlists.putTracks(missing.enumerated().map { Self.row(id, $1, next + $0, now) })
            p.updatedAt = now; p.lastAddedAt = now; await d.playlists.put(p)
            return missing.map(\.trackId)
        }
    }

    /// Undo of an add (AC-27): takes out exactly these tracks, whatever else is there.
    public func remove(_ id: String, _ trackIds: [Int64]) async {
        let now = clock()
        await db.transaction { d in
            await d.playlists.removeTracks(id, trackIds, now)
            if var p = await d.playlists.one(id) { p.updatedAt = now; await d.playlists.put(p) }
        }
    }

    public func moveTrack(_ id: String, from: Int, to: Int) async {
        let now = clock()
        await db.transaction { d in
            var list = await d.playlists.trackList(id)
            guard list.indices.contains(from), list.indices.contains(to), from != to else { return }
            list.insert(list.remove(at: from), at: to)
            // Only the rows that moved are stamped: the sync sends what changed.
            await d.playlists.putTracks(list.enumerated().compactMap { i, t in t.position == i ? nil : { var m = t; m.position = i; m.changedAt = now; return m }() })
            if var p = await d.playlists.one(id) { p.updatedAt = now; await d.playlists.put(p) }
        }
    }

    /// The person's own top three, from a drag: pinned from now on (AC-28).
    public func pin(_ ids: [String]) async {
        var seen = Set<String>()
        let top = Array(ids.filter { seen.insert($0).inserted }.prefix(3))
        let now = clock()
        await db.transaction { d in
            await d.playlists.putAll(await d.playlists.playlists().compactMap { p in
                let rank = top.firstIndex(of: p.id)
                if rank == p.rank { return nil }
                var m = p; m.rank = rank; m.updatedAt = now; return m
            })
        }
    }

    /// One JSON file of every playlist, ids and words only (AC-29); the same shape a later sync would carry.
    public func export() async -> String {
        let tracks = Dictionary(grouping: await db.playlists.allTracks(), by: \.playlistId)
        let all = await db.playlists.playlists().sorted { $0.createdAt < $1.createdAt }.map { p in
            FilePlaylist(id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, tracks: (tracks[p.id] ?? []).map {
                FileTrack(bandId: $0.bandId, type: $0.type, tralbumId: $0.tralbumId, trackId: $0.trackId, title: $0.title, artist: $0.artist, album: $0.album, artId: $0.artId, addedAt: $0.addedAt)
            })
        }
        let e = JSONEncoder(); e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(PlaylistFile(version: 1, playlists: all))).flatMap { String(data: $0, encoding: .utf8) } ?? ""
    }

    /// Adds each playlist whose name is not here yet and returns how many; nil when the file is not a playlist file.
    public func `import`(_ text: String) async -> Int? {
        // The file is the person's, but anything could be in it: parsed as data, cleaned as typed input, never run.
        if text.utf16.count > Self.maxFile { return nil }
        guard let file = try? JSONDecoder().decode(PlaylistFile.self, from: Data(text.utf8)) else { return nil }
        let now = clock()
        let newId = newId
        return await db.transaction { d in
            var names = Set(await d.playlists.playlists().map(\.name))
            var ids = Set(await d.playlists.ids())   // a deleted playlist's id is never used again: the server would not take it
            var added = 0
            // Row caps keep a hand-edited file from filling the phone (security review).
            for p in file.playlists.prefix(Self.maxPlaylists) {
                guard let name = Self.clean(p.name), names.insert(name).inserted else { continue }
                let id = Self.validId(p.id) && !ids.contains(p.id) ? p.id : newId()
                ids.insert(id)
                let tracks = Array(Self.distinct(p.tracks.filter { $0.trackId > 0 && $0.bandId > 0 && $0.tralbumId > 0 && ($0.type == "a" || $0.type == "t") }, by: \.trackId).prefix(Self.maxTracks))
                await d.playlists.put(Playlist(id: id, name: name, createdAt: p.createdAt > 0 ? p.createdAt : now, updatedAt: now, lastAddedAt: tracks.map(\.addedAt).max() ?? now))
                await d.playlists.putTracks(tracks.enumerated().map { i, t in
                    PlaylistTrack(playlistId: id, trackId: t.trackId, bandId: t.bandId, type: t.type, tralbumId: t.tralbumId, title: Self.take(t.title, 400), artist: Self.take(t.artist, 400), album: Self.take(t.album, 400),
                                  artId: max(t.artId, 0), position: i, addedAt: t.addedAt, changedAt: now)
                })
                added += 1
            }
            return added
        }
    }

    private static func row(_ id: String, _ r: TrackRef, _ position: Int, _ at: Int64) -> PlaylistTrack {
        PlaylistTrack(playlistId: id, trackId: r.trackId, bandId: r.bandId, type: r.type, tralbumId: r.tralbumId, title: take(r.title, 400), artist: take(r.artist, 400), album: take(r.album, 400),
                      artId: r.artId, position: position, addedAt: at, changedAt: at)
    }
    private static func distinct(_ tracks: [TrackRef]) -> [TrackRef] { distinct(tracks, by: \.trackId) }
    private static func distinct<T, K: Hashable>(_ xs: [T], by key: (T) -> K) -> [T] { var seen = Set<K>(); return xs.filter { seen.insert(key($0)).inserted } }

    // ---- 006 slice D: the sync's side (sync/Sync.kt). import() above merges by name and is not part of it. ----

    /// What changed on this phone after `afterMs`, marks included.
    public func changedSince(afterMs: Int64) async -> (lists: [Playlist], tracks: [PlaylistTrack]) {
        await db.transaction { d in (lists: await d.playlists.changed(afterMs), tracks: await d.playlists.changedTracks(afterMs)) }
    }

    /// Rows another device changed, as the server sent them (AC-27). A delete always lands. Anything else leaves a row that
    /// changed here since the sync began: that one goes up next time and is then the last the server received. A row written
    /// here keeps the stamp it had, so what was pulled is never sent back.
    public func merge(lists: [Playlist], tracks: [PlaylistTrack], startedAt: Int64) async {
        await db.transaction { d in
            for p in lists {
                let mine = await d.playlists.raw(p.id)
                if mine?.deleted == true || (mine == nil && p.deleted) { continue }
                if p.deleted { await d.playlists.clearTracks(p.id); var m = mine!; m.deleted = true; m.rank = nil; await d.playlists.put(m); continue }
                if let mine, mine.updatedAt >= startedAt { continue }
                // A name reaches the lock screen and the car, wherever it came from.
                guard let name = Self.clean(p.name) else { continue }
                var m = p; m.name = name; m.rank = p.rank.flatMap { (0...2).contains($0) ? $0 : nil }; m.updatedAt = mine?.updatedAt ?? 0
                await d.playlists.put(m)
            }
            // Nothing is taken for a playlist that is not here or is deleted here.
            var live: [String: Bool] = [:]
            var taken: [PlaylistTrack] = []
            for t in tracks {
                if live[t.playlistId] == nil { live[t.playlistId] = await d.playlists.raw(t.playlistId)?.deleted == false }
                if live[t.playlistId] != true { continue }
                let mine = await d.playlists.rawTrack(t.playlistId, t.trackId)
                if let mine, mine.changedAt >= startedAt { continue }
                var m = t; m.title = Self.words(t.title); m.artist = Self.words(t.artist); m.album = Self.words(t.album); m.changedAt = mine?.changedAt ?? 0
                taken.append(m)
            }
            await d.playlists.putTracks(taken)
        }
    }

    private static let maxFile = 8_000_000
    private static let maxPlaylists = 500
    private static let maxTracks = 10_000
    public static let nameMax = 100
    private static func validId(_ s: String) -> Bool { (1...64).contains(s.utf8.count) && s.utf8.allSatisfy { ($0 >= 48 && $0 <= 57) || ($0 >= 65 && $0 <= 90) || ($0 >= 97 && $0 <= 122) || $0 == 45 } }
    /// Characters, not UTF-16 units as Kotlin's `take` counts: the same for anything a person types.
    private static func take(_ s: String, _ n: Int) -> String { String(s.prefix(n)) }
    // A name reaches the lock screen and the car: control and direction-override characters go (security review).
    private static func withoutControl(_ s: String) -> String {
        var out = String.UnicodeScalarView()
        for u in s.unicodeScalars { switch u.properties.generalCategory { case .control, .format, .surrogate, .privateUse, .unassigned: break; default: out.append(u) } }
        return String(out)
    }
    public static func clean(_ name: String) -> String? {
        let t = take(withoutControl(name).trimmingCharacters(in: .whitespacesAndNewlines), nameMax)
        return t.isEmpty ? nil : t
    }
    /// A track's words as another device sent them: they reach the lock screen and the car like a name does.
    private static func words(_ s: String) -> String { take(withoutControl(s), 400) }
    /// One order for the page, the player and the car. Recency picks the three; they are drawn in a fixed order, so an add never moves a slot (the person, 2026-11-04).
    public static func order(_ list: [PlaylistSummary]) -> [PlaylistSummary] {
        let ranked = list.sorted { a, b in
            if (a.rank ?? .max) != (b.rank ?? .max) { return (a.rank ?? .max) < (b.rank ?? .max) }
            if a.lastAddedAt != b.lastAddedAt { return a.lastAddedAt > b.lastAddedAt }
            if a.createdAt != b.createdAt { return a.createdAt > b.createdAt }
            return a.id < b.id
        }
        let top = ranked.prefix(3).sorted { a, b in
            if (a.rank ?? .max) != (b.rank ?? .max) { return (a.rank ?? .max) < (b.rank ?? .max) }
            if a.createdAt != b.createdAt { return a.createdAt < b.createdAt }
            return a.id < b.id
        }
        return top + ranked.dropFirst(3)
    }
}

private struct PlaylistFile: Codable {
    var version: Int
    var playlists: [FilePlaylist]
}
private struct FilePlaylist: Codable {
    var id: String, name: String
    var createdAt: Int64, updatedAt: Int64
    var tracks: [FileTrack]
    init(id: String, name: String, createdAt: Int64, updatedAt: Int64, tracks: [FileTrack]) { self.id = id; self.name = name; self.createdAt = createdAt; self.updatedAt = updatedAt; self.tracks = tracks }
    enum CodingKeys: String, CodingKey { case id, name, createdAt, updatedAt, tracks }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        self.init(id: try c.decodeIfPresent(String.self, forKey: .id) ?? "", name: try c.decode(String.self, forKey: .name), createdAt: try c.decodeIfPresent(Int64.self, forKey: .createdAt) ?? 0,
                  updatedAt: try c.decodeIfPresent(Int64.self, forKey: .updatedAt) ?? 0, tracks: try c.decodeIfPresent([FileTrack].self, forKey: .tracks) ?? [])
    }
}
private struct FileTrack: Codable {
    var bandId: Int64, tralbumId: Int64, trackId: Int64, artId: Int64, addedAt: Int64
    var type: String, title: String, artist: String, album: String
    init(bandId: Int64, type: String, tralbumId: Int64, trackId: Int64, title: String, artist: String, album: String, artId: Int64, addedAt: Int64) {
        self.bandId = bandId; self.type = type; self.tralbumId = tralbumId; self.trackId = trackId; self.title = title; self.artist = artist; self.album = album; self.artId = artId; self.addedAt = addedAt
    }
    enum CodingKeys: String, CodingKey { case bandId, type, tralbumId, trackId, title, artist, album, artId, addedAt }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        func n(_ k: CodingKeys) throws -> Int64 { try c.decodeIfPresent(Int64.self, forKey: k) ?? 0 }
        func s(_ k: CodingKeys) throws -> String { try c.decodeIfPresent(String.self, forKey: k) ?? "" }
        self.init(bandId: try n(.bandId), type: try s(.type), tralbumId: try n(.tralbumId), trackId: try n(.trackId), title: try s(.title), artist: try s(.artist), album: try s(.album), artId: try n(.artId), addedAt: try n(.addedAt))
    }
}
