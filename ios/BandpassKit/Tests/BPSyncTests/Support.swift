import Foundation
import Testing
import BPModel
@testable import BPSync

// Shared harness: the repo's fixtures, in-memory stores that behave like the Kotlin Room ones the tests ran through, and a URLProtocol
// stub standing in for the local HTTP server of the Kotlin tests. Nothing here touches the network.

enum Repo {
    /// BANDPASS_REPO, else up from this file.
    static let root: URL = {
        if let e = ProcessInfo.processInfo.environment["BANDPASS_REPO"], !e.isEmpty { return URL(fileURLWithPath: e) }
        var dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        while dir.path != "/" {
            if FileManager.default.fileExists(atPath: dir.appendingPathComponent("tests/fixtures").path) { return dir }
            dir = dir.deletingLastPathComponent()
        }
        fatalError("tests/fixtures not found")
    }()
    static func json(_ rel: String) -> JSONValue {
        let text = (try? String(contentsOf: root.appendingPathComponent(rel), encoding: .utf8)) ?? ""
        return JSONValue(parsing: text) ?? .null
    }
}

func json(_ s: String) -> JSONValue { JSONValue(parsing: s) ?? .null }
let wireFixture = Repo.json("tests/fixtures/phone-wire.json")
let TOKEN = "bp_" + String(repeating: "a", count: 43)
let NOW0: Int64 = 1_800_000_000_000
let DAY: Int64 = 86_400_000

func isOther(_ u: Unicode.Scalar) -> Bool {
    switch u.properties.generalCategory { case .control, .format, .surrogate, .privateUse, .unassigned: return true; default: return false }
}

final class Box<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock(); private var v: T
    init(_ v: T) { self.v = v }
    var value: T { get { lock.lock(); defer { lock.unlock() }; return v } set { lock.lock(); v = newValue; lock.unlock() } }
}
extension Box where T == Int64 { static func clock() -> Box<Int64> { Box(NOW0) } }

/// The phone's side of the ports in one place: the token and standing (as Settings keeps them), the heard table (first time kept), the nightly list, plays and the two outboxes.
final class Device: SyncStore, HeardPort, RecPort, ListenPort, @unchecked Sendable {
    var tokenValue: String?, stateValue: SyncState?, keeps = true
    /// The last standing handed to save, token or not, and how many times.
    var saved: SyncState?, saves = 0
    var order: [String] = [], at: [String: Int64] = [:]
    var rows: [RecRow] = [], replaced = 0, fanList: [FanPick] = []
    var plays: [Listen] = [], actionRows: [QueuedAction] = [], misfitRows: [QueuedMisfit] = []

    func token() async -> String? { tokenValue }
    func state() async -> SyncState? { stateValue }
    func connect(token: String, state: SyncState) async -> Bool { if !keeps { return false }; tokenValue = token; stateValue = state; return true }
    func save(_ state: SyncState) async { saved = state; saves += 1; if tokenValue != nil { stateValue = state } }
    func clear() async { tokenValue = nil; stateValue = nil }

    func since(afterMs: Int64) async -> [Heard] { order.filter { at[$0]! > afterMs }.map { Heard(key: $0, at: at[$0]!) } }
    func add(_ rows: [Heard]) async { for r in rows where at[r.key] == nil { order.append(r.key); at[r.key] = r.at } }
    func mark(_ key: String, _ ms: Int64) { if at[key] == nil { order.append(key) }; at[key] = ms }
    var heardKeys: Set<String> { Set(order) }

    func replace(_ rows: [RecRow]) async { self.rows = rows; replaced += 1 }
    func fans(_ list: [FanPick]) async { fanList = list }

    func listen(_ l: Listen) { if !plays.contains(where: { $0.key == l.key && $0.at == l.at }) { plays.append(l) } }
    func since(afterMs: Int64) async -> [Listen] { plays.filter { $0.at > afterMs }.sorted { $0.at < $1.at } }
}
final class ActionBox: Outbox, @unchecked Sendable {
    let d: Device; init(_ d: Device) { self.d = d }
    func waiting() async -> [QueuedAction] { d.actionRows.sorted { $0.at < $1.at } }
    func sent(_ rows: [QueuedAction]) async { d.actionRows.removeAll { rows.contains($0) } }
}
final class MisfitBox: Outbox, @unchecked Sendable {
    let d: Device; init(_ d: Device) { self.d = d }
    func waiting() async -> [QueuedMisfit] { d.misfitRows.sorted { $0.at < $1.at } }
    func sent(_ rows: [QueuedMisfit]) async { d.misfitRows.removeAll { rows.contains($0) } }
}

