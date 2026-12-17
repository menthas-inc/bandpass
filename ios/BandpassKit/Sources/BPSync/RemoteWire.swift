import Foundation
import BPModel

/// Spec 038: the held stream's events and the two posts, read and written as `Wire` does: field by field, the queue's known fields alone, and a wrong one refuses the whole message (AC-28).
public enum RemoteWire {
    static let maxTracks = 5_000, maxText = 300

    /// One `data:` line of the stream; anything else (a comment, a blank, a cut or mistyped event) is nil.
    public static func event(_ line: String) -> RemoteEvent? {
        guard line.hasPrefix("data:"), let o = JSONValue(parsing: String(line.dropFirst(5)))?.object else { return nil }
        var r = Read(o)
        let now = Int64(r.int("now")), kind = r.str("event")
        guard !r.bad else { return nil }
        let body: RemoteEvent.Body?
        switch kind {
        case "beat": body = .beat
        case "watched": let on = r.bool("on"); body = r.bad ? nil : .watched(on)
        case "lost": let to = r.str("to"); body = r.bad ? nil : .lost(to: to)
        case "press": body = press(o).map { .press(id: $0.0, from: $0.1, $0.2) }
        case "state": body = state(o).map { .state($0) }
        default: body = nil
        }
        return body.map { RemoteEvent(now: now, $0) }
    }

    private static func state(_ o: [String: JSONValue]) -> RemoteState? {
        var r = Read(o)
        var s = RemoteState(player: nil)
        if let p = o["player"], !p.isNull {
            guard let name = p["name"]?.string else { return nil }
            s.player = Wire.words(name, maxText)
            s.v = r.int("v"); s.index = r.int("index"); s.positionMs = r.int("positionMs"); s.ageMs = r.int("ageMs"); s.durationMs = r.int("durationMs")
            s.sounding = r.bool("sounding"); s.starting = r.bool("starting"); s.note = Wire.words(r.str("note", ""), maxText)
            s.quiet = r.bool("quiet", false); s.you = r.bool("you", false)
            if let q = o["queue"] {
                guard let refs = refs(q) else { return nil }
                s.queue = refs; s.source = Wire.words(r.str("source", ""), maxText)
                if s.index >= refs.count { return nil }
            }
        } else {
            s.was = o["was"]?.string.map { Wire.words($0, maxText) }; s.fresh = r.bool("fresh", false); s.you = r.bool("you", false)
        }
        if let d = o["did"], !d.isNull { s.did = d.string.map { Wire.words($0, maxText) }; if s.did?.isEmpty ?? true { return nil } }
        s.no = r.bool("no", false); s.plays = r.int("plays", 0); s.playedS = r.int("playedS", 0); s.heard = r.bool("heard", false)
        return r.bad ? nil : s
    }

    private static func press(_ o: [String: JSONValue]) -> (String, String, RemoteDo)? {
        var r = Read(o)
        let id = r.str("id"), from = Wire.words(r.str("who"), maxText), kind = r.str("press")
        let d: RemoteDo?
        switch kind {
        case "play": d = .play
        case "pause": d = .pause
        case "next": d = .next
        case "previous": d = .previous
        case "retry": d = .retry
        case "yield": d = .yield
        case "albumStep": let by = r.int("by", min: -1); d = by == 0 || by > 1 ? nil : .albumStep(by)
        case "seek": d = .seek(ms: r.int("ms"))
        case "jump": d = .jump(v: r.int("v"), at: r.int("at"))
        case "remove": d = .remove(v: r.int("v"), at: r.int("at"))
        case "move": d = .move(v: r.int("v"), from: r.int("from"), to: r.int("to"))
        case "clear": d = .clear(v: r.int("v"))
        case "start": d = saved(o["queue"]).map { .start($0) }
        case "album": d = o["refs"].flatMap(refs).map { .album($0, source: Wire.words(r.str("source", ""), maxText)) }
        case "add": d = o["refs"].flatMap(refs).map { .add($0, next: r.bool("next", false)) }
        default: d = nil
        }
        guard !r.bad, !id.isEmpty, let d else { return nil }
        return (id, from, d)
    }

    private static func saved(_ e: JSONValue?) -> SavedQueue? {
        guard let o = e?.object, let items = o["items"].flatMap(refs) else { return nil }
        var r = Read(o)
        let q = SavedQueue(source: Wire.words(r.str("source", ""), maxText), items: items, index: r.int("index"), positionMs: Int64(r.int("positionMs")))
        return r.bad || q.index >= items.count ? nil : q
    }

