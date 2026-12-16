import Foundation
import BPModel
import BPLogic

/// Spec 006 slice B on the phone: the heard record synced with the Bandpass server, as the extension does it (src/sync/). The record only grows, so the merge is a union.
/// Nothing that authenticates to Bandcamp is sent: these calls are native, with no cookie, to our own server, and a body is built from its named fields alone.
/// Slice D adds the playlists (AC-27) and the plays, which are sent and never fetched (AC-30). Port of K/sync/Sync.kt's `Wire`.
public enum Wire {
    public static let maxMarks = 5_000
    public static let maxLists = 500
    public static let maxTracks = 2_000
    /// 034 AC-7: the longest reason the server takes (server/state.mjs misfitsAdd).
    public static let reasonMax = 300
    /// The server keeps 20,000 entries a fan; a set past that is not this server's answer.
    public static let maxSet = 20_000
    public static let maxRecs = 200
    public static let maxFans = 200
    public static let maxSeeds = 20
    public static let maxBuyers = 200
    public static let maxTaste = 2_000

    private static let day: Int64 = 86_400_000
    private static let text200 = 200
    private static let secondsMax = 86_400
    /// Longer than any title the server sends: the item is of another shape.
    private static let wordMax = 300
    private static let builtMax: Int64 = 4_102_444_800
    /// A count of fans: no archive holds a billion (the security review: an unbounded one was drawn as it came).
    private static let countMax: Int64 = 1_000_000_000
    private static let maxScenes = 5_000
    /// Scenes.PLAY: a radio's rows.
    private static let maxRadio = 200
    private static let reasonWords = 120, nameWords = 100
    /// The device every row of this app's names (server/state.mjs DEVICES).
    private static let device = "phone"

    // `\d` is [0-9] throughout: ICU's \d matches every script's digits, Java's does not.
    private static let key = Pattern("[at][0-9]{1,16}")
    private static let listId = Pattern("[A-Za-z0-9-]{1,64}")
    private static let album = Pattern("a[0-9]{1,16}")
    /// A list's code as the server takes it (server/state.mjs ORIGIN): a title cannot pass.
    private static let origin = Pattern("[a-z]{1,16}(@[0-9]{1,4}(\\.[0-9]{1,3})?)?")
    private static let fanId = Pattern("[0-9]{1,16}")
    private static let username = Pattern("[A-Za-z0-9_-]{1,64}")
    private static let version = Pattern("like@[0-9.]{1,12}")
    private static let space = Pattern.search("[\\t\\n\\x0B\\f\\r\\p{Z}]+")   // every kind of space and line break, the Unicode ones too
    private static let unseen = Pattern.search("\\p{C}")                      // control, direction and zero-width characters: none of them is drawn
    private static let sceneStatus: Set<String> = ["placed", "unplaced", "unknown"]
    private static let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

    // MARK: - Reading what the server said

    /// A JSON number that is a whole number; a string holding digits is not one.
    private static func number(_ e: JSONValue?) -> Int64? { e?.int64 }
    private static func whole(_ e: JSONValue?) -> Int64? { number(e).flatMap { $0 >= 0 ? $0 : nil } }
    private static func bool(_ e: JSONValue?) -> Bool? { e?.bool }
    private static func text(_ e: JSONValue?) -> String? { e?.string.flatMap { $0.utf16.count <= text200 ? $0 : nil } }
    private static func count(_ e: JSONValue?) -> Int64? { whole(e).flatMap { $0 <= countMax ? $0 : nil } }
    private static func object(_ text: String) -> [String: JSONValue]? { JSONValue(parsing: text)?.object }
    /// A string field of a scene's: cleaned and cut, or nil when it is not a string.
    private static func said(_ e: JSONValue?) -> String? { e?.string.map { words($0, text200) } }
    private static func distinct<T, K: Hashable>(_ rows: [T], by k: (T) -> K) -> [T] { var seen = Set<K>(); return rows.filter { seen.insert(k($0)).inserted } }