/// data/Negatives.kt over a dictionary: the same rows (mine, seen), the same rules.
final class MemoryNegatives: NegativePort, @unchecked Sendable {
    private struct Id: Hashable { let kind: String, id: String }
    private var order: [Id] = [], rows: [Id: Negative] = [:]
    var owner: Int64?
    static let cap = 10_000

    func put(_ list: [Negative]) { for n in list { let k = Id(kind: n.kind, id: n.id); if rows[k] == nil { order.append(k) }; rows[k] = n } }
    /// `order` may hold a dropped key (a drop is one dictionary write, so a Clear of 12,000 stays linear); a key put back is listed where it first stood.
    private func all() -> [Negative] { var seen = Set<Id>(); return order.filter { rows[$0] != nil && seen.insert($0).inserted }.compactMap { rows[$0] } }
    private func drop(_ k: Id) { rows[k] = nil }
    var items: Set<String> { Set(all().filter { $0.kind == "item" && $0.mine }.map(\.id)) }
    var count: Int { all().filter(\.mine).count }
    /// "kind:id" to "<mine><seen>" as 0 and 1.
    var flags: [String: String] { Dictionary(uniqueKeysWithValues: all().map { ("\($0.kind):\($0.id)", "\($0.mine ? 1 : 0)\($0.seen ? 1 : 0)") }) }

    func hide(_ itemKey: String, fan: Int64) async -> Hid {
        if !(await belongsTo(fan)) { return .notYours }
        let row = rows[Id(kind: "item", id: itemKey)]
        if row?.mine == true { return .done }
        if all().filter({ $0.mine && $0.kind == "item" }).count >= Self.cap { return .full }
        put([Negative(kind: "item", id: itemKey, mine: true, seen: row?.seen ?? false)]); return .done
    }
    func restore(_ itemKey: String) { let k = Id(kind: "item", id: itemKey); if var r = rows[k] { r.mine = false; rows[k] = r } }
    func clear(connected: Int64?) {
        if let c = connected, owner != c { rows = [:]; order = [] } else { for k in order where rows[k] != nil { rows[k]!.mine = false } }
    }
    func pending() async -> Int { all().filter { $0.mine != $0.seen }.count }
    func belongsTo(_ fan: Int64) async -> Bool {
        if owner == fan { return true }
        if !rows.isEmpty { return false }
        owner = fan; return true
    }
    func waiting() async -> (hidden: [Hidden], restored: [Hidden]) {
        let a = all()
        return (a.filter { $0.mine && !$0.seen }.map { Hidden(kind: $0.kind, id: $0.id) }, a.filter { !$0.mine && $0.seen }.map { Hidden(kind: $0.kind, id: $0.id) })
    }
    func merge(_ set: [Hidden]) async {
        let have = rows
        put(set.map { e in Negative(kind: e.kind, id: e.id, mine: have[Id(kind: e.kind, id: e.id)]?.mine ?? true, seen: true) })
        let there = Set(set.map { Id(kind: $0.kind, id: $0.id) })
        for (k, r) in have where !there.contains(k) && (r.seen || !r.mine) { drop(k) }
    }
}

/// data/Playlists.kt's own side and its sync side, over dictionaries.
final class MemoryPlaylists: PlaylistPort, @unchecked Sendable {
    private struct TK: Hashable { let list: String, track: Int64 }
    private var listOrder: [String] = [], lists: [String: Playlist] = [:], tracks: [TK: PlaylistTrack] = [:]
    private let clock: @Sendable () -> Int64, newId: @Sendable () -> String
    init(clock: @escaping @Sendable () -> Int64, newId: @escaping @Sendable () -> String) { self.clock = clock; self.newId = newId }

    private static func clean(_ name: String) -> String? {
        let s = String(name.unicodeScalars.filter { !isOther($0) }.map(Character.init)).trimmingCharacters(in: .whitespacesAndNewlines)
        let cut = String(s.prefix(100)); return cut.isEmpty ? nil : cut
    }
    private func words(_ s: String) -> String { String(String(s.unicodeScalars.filter { !isOther($0) }.map(Character.init)).prefix(400)) }
    private func put(_ p: Playlist) { if lists[p.id] == nil { listOrder.append(p.id) }; lists[p.id] = p }
    private func one(_ id: String) -> Playlist? { lists[id].flatMap { $0.deleted ? nil : $0 } }
    private func live(_ id: String) -> [PlaylistTrack] {
        tracks.values.filter { $0.playlistId == id && !$0.removed }.sorted { ($0.position, $0.addedAt, $0.trackId) < ($1.position, $1.addedAt, $1.trackId) }
    }
    private func row(_ id: String, _ r: TrackRef, _ position: Int, _ at: Int64) -> PlaylistTrack {
        PlaylistTrack(playlistId: id, trackId: r.trackId, bandId: r.bandId, type: r.type, tralbumId: r.tralbumId, title: String(r.title.prefix(400)), artist: String(r.artist.prefix(400)),
                      album: String(r.album.prefix(400)), artId: r.artId, position: position, addedAt: at, changedAt: at)
    }