    private static func refs(_ e: JSONValue) -> [TrackRef]? {
        guard let a = e.array, a.count <= maxTracks else { return nil }
        var out: [TrackRef] = []; out.reserveCapacity(a.count)
        for v in a { guard let r = ref(v) else { return nil }; out.append(r) }
        return out
    }

    /// TrackRef's own fields and types, and nothing else (server/remote.mjs REF); the words are cleaned and cut again here.
    private static func ref(_ e: JSONValue) -> TrackRef? {
        guard let o = e.object else { return nil }
        var r = Read(o)
        let type = r.str("type")
        guard type == "a" || type == "t" else { return nil }
        let t = TrackRef(bandId: Int64(r.int("bandId")), type: type, tralbumId: Int64(r.int("tralbumId")), trackId: Int64(r.int("trackId")),
                         title: Wire.words(r.str("title", ""), maxText), artist: Wire.words(r.str("artist", ""), maxText), artId: Int64(r.int("artId", 0)), album: Wire.words(r.str("album", ""), maxText),
                         lead: r.bool("lead", false), albumId: Int64(r.int("albumId", 0)), queued: r.bool("queued", false), origin: Wire.words(r.str("origin", ""), maxText),
                         scene: Int64(r.int("scene", -1, min: -1)), sceneName: Wire.words(r.str("sceneName", ""), maxText), pick: Int64(r.int("pick", 0, min: -1)),
                         how: Wire.words(r.str("how", ""), maxText), guest: r.bool("guest", false))
        return r.bad ? nil : t
    }

    // MARK: Writing

    public static func postBody(_ p: RemotePost) -> String {
        if p.end { return JSONValue.object(["end": true]).jsonString }
        var o: [String: JSONValue] = ["claim": .bool(p.claim), "v": .int(Int64(p.v)), "index": .int(Int64(p.index)), "positionMs": .int(Int64(p.positionMs)), "sounding": .bool(p.sounding),
                                      "starting": .bool(p.starting), "durationMs": .int(Int64(p.durationMs)), "note": .string(String(p.note.prefix(maxText)))]
        if let q = p.queue { o["queue"] = .array(q.map(value)); o["source"] = .string(String(p.source.prefix(maxText))) }
        if let did = p.did { o["did"] = .string(did); o["no"] = .bool(p.no); o["plays"] = .int(Int64(p.plays)); o["playedS"] = .int(Int64(p.playedS)); o["heard"] = .bool(p.heard) }
        return JSONValue.object(o).jsonString
    }

    public static func pressBody(id: String, _ d: RemoteDo) -> String {
        var o: [String: JSONValue] = ["id": .string(id)]
        func n(_ k: String, _ v: Int) { o[k] = .int(Int64(v)) }
        switch d {
        case .play: o["press"] = "play"
        case .pause: o["press"] = "pause"
        case .next: o["press"] = "next"
        case .previous: o["press"] = "previous"
        case .retry: o["press"] = "retry"
        case .yield: o["press"] = "yield"
        case .albumStep(let by): o["press"] = "albumStep"; n("by", by)
        case .seek(let ms): o["press"] = "seek"; n("ms", ms)
        case .jump(let v, let at): o["press"] = "jump"; n("v", v); n("at", at)
        case .remove(let v, let at): o["press"] = "remove"; n("v", v); n("at", at)
        case .move(let v, let from, let to): o["press"] = "move"; n("v", v); n("from", from); n("to", to)
        case .clear(let v): o["press"] = "clear"; n("v", v)
        case .start(let q):
            o["press"] = "start"
            o["queue"] = .object(["source": .string(q.source), "items": .array(q.items.map(value)), "index": .int(Int64(q.index)), "positionMs": .int(q.positionMs)])
        case .album(let refs, let source): o["press"] = "album"; o["refs"] = .array(refs.map(value)); o["source"] = .string(source)
        case .add(let refs, let next): o["press"] = "add"; o["refs"] = .array(refs.map(value)); o["next"] = .bool(next)
        }
        return JSONValue.object(o).jsonString
    }

    private static func value(_ r: TrackRef) -> JSONValue {
        .object(["bandId": .int(r.bandId), "type": .string(r.type), "tralbumId": .int(r.tralbumId), "trackId": .int(r.trackId), "title": .string(String(r.title.prefix(maxText))),
                 "artist": .string(String(r.artist.prefix(maxText))), "artId": .int(r.artId), "album": .string(String(r.album.prefix(maxText))), "lead": .bool(r.lead), "albumId": .int(r.albumId),
                 "queued": .bool(r.queued), "origin": .string(String(r.origin.prefix(maxText))), "scene": .int(r.scene), "sceneName": .string(String(r.sceneName.prefix(maxText))), "pick": .int(r.pick),
                 "how": .string(String(r.how.prefix(maxText))), "guest": .bool(r.guest)])
    }