    /// The first `n` UTF-16 units (the server's own count), never half a pair.
    static func take(_ s: String, _ n: Int) -> String {
        if s.utf16.count <= n { return s }
        var u = Array(s.utf16.prefix(n)); if let l = u.last, UTF16.isLeadSurrogate(l) { u.removeLast() }
        return String(decoding: u, as: UTF16.self)
    }

    /// A word of the server's as the phone keeps and draws it.
    public static func words(_ s: String, _ max: Int) -> String {
        let t = unseen.replace(space.replace(s, " "), "")
        var u = Substring(t); while u.first == " " { u = u.dropFirst() }; while u.last == " " { u = u.dropLast() }
        return take(String(u), max)
    }

    /// A mark as it crosses the wire, `[key, firstHeardMs]`, or nil for anything else (tests/fixtures/heard-pairs.json).
    public static func mark(_ e: JSONValue) -> Heard? {
        guard let pair = e.array, pair.count == 2, let k = pair[0].string, let at = number(pair[1]) else { return nil }
        return key.matches(k) && at > 0 ? Heard(key: k, at: at) : nil
    }

    /// The server's answer, or nil when it is of another shape: nothing of such an answer is used. A time more than a day ahead is another shape.
    public static func heardPage(_ text: String, now: Int64) -> HeardPage? {
        guard let o = object(text), let seq = number(o["seq"]).flatMap({ $0 >= 0 ? $0 : nil }), let more = bool(o["more"]),
              let rows = o["add"]?.array, rows.count <= maxMarks else { return nil }
        var add: [Heard] = []
        for r in rows { guard let m = mark(r), m.at <= now + day else { return nil }; add.append(m) }
        return HeardPage(seq: seq, add: add, more: more)
    }

    // MARK: - What is sent. Built by hand so the fields keep the Kotlin order.

    private static func q(_ s: String) -> String {
        var o = "\""
        for u in s.unicodeScalars {
            switch u {
            case "\"": o += "\\\""
            case "\\": o += "\\\\"
            case "\n": o += "\\n"
            case "\r": o += "\\r"
            case "\t": o += "\\t"
            default: if u.value < 0x20 { o += String(format: "\\u%04x", u.value) } else { o.unicodeScalars.append(u) }
            }
        }
        return o + "\""
    }
    private static func arr(_ items: [String]) -> String { "[" + items.joined(separator: ",") + "]" }
    private static func opt(_ s: String?) -> String { s.map(q) ?? "null" }

    /// The heard request's body: `since` and `add`, item keys and times, and nothing else.
    public static func heardBody(since: Int64, add: [Heard]) -> String { "{\"since\":\(since),\"add\":" + arr(add.map { "[\(q($0.key)),\($0.at)]" }) + "}" }

    // MARK: Slice D. The shapes are server/state.mjs's, pinned on both sides by tests/fixtures/phone-wire.json.

    /// Whether the server would take the row. One it would not is left out of a body: it would be refused every time, and everything sent with it.
    public static func sendable(_ p: Playlist) -> Bool { listId.matches(p.id) && !p.name.isEmpty && p.name.utf16.count <= text200 && p.createdAt >= 0 && p.lastAddedAt >= 0 }
    public static func sendable(_ t: PlaylistTrack) -> Bool {
        listId.matches(t.playlistId) && t.trackId > 0 && t.bandId >= 0 && (t.type == "a" || t.type == "t") && t.tralbumId >= 0 && t.artId >= 0 && t.position >= 0 && t.addedAt >= 0
    }
    public static func sendable(_ l: Listen, now: Int64) -> Bool {
        key.matches(l.key) && l.at > 0 && l.at <= now + 60_000 && (0...secondsMax).contains(l.seconds) && (l.outcome == "ended" || l.outcome == "skipped")
            && (l.origin.map { origin.matches($0) } ?? true) && (l.album.map { album.matches($0) } ?? true) && (l.duration.map { (0...secondsMax).contains($0) } ?? true)
            && (l.how.map { TrackRef.pickWords.contains($0) } ?? true)
    }
    public static func sendable(_ a: QueuedAction, now: Int64) -> Bool { key.matches(a.key) && (a.kind == "wishlist" || a.kind == "cart") && a.at > 0 && a.at <= now + 60_000 }
    public static func sendable(_ m: QueuedMisfit, now: Int64) -> Bool {
        m.scene >= 0 && (1...text200).contains(m.name.utf16.count) && key.matches(m.key) && m.track >= 0 && m.at > 0 && m.at <= now + 60_000
            && (m.reason.map { (1...reasonMax).contains($0.utf16.count) } ?? true)
    }
    /// A reason as it is kept and sent: one line, cut, nil when nothing was said.
    public static func reason(_ typed: String) -> String? { let r = words(typed, reasonMax); return r.isEmpty ? nil : r }