    @discardableResult func create(_ name: String, first: [TrackRef] = []) -> String? {
        guard let clean = Self.clean(name) else { return nil }
        let now = clock(), id = newId()
        put(Playlist(id: id, name: clean, createdAt: now, updatedAt: now, lastAddedAt: now))
        var seen = Set<Int64>()
        for (i, r) in first.filter({ seen.insert($0.trackId).inserted }).enumerated() { tracks[TK(list: id, track: r.trackId)] = row(id, r, i, now) }
        return id
    }
    func rename(_ id: String, _ name: String) { guard let clean = Self.clean(name), var p = one(id) else { return }; p.name = clean; p.updatedAt = clock(); put(p) }
    func delete(_ id: String) {
        for k in tracks.keys where k.list == id { tracks[k] = nil }
        if var p = lists[id] { p.deleted = true; p.rank = nil; p.updatedAt = clock(); lists[id] = p }
    }
    @discardableResult func toggle(_ id: String, _ refs: [TrackRef]) -> [Int64] {
        guard var p = one(id) else { return [] }
        let held = live(id), have = Set(held.map(\.trackId))
        var seen = Set<Int64>()
        let missing = refs.filter { seen.insert($0.trackId).inserted }.filter { !have.contains($0.trackId) }
        let now = clock()
        if missing.isEmpty {
            let ids = Set(refs.map(\.trackId))
            for t in held where ids.contains(t.trackId) { var r = t; r.removed = true; r.changedAt = now; tracks[TK(list: id, track: t.trackId)] = r }
            p.updatedAt = now; put(p); return []
        }
        let next = (held.map(\.position).max() ?? -1) + 1
        for (i, r) in missing.enumerated() { tracks[TK(list: id, track: r.trackId)] = row(id, r, next + i, now) }
        p.updatedAt = now; p.lastAddedAt = now; put(p)
        return missing.map(\.trackId)
    }
    /// The lists as they are drawn: not deleted, in creation order.
    func names() -> [String] { listOrder.compactMap { lists[$0] }.filter { !$0.deleted }.sorted { ($0.createdAt, $0.id) < ($1.createdAt, $1.id) }.map(\.name) }
    func trackIds(_ id: String) -> [Int64] { live(id).map(\.trackId) }
    func putTracks(_ t: [PlaylistTrack]) { for x in t { tracks[TK(list: x.playlistId, track: x.trackId)] = x } }

    func changedSince(afterMs: Int64) async -> (lists: [Playlist], tracks: [PlaylistTrack]) {
        (listOrder.compactMap { lists[$0] }.filter { $0.updatedAt > afterMs }, tracks.values.filter { $0.changedAt > afterMs }.sorted { ($0.playlistId, $0.trackId) < ($1.playlistId, $1.trackId) })
    }
    func merge(lists incoming: [Playlist], tracks incomingTracks: [PlaylistTrack], startedAt: Int64) async {
        for p in incoming {
            let mine = lists[p.id]
            if mine?.deleted == true || (mine == nil && p.deleted) { continue }
            if p.deleted {
                for k in tracks.keys where k.list == p.id { tracks[k] = nil }
                var m = mine!; m.deleted = true; m.rank = nil; put(m); continue
            }
            if let m = mine, m.updatedAt >= startedAt { continue }
            guard let name = Self.clean(p.name) else { continue }
            var q = p; q.name = name; q.rank = p.rank.flatMap { (0...2).contains($0) ? $0 : nil }; q.updatedAt = mine?.updatedAt ?? 0; put(q)
        }
        var liveCache: [String: Bool] = [:]
        var taken: [PlaylistTrack] = []
        for t in incomingTracks {
            if liveCache[t.playlistId] == nil { liveCache[t.playlistId] = lists[t.playlistId]?.deleted == false }
            if liveCache[t.playlistId] != true { continue }
            let mine = tracks[TK(list: t.playlistId, track: t.trackId)]
            if let m = mine, m.changedAt >= startedAt { continue }
            var x = t; x.title = words(t.title); x.artist = words(t.artist); x.album = words(t.album); x.changedAt = mine?.changedAt ?? 0
            taken.append(x)
        }
        putTracks(taken)
    }
}

