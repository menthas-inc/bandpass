import Foundation
import BPModel

/// The server over HTTPS (port of K/sync/Sync.kt's HttpServer). No cookie store, no cache and no redirect: an ephemeral session, a bearer token in the Authorization
/// header and nowhere else (never a URL, a log or an error), a body read only up to its cap. Every failure is `unreachable` (or `away`) and says nothing of what it was.
public struct HttpServer: Server {
    private let base: String
    private let session: URLSession

    private static let timeout: TimeInterval = 20, likeTimeout: TimeInterval = 5
    private static let maxBytes = 8_000_000, recsBytes = 1_000_000, scenesBytes = 2_000_000
    private static let tagPattern = Pattern("[\\x21-\\x7E]{1,200}")

    /// `base`: the server's address, https only; nil for any other (an empty `SYNC_SERVER` is no server, and the app then sends nothing). `session`: for a test's URLProtocol.
    public init?(base: String, session: URLSession? = nil) {
        guard let u = URL(string: base), u.scheme?.lowercased() == "https", let h = u.host, !h.isEmpty, u.user == nil, u.password == nil else { return nil }
        self.base = base.hasSuffix("/") ? String(base.dropLast()) : base
        self.session = session ?? HttpServer.makeSession()
    }

    static func makeSession() -> URLSession {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil; c.httpShouldSetCookies = false; c.httpCookieAcceptPolicy = .never
        c.urlCache = nil; c.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData; c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }

    /// The list's tag as it may be sent back in a header: printable, short, or none at all.
    public static func tag(_ header: String?) -> String { header.flatMap { tagPattern.matches($0) ? $0 : nil } ?? "" }

    /// Spec 038: the three remote-control routes of a device, over this server's connection rules.
    public func remote(token: @escaping @Sendable () async -> String?, device: String, name: String) -> HttpRemote { HttpRemote(base: base, token: token, device: device, name: name, session: session) }

    public func me(token: String) async -> Answer<Int64> { await call(token, "/me", nil) { Wire.fan($0) } }
    public func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { await call(token, "/sync/heard", Wire.heardBody(since: since, add: add)) { Wire.heardPage($0, now: now) } }
    public func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { await call(token, "/sync/playlists", Wire.playlistsBody(since: since, lists: lists, tracks: tracks)) { Wire.playlistPage($0) } }
    public func listens(token: String, rows: [Listen]) async -> Answer<Int64> { await call(token, "/sync/listens", Wire.listensBody(rows)) { Wire.stored($0) } }
    public func actions(token: String, rows: [QueuedAction]) async -> Answer<Int64> { await call(token, "/sync/actions", Wire.actionsBody(rows)) { Wire.stored($0) } }
    public func misfits(token: String, rows: [QueuedMisfit]) async -> Answer<Int64> { await call(token, "/sync/misfits", Wire.misfitsBody(rows)) { Wire.stored($0) } }
    public func negatives(token: String, since: Int64, add: [Hidden], remove: [Hidden]) async -> Answer<NegPage> { await call(token, "/sync/negatives", Wire.negativesBody(since: since, add: add, remove: remove)) { Wire.negativesPage($0) } }

    /// The fan's list file: the same connection rules as `call`, asked with the kept copy's tag, and never more than a megabyte read.
    public func recs(token: String, tag: String, fan: Int64) async -> Answer<RecsAnswer> {
        let r = await fetch(token, "GET", "/recs", nil, tag: tag, cap: Self.recsBytes, timeout: Self.timeout)
        switch r.status {
        case 401: return .refused
        case 304: return .ok(.same)
        case 404: return .ok(.none)
        case 200:
            // A page that did not come is dropped whole; nothing of the list is kept or said.
            guard let t = r.text, let page = Wire.recs(t, fan: fan) else { return .unreachable }
            return .ok(.fresh(tag: Self.tag(r.etag), page: page))
        default: return .unreachable
        }
    }

    /// Spec 020: music like a seed.
    public func like(token: String, seeds: [LikeSeed.SeedKey], buyers: [Int64]) async -> Liked {
        let r = await asked(token, "/like", Wire.likeBody(seeds, buyers: buyers))
        switch r.status {
        case 200: return r.text.flatMap { Wire.likePage($0) }.map { .ok($0) } ?? .away
        case 401: return .refused
        case 404: return .noData
        case 409: return .busy
        case 429: return .tooMany
        default: return .away
        }
    }