    /// The playlists request's body. A playlist's name and a track's words travel here and nowhere else (AC-31).
    public static func playlistsBody(since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) -> String {
        let ps = lists.map { p in "{\"id\":\(q(p.id)),\"name\":\(q(p.name)),\"createdAt\":\(p.createdAt),\"lastAddedAt\":\(p.lastAddedAt),\"rank\":\(p.rank.map(String.init) ?? "null"),\"deleted\":\(p.deleted)}" }
        let ts = tracks.map { t in
            "{\"playlistId\":\(q(t.playlistId)),\"trackId\":\(t.trackId),\"bandId\":\(t.bandId),\"type\":\(q(t.type)),\"tralbumId\":\(t.tralbumId),\"title\":\(q(take(t.title, text200))),"
                + "\"artist\":\(q(take(t.artist, text200))),\"album\":\(q(take(t.album, text200))),\"artId\":\(t.artId),\"position\":\(t.position),\"addedAt\":\(t.addedAt),\"removed\":\(t.removed)}"
        }
        return "{\"since\":\(since),\"playlists\":" + arr(ps) + ",\"tracks\":" + arr(ts) + "}"
    }

    /// The plays request's body: key, time, seconds, ending, the list the play was started from, the device, the album and the track's length; null where not known.
    public static func listensBody(_ rows: [Listen]) -> String {
        "{\"rows\":" + arr(rows.map { l in "[\(q(l.key)),\(l.at),\(l.seconds),\(q(l.outcome)),\(opt(l.origin)),\(q(device)),\(opt(l.album)),\(l.duration.map(String.init) ?? "null")\(l.how.map { ",\(q($0))" } ?? "")]" }) + "}"
    }

    /// The actions request's body: `[key, kind, time, device]` rows and nothing else.
    public static func actionsBody(_ rows: [QueuedAction]) -> String { "{\"rows\":" + arr(rows.map { "[\(q($0.key)),\(q($0.kind)),\($0.at),\(q(device))]" }) + "}" }

    /// The misfits request's body (034 AC-7): `[radio id, radio name, key, track, time, reason]` rows; null for no reason.
    public static func misfitsBody(_ rows: [QueuedMisfit]) -> String { "{\"rows\":" + arr(rows.map { "[\($0.scene),\(q($0.name)),\(q($0.key)),\($0.track),\($0.at),\(opt($0.reason))]" }) + "}" }

    /// The server's playlists answer, or nil when any of it is of another shape. A row read here has no stamp of this phone's: it was not changed here.
    public static func playlistPage(_ text: String) -> PlaylistPage? {
        guard let o = object(text), let seq = number(o["seq"]).flatMap({ $0 >= 0 ? $0 : nil }), let more = bool(o["more"]),
              let lists = o["playlists"]?.array, lists.count <= maxMarks, let tracks = o["tracks"]?.array, tracks.count <= maxMarks else { return nil }
        var ps: [Playlist] = [], ts: [PlaylistTrack] = []
        for l in lists { guard let p = playlist(l) else { return nil }; ps.append(p) }
        for t in tracks { guard let x = track(t) else { return nil }; ts.append(x) }
        return PlaylistPage(seq: seq, playlists: ps, tracks: ts, more: more)
    }