    /// One object's fields: a missing one takes its default, or marks the whole message bad when it has none; a wrong one always does.
    private struct Read {
        let o: [String: JSONValue]
        var bad = false
        init(_ o: [String: JSONValue]) { self.o = o }
        private mutating func field<T>(_ k: String, _ d: T?, _ read: (JSONValue) -> T?) -> T? {
            guard let v = o[k], !v.isNull else { if d == nil { bad = true }; return d }
            if let t = read(v) { return t }
            bad = true; return d
        }
        mutating func int(_ k: String, _ d: Int? = nil, min: Int = 0) -> Int { field(k, d) { $0.int.flatMap { $0 >= min ? $0 : nil } } ?? 0 }
        mutating func str(_ k: String, _ d: String? = nil) -> String { field(k, d) { $0.string } ?? "" }
        mutating func bool(_ k: String, _ d: Bool? = nil) -> Bool { field(k, d) { $0.bool } ?? false }
    }
}

/// The server's remote-control routes (spec 038). The token is a header alone; the device's id and its kind (never its name) go with every call (AC-4, AC-27).
/// `base` is not checked here: `HttpServer.remote` hands over the https address, a test its local one.
public struct HttpRemote: RemoteTransport {
    let base: String, device: String, name: String
    /// Read at each call: a token replaced in Settings is used from the next one.
    let token: @Sendable () async -> String?
    let session: URLSession
    /// Longer than the longest beat (four minutes), so a quiet stream is not cut.
    static let idle: TimeInterval = 330, call: TimeInterval = 10
    /// A press is given up on after five seconds (AC-8), so one still on its way then must not arrive.
    static let pressing: TimeInterval = 4

    public init(base: String, token: @escaping @Sendable () async -> String?, device: String, name: String, session: URLSession? = nil) {
        self.base = base.hasSuffix("/") ? String(base.dropLast()) : base
        self.token = token; self.device = device; self.name = name; self.session = session ?? HttpServer.makeSession()
    }

    private func request(_ method: String, _ path: String, _ body: String?, _ timeout: TimeInterval) async -> URLRequest? {
        guard let url = URL(string: base + path), let token = await token() else { return nil }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: timeout)
        req.httpMethod = method; req.httpShouldHandleCookies = false
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization"); req.setValue(device, forHTTPHeaderField: "X-Device"); req.setValue(name, forHTTPHeaderField: "X-Device-Name")
        if let body { req.setValue("application/json", forHTTPHeaderField: "Content-Type"); req.httpBody = Data(body.utf8) }
        return req
    }

    public func live() -> AsyncStream<RemoteEvent> {
        let (stream, out) = AsyncStream<RemoteEvent>.makeStream()
        let task = Task {
            if let req = await request("GET", "/remote/live", nil, Self.idle), let (bytes, response) = try? await session.bytes(for: req, delegate: NoRedirect()), (response as? HTTPURLResponse)?.statusCode == 200 {
                do { for try await line in bytes.lines { if let e = RemoteWire.event(line) { out.yield(e) } } } catch {}
            }
            out.finish()
        }
        out.onTermination = { _ in task.cancel() }
        return stream
    }

    public func post(_ post: RemotePost) async -> RemoteReply { await send("/remote/state", RemoteWire.postBody(post)) }
    public func press(id: String, _ press: RemoteDo) async -> RemoteReply { await send("/remote/press", RemoteWire.pressBody(id: id, press), Self.pressing) }

    private func send(_ path: String, _ body: String, _ timeout: TimeInterval = call) async -> RemoteReply {
        guard let req = await request("POST", path, body, timeout), let (data, response) = try? await session.data(for: req, delegate: NoRedirect()), let http = response as? HTTPURLResponse else { return .failed }
        let o = JSONValue(parsing: String(decoding: data.prefix(1_000), as: UTF8.self))
        switch http.statusCode {
        case 200: return .ok(now: Int64(o?["now"]?.int ?? 0))
        case 409: return .conflict(player: o?["player"]?.string.map { Wire.words($0, RemoteWire.maxText) })
        default: return .failed
        }
    }
}