    /// Spec 026: the fan's scores for a list's keys. Keys the server would refuse are not sent.
    public func taste(token: String, keys: [String]) async -> Tasted { await tasted(token, "/taste", keys, Wire.tastePage) }
    /// Spec 033: as `taste`, on the scenes atlas; the keys sorted, so the body says nothing of the list's order.
    public func sceneAlbum(token: String, keys: [String]) async -> Tasted { await tasted(token, "/scenes/album", keys.sorted(), Wire.scenePage) }
    /// Spec 036: the track each album of `keys` starts on. Keys or an ask the server would refuse are not sent.
    public func picks(token: String, ask: PickAsk, keys: [String]) async -> Picked {
        guard let body = Wire.picksBody(keys, ask) else { return .away }
        let r = await asked(token, "/picks", body)
        switch r.status {
        case 200: return r.text.flatMap { Wire.picksPage($0, asked: Set(keys)) }.map { .ok($0) } ?? .away
        case 401: return .refused
        case 404: return .none
        case 429: return .tooMany
        default: return .away
        }
    }
    private func tasted(_ token: String, _ path: String, _ keys: [String], _ page: (String, Set<String>) -> TastePage?) async -> Tasted {
        guard let body = Wire.tasteBody(keys) else { return .away }
        let r = await asked(token, path, body)
        switch r.status {
        case 200: return r.text.flatMap { page($0, Set(keys)) }.map { .ok($0) } ?? .away
        case 401: return .refused
        case 404: return .none
        case 429: return .tooMany
        default: return .away
        }
    }

    /// Spec 037 AC-8: the two radio asks have an open address for an ask with no token.
    private static func open(_ token: String?, _ path: String) -> String { token == nil ? "/open" + path : path }
    public func sceneNames(token: String?, tag: String) async -> Answer<Tagged<SceneIndex>> { await got(token, Self.open(token, "/scenes/names"), tag, Self.scenesBytes) { Wire.sceneNames($0) } }
    public func sceneMine(token: String, tag: String) async -> Answer<Tagged<[MyScene]>> { await got(token, "/scenes", tag, Self.recsBytes) { Wire.sceneMine($0) } }
    public func sceneRadio(token: String?, id: Int64) async -> Answer<SceneRadio> {
        let r = await asked(token, Self.open(token, "/scenes/radio"), "{\"id\":\(id)}")
        switch r.status {
        case 200: return r.text.flatMap { Wire.sceneRadio($0) }.map { .ok($0) } ?? .unreachable
        case 401: return .refused
        case 404: return .ok(SceneRadio(id: id, name: "", rows: []))
        default: return .unreachable
        }
    }

    /// Spec 032: a read asked with the kept copy's tag (as `recs`): the copy stands on a 304, there is none on a 404.
    private func got<T: Sendable>(_ token: String?, _ path: String, _ tag: String, _ max: Int, _ read: (String) -> T?) async -> Answer<Tagged<T>> {
        let r = await fetch(token, "GET", path, nil, tag: tag, cap: max, timeout: Self.timeout)
        switch r.status {
        case 401: return .refused
        case 304: return .ok(.same)
        case 404: return .ok(.none)
        case 200:
            guard let raw = r.text, let v = read(raw) else { return .unreachable }
            return .ok(.fresh(tag: Self.tag(r.etag), value: v, raw: raw))
        default: return .unreachable
        }
    }

    /// An ask the person pressed for (020, 026): a POST, so every id travels in the body (020 AC-7); the same connection rules as `call`. Five seconds to connect and five between
    /// bytes: the server refuses by itself after four, so its word arrives inside them. The status (0 when there was none), and a 200's text when it is under a megabyte.
    private func asked(_ token: String?, _ path: String, _ body: String) async -> Fetched { await fetch(token, "POST", path, body, tag: "", cap: Self.recsBytes, timeout: Self.likeTimeout) }

    private func call<T: Sendable>(_ token: String, _ path: String, _ body: String?, _ read: (String) -> T?) async -> Answer<T> {
        let r = await fetch(token, body == nil ? "GET" : "POST", path, body, tag: "", cap: Self.maxBytes, timeout: Self.timeout)
        switch r.status {
        case 401: return .refused
        // An answer larger than any this server gives is no answer: it is not read into memory to find that out.
        case 200: return r.text.flatMap(read).map { .ok($0) } ?? .unreachable
        default: return .unreachable
        }
    }

    private struct Fetched { var status = 0; var etag: String?; var text: String? }

    /// One request. The text is a 200's body, and nil when it passes `cap` bytes: reading stops one byte past it.
    private func fetch(_ token: String?, _ method: String, _ path: String, _ body: String?, tag: String, cap: Int, timeout: TimeInterval) async -> Fetched {
        guard let url = URL(string: base + path) else { return Fetched() }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: timeout)
        req.httpMethod = method; req.httpShouldHandleCookies = false
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if !tag.isEmpty { req.setValue(tag, forHTTPHeaderField: "If-None-Match") }
        if let body { req.setValue("application/json", forHTTPHeaderField: "Content-Type"); req.httpBody = Data(body.utf8) }
        do {
            let (bytes, response) = try await session.bytes(for: req, delegate: NoRedirect())
            guard let http = response as? HTTPURLResponse else { return Fetched() }
            var out = Fetched(status: http.statusCode, etag: http.value(forHTTPHeaderField: "ETag"), text: nil)
            if http.statusCode == 200 {
                var data = Data()
                for try await b in bytes { data.append(b); if data.count > cap { return out } }
                out.text = String(decoding: data, as: UTF8.self)
            }
            return out
        } catch { return Fetched() }
    }
}

/// A redirect is not followed: the 302 itself is the answer.
final class NoRedirect: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