    private static func playlist(_ e: JSONValue) -> Playlist? {
        guard let o = e.object else { return nil }
        var rank: Int?
        if let r = o["rank"], !r.isNull { guard let n = number(r), let i = Int32(exactly: n) else { return nil }; rank = Int(i) }
        guard let id = text(o["id"]), listId.matches(id), let name = text(o["name"]), !name.isEmpty, let created = whole(o["createdAt"]), let last = whole(o["lastAddedAt"]), let deleted = bool(o["deleted"]) else { return nil }
        return Playlist(id: id, name: name, createdAt: created, updatedAt: 0, lastAddedAt: last, rank: rank, deleted: deleted)
    }

    private static func track(_ e: JSONValue) -> PlaylistTrack? {
        guard let o = e.object, let pid = text(o["playlistId"]), listId.matches(pid), let id = whole(o["trackId"]), id > 0, let band = whole(o["bandId"]),
              let type = text(o["type"]), type == "a" || type == "t", let tralbum = whole(o["tralbumId"]), let title = text(o["title"]), let artist = text(o["artist"]),
              let album = text(o["album"]), let art = whole(o["artId"]), let pos = whole(o["position"]), pos <= Int64(Int32.max), let added = whole(o["addedAt"]), let removed = bool(o["removed"]) else { return nil }
        return PlaylistTrack(playlistId: pid, trackId: id, bandId: band, type: type, tralbumId: tralbum, title: title, artist: artist, album: album, artId: art, position: Int(pos), addedAt: added, removed: removed, changedAt: 0)
    }

    // MARK: Spec 021: Not for me. The body is since, add and remove and nothing else; the shapes are server/state.mjs's.

    /// Whether the server would take the entry; one it would not is left out of a body, which would be refused whole.
    public static func sendable(_ h: Hidden) -> Bool { (h.kind == "item" && key.matches(h.id)) || (h.kind == "fan" && fanId.matches(h.id)) }

    public static func negativesBody(since: Int64, add: [Hidden], remove: [Hidden]) -> String {
        "{\"since\":\(since),\"add\":" + arr(add.map { "[\(q($0.kind)),\(q($0.id))]" }) + ",\"remove\":" + arr(remove.map { "[\(q($0.kind)),\(q($0.id))]" }) + "}"
    }

    /// The server's answer: its version, and the whole set unless nothing changed. Nil when any of it is of another shape.
    public static func negativesPage(_ text: String) -> NegPage? {
        guard let o = object(text), let seq = number(o["seq"]).flatMap({ $0 >= 0 ? $0 : nil }) else { return nil }
        guard let raw = o["set"] else { return NegPage(seq: seq, set: nil) }
        guard let rows = raw.array, rows.count <= maxSet else { return nil }
        var set: [Hidden] = []
        for e in rows {
            guard let pair = e.array, pair.count == 2, let kind = Wire.text(pair[0]), let id = Wire.text(pair[1]) else { return nil }
            let h = Hidden(kind: kind, id: id); guard sendable(h) else { return nil }
            set.append(h)
        }
        return NegPage(seq: seq, set: set)
    }

    // MARK: Spec 021: the server's nightly list. Untrusted like any answer: a shape, whole numbers, words cleaned and cut.