// MARK: - The URLProtocol stand-in for the Kotlin tests' local server

struct Seen: Sendable {
    var method: String, path: String, url: String
    var auth: String?, tag: String?, cookie: String?, type: String?, timeout: TimeInterval = 0
    var body: String
}
enum Stubbed: Sendable {
    case answer(Int, headers: [String: String] = [:], body: Data = Data())
    case redirect(String)
    case fail
    static func text(_ status: Int, _ body: String, etag: String? = nil) -> Stubbed { .answer(status, headers: etag.map { ["ETag": $0] } ?? [:], body: Data(body.utf8)) }
}

final class StubProtocol: URLProtocol, @unchecked Sendable {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var routes: [String: Web] = [:]
    static func register(_ w: Web) { lock.lock(); routes[w.host] = w; lock.unlock() }
    private static func route(_ host: String?) -> Web? { lock.lock(); defer { lock.unlock() }; return host.flatMap { routes[$0] } }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        guard let url = request.url, let web = Self.route(url.host) else { client?.urlProtocol(self, didFailWithError: URLError(.cannotFindHost)); return }
        var body = Data()
        if let s = request.httpBodyStream {
            s.open(); var buf = [UInt8](repeating: 0, count: 65_536)
            while s.hasBytesAvailable { let n = s.read(&buf, maxLength: buf.count); if n <= 0 { break }; body.append(buf, count: n) }
            s.close()
        } else if let b = request.httpBody { body = b }
        let seen = Seen(method: request.httpMethod ?? "GET", path: url.path + (url.query.map { "?" + $0 } ?? ""), url: url.absoluteString,
                        auth: request.value(forHTTPHeaderField: "Authorization"), tag: request.value(forHTTPHeaderField: "If-None-Match"),
                        cookie: request.value(forHTTPHeaderField: "Cookie"), type: request.value(forHTTPHeaderField: "Content-Type"), timeout: request.timeoutInterval, body: String(decoding: body, as: UTF8.self))
        switch web.answer(seen) {
        case .fail: client?.urlProtocol(self, didFailWithError: URLError(.cannotConnectToHost))
        case .redirect(let to):
            let r302 = HTTPURLResponse(url: url, statusCode: 302, httpVersion: "HTTP/1.1", headerFields: ["Location": to])!
            client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: URL(string: to, relativeTo: url)!.absoluteURL), redirectResponse: r302)
            // A client that refuses the redirect gets the 302 itself.
            client?.urlProtocol(self, didReceive: r302, cacheStoragePolicy: .notAllowed); client?.urlProtocolDidFinishLoading(self)
        case .answer(let status, let headers, let data):
            let r = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
            client?.urlProtocol(self, didReceive: r, cacheStoragePolicy: .notAllowed)
            if !data.isEmpty { client?.urlProtocol(self, didLoad: data) }
            client?.urlProtocolDidFinishLoading(self)
        }
    }
}

/// One stubbed host per test, so tests running in parallel never see each other's requests.
final class Web: @unchecked Sendable {
    private static let counter = Box<Int>(0)
    let host: String
    private let lock = NSLock()
    private var log: [Seen] = []
    private let make: @Sendable (Seen) -> Stubbed
    private var down = false
    init(_ make: @escaping @Sendable (Seen) -> Stubbed) {
        Web.counter.value += 1; host = "w\(Web.counter.value)-\(UInt32.random(in: 0...UInt32.max)).test"; self.make = make
        StubProtocol.register(self)
    }
    func answer(_ s: Seen) -> Stubbed { lock.lock(); log.append(s); let d = down; lock.unlock(); return d ? .fail : make(s) }
    var seen: [Seen] { lock.lock(); defer { lock.unlock() }; return log }
    /// The server goes away: the next request fails to connect.
    func stop() { lock.lock(); down = true; lock.unlock() }
    static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.protocolClasses = [StubProtocol.self]; c.httpCookieStorage = nil; c.httpShouldSetCookies = false; c.urlCache = nil
        return URLSession(configuration: c)
    }()
    var server: HttpServer { HttpServer(base: "https://\(host)", session: Web.session)! }
}

/// A Server whose unlisted calls are a test failure, as the Kotlin fakes' `error("no ... here")`.
func unexpected<T>(_ what: String, _ value: T) -> T { Issue.record("no \(what) here"); return value }

struct NoHeard: HeardPort {
    func since(afterMs: Int64) async -> [Heard] { [] }
    func add(_ rows: [Heard]) async {}
}