    /// A fan's list (ml/local/recs.py writes it), or nil when it is of another shape, holds more than the server ever sends, or was built for another fan: nothing of such an
    /// answer is used. A field this phone does not know is ignored, and an album's own fields are optional: one without its words is kept, and simply cannot be drawn. An item
    /// is an album, or with a track and no album a track sold on its own (025 AC-18); one with neither is another shape.
    public static func recs(_ text: String, fan: Int64) -> RecsPage? {
        guard let o = object(text), number(o["fan_id"]) == fan, let items = o["items"]?.array, items.count <= maxRecs else { return nil }
        func id(_ e: JSONValue?) -> Int64 { number(e).flatMap { $0 > 0 ? $0 : nil } ?? 0 }
        func word(_ e: JSONValue?, _ max: Int) -> String { e?.string.map { words($0, max) } ?? "" }
        var rows: [RecRow] = []
        for (i, e) in items.enumerated() {
            guard let item = e.object else { return nil }
            // No album, or a positive whole number: an album id of any other kind is another shape, not a track.
            var album: Int64 = 0
            if let a = item["album_id"], !a.isNull { guard let n = number(a), n > 0 else { return nil }; album = n }
            let track = id(item["track_id"])
            if album == 0 && track == 0 { return nil }
            rows.append(RecRow(rank: i + 1, albumId: album, bandId: id(item["band_id"]), title: word(item["title"], text200), artist: word(item["artist"], text200), artId: id(item["art_id"]),
                               trackId: track, reason: word(item["reasons"]?.array?.first, reasonWords), isNew: bool(item["new"]) == true))
        }
        // An item listed twice is drawn once, where it first stands: a list is keyed by item.
        return RecsPage(builtAt: id(o["built_at"]), rows: distinct(rows) { $0.key }, fans: fanPicks(o["fans"]))
    }

    /// An entry of another shape is left out and the rest stand; a field of another shape is no fans, and costs the list nothing (AC-5).
    public static func fanPicks(_ e: JSONValue?) -> [FanPick] {
        guard let list = e?.array else { return [] }
        let picks: [FanPick] = list.compactMap { x in
            guard let o = x.object, let id = number(o["fan_id"]), id > 0, let user = o["username"]?.string, username.matches(user) else { return nil }
            let name = o["name"]?.string.map { words($0, nameWords) } ?? ""
            func n(_ k: String) -> Int { number(o[k]).flatMap { (0...1_000_000).contains($0) ? Int($0) : nil } ?? 0 }
            return FanPick(fanId: id, username: user, name: name.isEmpty ? user : name, before: n("before"), perYear: n("per_year"), imageId: number(o["image_id"]).flatMap { $0 > 0 ? $0 : nil } ?? 0, bought: n("bought"))
        }
        return Array(distinct(picks) { $0.fanId }.prefix(maxFans))
    }

    /// The list's age in the extension's words (src/sync/lists.ts listNote, 006 AC-24): nothing for a fresh list, its date once it is over three days old, and that the server
    /// did not answer when this is a kept copy. Month names are fixed here, as there: the platform's short names vary.
    public static func listNote(builtAt: Int64, kept: Bool, now: Int64, zone: TimeZone = .current) -> String? {
        if builtAt <= 0 { return kept ? "The server did not answer" : nil }
        var cal = Calendar(identifier: .gregorian); cal.timeZone = zone
        let d = Date(timeIntervalSince1970: Double(builtAt) / 1000)
        let said = "Last built \(cal.component(.day, from: d)) \(months[cal.component(.month, from: d) - 1])"
        return kept ? said + ", the server did not answer" : now - builtAt > 3 * day ? said : nil
    }

    // MARK: Spec 020 slice B: Like this, asked of the server. The body is seeds and buyers and nothing else (AC-10).

    /// The request: `seeds` as `[type, id]`, and for a thin seed fan ids off its public buyer list. With no buyers there is no key: the server refuses an empty list.
    public static func likeBody(_ seeds: [LikeSeed.SeedKey], buyers: [Int64] = []) -> String {
        var s = "{\"seeds\":" + arr(seeds.prefix(maxSeeds).map { "[\(q($0.type)),\($0.id)]" })
        if !buyers.isEmpty { s += ",\"buyers\":" + arr(buyers.prefix(maxBuyers).map(String.init)) }
        return s + "}"
    }

    /// The server's answer (server/like.mjs), checked before any of it is used (AC-13), or nil when it is of another shape. An item of another shape is left out and the rest
    /// stands; a list with no sound item at all is no answer.
    public static func likePage(_ text: String) -> LikePage? {
        guard let o = object(text), let built = whole(o["built_at"]), built <= builtMax, let ver = o["version"]?.string, version.matches(ver),
              let raw = o["items"]?.array, raw.count <= 500 else { return nil }
        let items = distinct(raw.compactMap(likeItem)) { $0.key }
        if !raw.isEmpty && items.isEmpty { return nil }
        // 027 AC-10: the server's own words for what it answered. Not there for an artist or a label; of another shape, the answer is no answer.
        var seed: (String, String, String)?
        if let s = o["seed"] {
            guard let named = s.object else { return nil }
            // What it is, an album or a track, when the server says (the web's A1); said in any other way, another shape.
            var type = ""
            if let t = named["type"] { guard let x = Wire.text(t), x == "a" || x == "t" else { return nil }; type = x }
            guard let title = word(named, "title"), !title.isEmpty, let artist = word(named, "artist") else { return nil }
            seed = (title, artist, type)
        }
        guard let known = count(o["known"]), let looked = count(o["looked"]), let thin = bool(o["thin"]) else { return nil }
        return LikePage(builtAt: built * 1000, version: ver, known: known, looked: looked, thin: thin, items: items, seedTitle: seed?.0 ?? "", seedArtist: seed?.1 ?? "", seedType: seed?.2 ?? "")
    }

    /// A word of a Like this answer: "" when absent, cleaned and cut when a string no longer than any the server sends, nil for anything else.
    private static func word(_ o: [String: JSONValue], _ name: String) -> String? {
        guard let e = o[name] else { return "" }
        guard let s = e.string, s.utf16.count <= wordMax else { return nil }
        return words(s, text200)
    }

    private static func likeItem(_ e: JSONValue) -> LikeItem? {
        guard let o = e.object else { return nil }
        // Absent, or a positive whole number: anything else is another shape. 0 stands for absent.
        func id(_ name: String) -> Int64? { guard let v = o[name] else { return 0 }; return number(v).flatMap { $0 > 0 ? $0 : nil } }
        guard let type = text(o["type"]), type == "a" || type == "t", let i = id("id"), i > 0, let title = word(o, "title"), !title.isEmpty, let artist = word(o, "artist"),
              let band = id("band"), let label = id("label"), let art = id("art"), let track = id("track"), let fans = count(o["fans"]), let k = id("k"), k <= countMax else { return nil }
        return LikeItem(type: type, id: i, title: title, artist: artist, band: band, label: label, art: art, track: track, fans: fans, k: k)
    }

    // MARK: Spec 026: Your taste. The body is keys and nothing else; the answer is whole numbers, sorted by and never drawn.

    /// The request: 1 to 2,000 item keys, a repeat dropped, and nothing else (AC-10). Nil for what the server would refuse: it is then not sent.
    public static func tasteBody(_ keys: [String]) -> String? {
        let k = distinct(keys) { $0 }
        guard !k.isEmpty, k.count <= maxTaste, k.allSatisfy({ key.matches($0) }) else { return nil }
        return "{\"keys\":" + arr(k.map(q)) + "}"
    }

    /// The server's answer (server/taste.mjs), or nil when any of it is of another shape: a night past 2100, more pairs than were asked for at most, a key that was not `asked`,
    /// a number that is not whole or not 0 to 1000. Nothing of such an answer is used, and nothing of any answer is ever drawn.
    public static func tastePage(_ text: String, asked: Set<String>) -> TastePage? {
        guard let o = object(text), let built = whole(o["built_at"]), (1...builtMax).contains(built), let rows = o["scores"]?.array, rows.count <= maxTaste else { return nil }
        var scores: [String: Int] = [:]
        for e in rows {
            guard let pair = e.array, pair.count == 2, let k = Wire.text(pair[0]), asked.contains(k), let s = whole(pair[1]), s <= 1000 else { return nil }
            scores[k] = Int(s)
        }
        return TastePage(builtAt: built, scores: scores)
    }

    // MARK: Spec 036: the track an album starts on. Ids only; the body never names a fan.

    private static let pickMethods: Set<String> = ["popular", "taste", "like", "second"]

    /// The request: album keys, the method, the seeds for `like`, the radio for `second`. Nil for what the server would refuse: it is then not sent.
    public static func picksBody(_ keys: [String], _ ask: PickAsk) -> String? {
        let k = distinct(keys) { $0 }
        guard !k.isEmpty, k.count <= maxTaste, k.allSatisfy({ album.matches($0) }), pickMethods.contains(ask.by) else { return nil }
        if ask.by == "like" { guard (1...10).contains(ask.seeds.count), ask.seeds.allSatisfy({ key.matches($0) }) else { return nil } }
        if ask.by == "second" { guard ask.radio >= 0 else { return nil } }
        return "{\"keys\":" + arr(k.map(q)) + ",\"by\":" + q(ask.by) + (ask.by == "like" ? ",\"seeds\":" + arr(ask.seeds.map(q)) : "") + (ask.by == "second" ? ",\"radio\":\(ask.radio)" : "") + "}"
    }

    /// The answer (`{built_at, picks: [["a123", 456], ...]}`), or nil when it is of another shape: no answer at all. A pair for an album that was not `asked` is dropped, as is a repeat's later one.
    public static func picksPage(_ text: String, asked: Set<String>) -> PickPage? {
        guard let o = object(text), let built = whole(o["built_at"]), (1...builtMax).contains(built), let rows = o["picks"]?.array, rows.count <= maxTaste else { return nil }
        var picks: [String: Int64] = [:]
        for e in rows {
            guard let pair = e.array, pair.count == 2, let k = Wire.text(pair[0]), album.matches(k), let t = whole(pair[1]), t > 0 else { return nil }
            if asked.contains(k) && picks[k] == nil { picks[k] = t }
        }
        return PickPage(builtAt: built, picks: picks)
    }

    /// Spec 033: the answer to `POST /scenes/album`: each asked key's scene cut, 0 for one under none of the fan's scenes.
    public static func scenePage(_ text: String, asked: Set<String>) -> TastePage? {
        // The atlas's built_at is in milliseconds (ml/jobs/scenes2.py), the taste's in seconds.
        guard let o = object(text), let built = whole(o["built_at"]), (1...(builtMax * 1000)).contains(built), let rows = o["keys"]?.array, rows.count <= maxTaste else { return nil }
        var cuts: [String: Int] = [:]
        for e in rows {
            guard let x = e.object, let status = Wire.text(x["status"]), sceneStatus.contains(status) else { return nil }
            var cut = 0
            if let c = x["cut"] { guard let n = whole(c), (1...Int64(Int32.max)).contains(n) else { return nil }; cut = Int(n) }
            if let l = x["leaf"], whole(l) == nil { return nil }                      // node ids start at 0
            guard let k = Wire.text(x["key"]), asked.contains(k) else { return nil }
            cuts[k] = cut
        }
        return TastePage(builtAt: built, scores: cuts)
    }

    // MARK: Spec 032: scene radio. The index and the fan's own scenes are reads; the radio is asked by a scene id in the body.

    /// The atlas's search index (server/scenes.mjs names()), or nil for another shape; an entry of another shape is left out.
    public static func sceneNames(_ text: String) -> SceneIndex? {
        guard let o = object(text), let built = whole(o["built_at"]), let raw = o["scenes"]?.array, raw.count <= maxScenes else { return nil }
        let entries: [SceneEntry] = raw.compactMap { e in
            guard let x = e.object, let al = x["aliases"]?.array else { return nil }
            var aliases: [String] = []
            for a in al { guard let s = said(a) else { return nil }; aliases.append(s) }
            guard let id = number(x["id"]), id > 0, let name = said(x["name"]), !name.isEmpty, let sentence = said(x["sentence"]), let tier = whole(x["tier"]), tier <= 1, let size = whole(x["size"]) else { return nil }
            // Spec 034: none from a server before the sort, and none on a scene it has not sorted.
            return SceneEntry(id: id, name: name, sentence: sentence, aliases: aliases, tier: Int(tier), size: size, place: Kinds.place(said(x["kind"]) ?? "", said(x["sub"]) ?? ""), mixed: bool(x["mixed"]) == true)
        }
        return SceneIndex(builtAt: built, scenes: distinct(entries) { $0.id })
    }

    /// The fan's own scenes (GET /scenes, version 2), in the night's order, or nil for another shape.
    public static func sceneMine(_ text: String) -> [MyScene]? {
        guard let o = object(text), number(o["v"]) == 2, let nodes = o["nodes"]?.array, nodes.count <= maxScenes else { return nil }
        let mine: [MyScene] = nodes.compactMap { e in
            guard let x = e.object, let id = whole(x["id"]), let name = said(x["name"]), !name.isEmpty, let c = count(x["count"]), c <= Int64(Int32.max) else { return nil }
            return MyScene(id: id, name: name, count: Int(c))
        }
        return distinct(mine) { $0.id }
    }

    /// A scene's radio (server/scenes.mjs radio()) as list rows in its order, or nil for another shape. A row of another shape is left out.
    public static func sceneRadio(_ text: String) -> SceneRadio? {
        guard let o = object(text), let id = whole(o["id"]), let raw = o["albums"]?.array, raw.count <= maxRadio else { return nil }
        let rows: [RecRow] = raw.compactMap { e in
            guard let x = e.object, let k = Wire.text(x["key"]), key.matches(k), let item = Int64(k.dropFirst()) else { return nil }
            // Absent, or a positive whole number: anything else is another shape. 0 stands for absent.
            func opt(_ name: String) -> Int64? { guard let v = x[name] else { return 0 }; return number(v).flatMap { $0 > 0 ? $0 : nil } }
            guard let track = opt("track"), let band = opt("band"), let title = said(x["title"]), !title.isEmpty, let art = opt("art") else { return nil }
            var artist = ""
            if let a = x["artist"] { guard let s = said(a) else { return nil }; artist = s }
            let isAlbum = k.hasPrefix("a")
            return RecRow(rank: 0, albumId: isAlbum ? item : 0, bandId: band, title: title, artist: artist, artId: art, trackId: track == 0 && !isAlbum ? item : track, reason: "", isNew: false)
        }
        let unique = distinct(rows) { $0.key }
        // A date of another shape is no date: the row stays, it only sorts last under Newest.
        let have = Set(unique.map(\.key))
        var released: [String: Int64] = [:]
        for e in raw { if let k = Wire.text(e["key"]), let d = number(e["released"]), d > 0, have.contains(k) { released[k] = d } }
        return SceneRadio(id: id, name: said(o["name"]) ?? "", rows: unique.enumerated().map { i, r in var x = r; x.rank = i + 1; return x }, released: released)
    }

    /// The plays answer: how many were new to the server.
    public static func stored(_ text: String) -> Int64? { whole(object(text)?["stored"]) }

    public static func fan(_ text: String) -> Int64? { number(object(text)?["fanId"]).flatMap { $0 > 0 ? $0 : nil } }
}

/// A whole-string pattern over UTF-16, as Java's `matches`; or, with `search`, a pattern to replace in.
struct Pattern: @unchecked Sendable {
    private let re: NSRegularExpression
    init(_ p: String) { re = try! NSRegularExpression(pattern: "\\A(?:" + p + ")\\z") }
    private init(search p: String) { re = try! NSRegularExpression(pattern: p) }
    static func search(_ p: String) -> Pattern { Pattern(search: p) }
    func matches(_ s: String) -> Bool { re.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil }
    func replace(_ s: String, _ with: String) -> String { re.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: with) }
}
