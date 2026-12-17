import Foundation

// Value types of K/bandcamp/*. The parsers (Bands.parse, Releases.parse, Feed.parse, ...) belong to BPHost, which extends the
// namespaces declared here (`extension Search { static func parse ... }`).

// MARK: - Lenient JSON (impl-spec rule 4)

/// The one JSON helper. Unknown fields are ignored by simply not being read; a null or wrong-typed OPTIONAL field takes its
/// default (every typed accessor returns nil for a missing, null or wrong-typed member, so `v["x"]?.int ?? 0`); a missing
/// REQUIRED field is Shape: build a value with `decode(body) { v in guard let id = v["id"]?.int64 else { return nil }; ... }`.
/// A number is `.int` when it is a whole JSON number that fits Int64, else `.double`; `int64`/`int` read `.int` only,
/// `double` reads both, as kotlinx does for Long and Double. For Codable types persisted as JSON, `KeyedDecodingContainer.lenient`
/// does the same per key.
public enum JSONValue: Sendable, Equatable, Hashable, Codable {
    case null
    case bool(Bool)
    case int(Int64)
    case double(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null }
        else if let b = try? c.decode(Bool.self) { self = .bool(b) }
        else if let i = try? c.decode(Int64.self) { self = .int(i) }
        else if let d = try? c.decode(Double.self) { self = .double(d) }
        else if let s = try? c.decode(String.self) { self = .string(s) }
        else if let a = try? c.decode([JSONValue].self) { self = .array(a) }
        else { self = .object(try c.decode([String: JSONValue].self)) }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let v): try c.encode(v)
        case .int(let v): try c.encode(v)
        case .double(let v): try c.encode(v)
        case .string(let v): try c.encode(v)
        case .array(let v): try c.encode(v)
        case .object(let v): try c.encode(v)
        }
    }

    /// nil when `body` is not JSON.
    public init?(parsing body: String) {
        guard let v = try? JSONSerialization.jsonObject(with: Data(body.utf8), options: .fragmentsAllowed) else { return nil }
        self.init(v)
    }

    /// From Foundation's parser: the Codable path above throws and catches its way through every value, too slow for a body of megabytes.
    private init(_ any: Any) {
        switch any {
        case let n as NSNumber:
            if CFGetTypeID(n) == CFBooleanGetTypeID() { self = .bool(n.boolValue) }
            else if CFNumberIsFloatType(n) { self = .double(n.doubleValue) }
            else if let i = Int64(exactly: n) { self = .int(i) }
            else { self = .double(n.doubleValue) }
        case let s as String: self = .string(s)
        case let a as [Any]: self = .array(a.map(JSONValue.init(_:)))
        case let o as [String: Any]: self = .object(o.mapValues(JSONValue.init(_:)))
        default: self = .null
        }
    }

    /// Compact JSON with sorted keys.
    public var jsonString: String {
        let e = JSONEncoder(); e.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? e.encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "null"
    }

    public subscript(key: String) -> JSONValue? { if case .object(let o) = self { return o[key] } else { return nil } }
    public var string: String? { if case .string(let v) = self { return v } else { return nil } }
    public var int64: Int64? { if case .int(let v) = self { return v } else { return nil } }
    public var int: Int? { int64.flatMap { Int(exactly: $0) } }
    public var double: Double? { switch self { case .double(let v): return v; case .int(let v): return Double(v); default: return nil } }
    public var bool: Bool? { if case .bool(let v) = self { return v } else { return nil } }
    public var array: [JSONValue]? { if case .array(let v) = self { return v } else { return nil } }
    public var object: [String: JSONValue]? { if case .object(let v) = self { return v } else { return nil } }
    public var isNull: Bool { if case .null = self { return true } else { return false } }
}

extension JSONValue: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral, ExpressibleByNilLiteral {
    public init(stringLiteral value: String) { self = .string(value) }
    public init(integerLiteral value: Int64) { self = .int(value) }
    public init(floatLiteral value: Double) { self = .double(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(arrayLiteral elements: JSONValue...) { self = .array(elements) }
    public init(dictionaryLiteral elements: (String, JSONValue)...) { self = .object(Dictionary(elements, uniquingKeysWith: { _, b in b })) }
    public init(nilLiteral: ()) { self = .null }
}

extension KeyedDecodingContainer {
    /// A key that is missing, null or of the wrong type takes `fallback` (Kotlin's coerceInputValues). For persisted Codable types with defaults.
    public func lenient<T: Decodable>(_ key: Key, _ fallback: T) -> T { (try? decodeIfPresent(T.self, forKey: key)) ?? fallback }
    /// The same for an optional field.
    public func lenientOptional<T: Decodable>(_ key: Key) -> T? { (try? decodeIfPresent(T.self, forKey: key)) ?? nil }
}

/// Parses a body and builds a value from it; anything else (not JSON, or `build` returning nil for a missing required field) is Shape.
public func decode<T: Sendable>(_ body: String, _ build: (JSONValue) -> T?) -> Got<T> {
    guard let v = JSONValue(parsing: body), let t = build(v) else { return .fail(.shape) }
    return .ok(t)
}

// MARK: - Results

/// Why a Bandcamp call failed. Never carries a URL, a body or a header (BP-6).
public enum Failure: Sendable, Equatable, Hashable {
    case network
    case http(status: Int, reason: String? = nil)
    /// The answer no longer has the shape Bandpass knows: "Bandcamp changed something".
    case shape
    case rateLimited
    /// An HTML answer where JSON was expected: Bandcamp's challenge page.
    case challenge
    case loggedOut
    /// This run's own call budget is used up; the next run carries on (impl-spec, the per-run cap).
    case spent
    /// Nothing is called until `until` (a 429, or a cap reached).
    case paused(until: Int64, why: Pause = .limit)
}

/// Who set a pause: Bandcamp's 429, Bandpass's own hourly or daily cap, or Bandcamp not answering (the back-off).
public enum Pause: Sendable, Equatable, Hashable { case limit, own, unanswered }

public enum Got<T: Sendable>: Sendable {
    case ok(T)
    case fail(Failure)
}
extension Got: Equatable where T: Equatable {}

extension Got where T == Reply {
    /// A 2xx JSON answer's body, or why not.
    public func body() -> Got<String> {
        switch self {
        case .fail(let f): return .fail(f)
        case .ok(let r): return (200...299).contains(r.status) ? .ok(r.body) : .fail(.http(status: r.status))
        }
    }
}

extension Got {
    public func then<B: Sendable>(_ f: (T) -> Got<B>) -> Got<B> {
        switch self { case .fail(let x): return .fail(x); case .ok(let v): return f(v) }
    }
}

// MARK: - Request, Reply, Call

/// One same-origin call, run by the page's own fetch with the person's session. The path is ours; the rest is data.
public struct Request: Sendable, Equatable, Hashable, Codable {
    public var path: String
    public var method: String
    public var form: [String: String]?
    /// Expected to be `.object`.
    public var json: JSONValue?
    public var headers: [String: String]?
    /// Adds the page's crumb for this path (`collect_item_cb`) to the form, read at call time and never returned.
    public var crumbFor: String?
    /// The stream redirect: read natively, never by the page (impl-spec Open call 1); with no cookie, unless `asOwner`.
    public var resolve: Bool
    /// With `resolve`: the owner's stream redirect, asked with the web view's cookies for bandcamp.com. The flag only: the cookie is read at call time and goes nowhere else.
    public var asOwner: Bool
    /// Another of Bandcamp's hosts, as an origin (`https://popplers5.bandcamp.com`): a file's status, fetched with the login. Refused unless `Bridge.validTarget` allows it, natively and in the script.
    public var host: String?
    /// What a good answer looks like. Native only: it never crosses to the page. `.html` is an HTML answer that holds the page's data (`Pacer.pageMarker`); without it, it is the challenge.
    public var expects: Expects
    public init(_ path: String, method: String = "GET", form: [String: String]? = nil, json: JSONValue? = nil, headers: [String: String]? = nil, crumbFor: String? = nil, resolve: Bool = false, asOwner: Bool = false, host: String? = nil, expects: Expects = .json) {
        self.path = path; self.method = method; self.form = form; self.json = json; self.headers = headers; self.crumbFor = crumbFor; self.resolve = resolve; self.asOwner = asOwner; self.host = host; self.expects = expects
    }
    enum CodingKeys: String, CodingKey { case path, method, form, json, headers, crumbFor, resolve, asOwner, host }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(try c.decode(String.self, forKey: .path), method: c.lenient(.method, "GET"), form: c.lenientOptional(.form), json: c.lenientOptional(.json),
                  headers: c.lenientOptional(.headers), crumbFor: c.lenientOptional(.crumbFor), resolve: c.lenient(.resolve, false), asOwner: c.lenient(.asOwner, false), host: c.lenientOptional(.host))
    }
}

public enum Expects: Sendable, Equatable, Hashable { case json, html }

/// What the page hands back: status, content type, Retry-After and the body as text. Status 0 is a network failure.
public struct Reply: Sendable, Equatable, Hashable, Codable {
    public var id: Int64
    public var status: Int
    public var type: String
    public var retryAfter: String?
    public var body: String
    public init(id: Int64, status: Int, type: String = "", retryAfter: String? = nil, body: String = "") {
        self.id = id; self.status = status; self.type = type; self.retryAfter = retryAfter; self.body = body
    }
    enum CodingKeys: String, CodingKey { case id, status, type, retryAfter, body }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(id: try c.decode(Int64.self, forKey: .id), status: try c.decode(Int.self, forKey: .status), type: c.lenient(.type, ""),
                  retryAfter: c.lenientOptional(.retryAfter), body: c.lenient(.body, ""))
    }
}

/// A paced call: the adapters see only this, never the engine (impl-spec, Shape).
public typealias Call = @Sendable (Request) async -> Got<Reply>

/// The one place a Bandcamp request is made from (impl-spec, the engine). Anything that calls Bandcamp takes this.
public protocol Caller: Sendable {
    func call(_ request: Request) async -> Reply
}

// MARK: - Pacing

public enum Pace: Sendable, Equatable, Hashable {
    case background, press
    public var intervalMs: Int64 { switch self { case .background: return 2_000; case .press: return 1_000 } }
}

public struct PacingState: Sendable, Equatable, Hashable {
    public var hourKey: Int64
    public var hourCount: Int
    public var dayKey: Int64
    public var dayCount: Int
    public var pausedUntil: Int64
    /// The pause is Bandcamp's 429, not the back-off.
    public var limited: Bool
    public init(hourKey: Int64 = 0, hourCount: Int = 0, dayKey: Int64 = 0, dayCount: Int = 0, pausedUntil: Int64 = 0, limited: Bool = false) {
        self.hourKey = hourKey; self.hourCount = hourCount; self.dayKey = dayKey; self.dayCount = dayCount; self.pausedUntil = pausedUntil; self.limited = limited
    }
}

public protocol PacingStore: Sendable {
    func load() async -> PacingState
    func save(_ state: PacingState) async
}

// MARK: - Keys and dates

public func itemKey(_ type: String, _ id: Int64) -> String { "\(type)\(id)" }

/// The KEY check, `[at]\d+` as a whole match.
public func isItemKey(_ s: String) -> Bool {
    guard let first = s.utf8.first, first == UInt8(ascii: "a") || first == UInt8(ascii: "t"), s.utf8.count > 1 else { return false }
    return s.utf8.dropFirst().allSatisfy { $0 >= 48 && $0 <= 57 }
}

/// Bandcamp's "07 Sep 2026 18:07:39 GMT" as unix seconds; 0 when it does not parse.
public func bandcampSeconds(_ s: String?) -> Int64 {
    guard let s else { return 0 }
    let t = s.split(separator: " ", omittingEmptySubsequences: true)
    guard t.count == 5, let day = Int64(t[0]), (1...31).contains(day), let year = Int64(t[2]) else { return 0 }
    let months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    guard let mi = months.firstIndex(of: t[1].lowercased()) else { return 0 }
    let hms = t[3].split(separator: ":", omittingEmptySubsequences: false).map { Int64($0) }
    guard hms.count == 3, let h = hms[0], let m = hms[1], let sec = hms[2], (0...23).contains(h), (0...59).contains(m), (0...59).contains(sec) else { return 0 }
    // days from civil (proleptic Gregorian)
    let mo = Int64(mi + 1)
    let y = mo <= 2 ? year - 1 : year
    let era = (y >= 0 ? y : y - 399) / 400
    let yoe = y - era * 400
    let doy = (153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5 + day - 1
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    let days = era * 146_097 + doe - 719_468
    let zone = String(t[4])
    let offset: Int64
    if zone == "GMT" || zone == "UTC" || zone == "Z" { offset = 0 }
    else if let tz = TimeZone(abbreviation: zone) { offset = Int64(tz.secondsFromGMT()) }
    else { return 0 }
    return days * 86_400 + h * 3_600 + m * 60 + sec - offset
}

// MARK: - Releases

public struct ReleaseTrack: Sendable, Equatable, Hashable, Codable {
    public var id: Int64
    public var title: String
    public var duration: Double
    public var num: Int
    public var streamable: Bool
    public init(id: Int64, title: String, duration: Double, num: Int, streamable: Bool) {
        self.id = id; self.title = title; self.duration = duration; self.num = num; self.streamable = streamable
    }
}

/// A release projected as `src/host/release.ts` does: no stream URL, no prose (BP-3, BP-6). Safe to store.
public struct Release: Sendable, Equatable, Hashable, Codable {
    public var key: String, type: String
    public var id: Int64, albumId: Int64, bandId: Int64
    public var title: String, artist: String, label: String
    public var artId: Int64, bandImageId: Int64
    public var releaseDate: Int64
    public var tracks: [ReleaseTrack]
    public var featuredTrackId: Int64
    public var price: Double?
    public var currency: String?
    public var purchasable: Bool, preorder: Bool
    public init(key: String, type: String, id: Int64, albumId: Int64, bandId: Int64, title: String, artist: String, label: String, artId: Int64, bandImageId: Int64,
                releaseDate: Int64, tracks: [ReleaseTrack], featuredTrackId: Int64, price: Double?, currency: String?, purchasable: Bool, preorder: Bool) {
        self.key = key; self.type = type; self.id = id; self.albumId = albumId; self.bandId = bandId; self.title = title; self.artist = artist; self.label = label
        self.artId = artId; self.bandImageId = bandImageId; self.releaseDate = releaseDate; self.tracks = tracks; self.featuredTrackId = featuredTrackId
        self.price = price; self.currency = currency; self.purchasable = purchasable; self.preorder = preorder
    }
}

/// A release's public pages, read for one share and never stored: the projection above holds no URL of any kind (AC-2).
public struct Pages: Sendable, Equatable {
    public var release: String
    public var tracks: [Int64: String]
    public init(release: String, tracks: [Int64: String]) { self.release = release; self.tracks = tracks }
}

// MARK: - Bands

/// A page's address as it is compared: the host and the path, lowercased, no trailing slash; "" for a root.
public struct Address: Sendable, Equatable, Hashable {
    public var host: String, path: String
    public init(host: String, path: String) { self.host = host; self.path = path }
}

/// A release in a band's or label's discography; on a label each keeps its artist's own band id.
public struct BandRelease: Sendable, Equatable, Hashable, Codable {
    public var key: String, type: String
    public var id: Int64
    public var title: String, artist: String
    public var artId: Int64, bandId: Int64, releasedAt: Int64
    public init(key: String, type: String, id: Int64, title: String, artist: String, artId: Int64, bandId: Int64, releasedAt: Int64) {
        self.key = key; self.type = type; self.id = id; self.title = title; self.artist = artist; self.artId = artId; self.bandId = bandId; self.releasedAt = releasedAt
    }
}

public struct RosterBand: Sendable, Equatable, Hashable, Codable {
    public var bandId: Int64
    public var name: String
    public init(bandId: Int64, name: String) { self.bandId = bandId; self.name = name }
}

/// Namespace of `band_details` (parse and fetch are BPHost's, in an extension).
public enum Bands {
    public enum Kind: String, Sendable, Equatable, Hashable, Codable { case artist = "Artist", label = "Label", unknown = "Unknown" }
}

/// A band or label as its page draws it: name, location and photo are public catalogue data.
public struct Band: Sendable, Equatable, Hashable, Codable {
    public var id: Int64
    public var name: String, location: String
    public var imageId: Int64
    public var kind: Bands.Kind
    public var roster: [RosterBand]
    public var releases: [BandRelease]
    public init(id: Int64, name: String, location: String, imageId: Int64, kind: Bands.Kind, roster: [RosterBand], releases: [BandRelease]) {
        self.id = id; self.name = name; self.location = location; self.imageId = imageId; self.kind = kind; self.roster = roster; self.releases = releases
    }
}

// MARK: - Collection, buyers, following, feed, summary

/// One owned or wished item as the lists draw and sort it (src/host/fan.ts, 013's projection). Catalogue data only.
public struct CollectionItem: Sendable, Equatable, Hashable {
    public var key: String, type: String
    public var id: Int64, bandId: Int64, albumId: Int64, artId: Int64, featuredTrackId: Int64
    public var title: String, artist: String
    public var supporters: Int
    public var purchasable: Bool, preorder: Bool
    public var trackCount: Int?
    public var price: Double?
    public var currency: String?
    public var added: Int64, labelId: Int64
    /// What the row is, as a person would say it: Album, Track, Subscription, Package.
    public var kind: String
    /// Private or hidden on the fan's page; shown, flagged (the person, 2026-12-05).
    public var hidden: Bool
    public init(key: String, type: String, id: Int64, bandId: Int64, albumId: Int64, artId: Int64, featuredTrackId: Int64, title: String, artist: String, supporters: Int,
                purchasable: Bool, preorder: Bool, trackCount: Int?, price: Double?, currency: String?, added: Int64, labelId: Int64, kind: String = "", hidden: Bool = false) {
        self.key = key; self.type = type; self.id = id; self.bandId = bandId; self.albumId = albumId; self.artId = artId; self.featuredTrackId = featuredTrackId
        self.title = title; self.artist = artist; self.supporters = supporters; self.purchasable = purchasable; self.preorder = preorder; self.trackCount = trackCount
        self.price = price; self.currency = currency; self.added = added; self.labelId = labelId; self.kind = kind; self.hidden = hidden
    }
}

public struct CollectionPage: Sendable, Equatable, Hashable {
    public var items: [CollectionItem]
    public var more: Bool
    public var next: String?
    public var dropped: Int
    public init(items: [CollectionItem], more: Bool, next: String?, dropped: Int) { self.items = items; self.more = more; self.next = next; self.dropped = dropped }
}

/// One owned purchase to ask the streams of: its key, the second it was bought in, and how many owned rows share that second (`same`); `cached`: the release is already in the phone's cache.
public struct OwnedPurchase: Sendable, Equatable, Hashable {
    public var fanId: Int64, key: String, at: Int64, same: Int, cached: Bool
    public init(fanId: Int64, key: String, at: Int64, same: Int, cached: Bool) { self.fanId = fanId; self.key = key; self.at = at; self.same = same; self.cached = cached }
}

/// The owner's streams of one purchase: every track, and its signed mp3-v0 URL for this play only (never stored, never logged).
public struct OwnStreams: Sendable, Equatable {
    public var tracks: [ReleaseTrack], streams: [Int64: String]
    public init(tracks: [ReleaseTrack], streams: [Int64: String]) { self.tracks = tracks; self.streams = streams }
}

/// Namespace of `collection_items` / `wishlist_items` (parse and fetch are BPHost's).
public enum Collections {
    public enum Kind: Sendable, Equatable, Hashable {
        case owned, wishlist
        public var path: String { self == .owned ? "/api/fancollection/1/collection_items" : "/api/fancollection/1/wishlist_items" }
    }
}

/// A buyer shown on a story: fan id and photo id; names stay in the adapter.
public struct Thumb: Sendable, Equatable, Hashable {
    public var fanId: Int64, imageId: Int64
    /// The fan's own name, where the answer says it: drawn, never kept.
    public var name: String
    public init(fanId: Int64, imageId: Int64, name: String = "") { self.fanId = fanId; self.imageId = imageId; self.name = name }
}

public struct CollectorsPage: Sendable, Equatable, Hashable {
    public var fans: [Thumb]
    public var more: Bool
    public var token: String?
    public init(fans: [Thumb], more: Bool, token: String?) { self.fans = fans; self.more = more; self.token = token }
}

public struct Buyers: Sendable, Equatable, Hashable {
    public var fanIds: [Int64]
    public var complete: Bool
    public init(fanIds: [Int64], complete: Bool) { self.fanIds = fanIds; self.complete = complete }
}

/// One feed story, as `src/host/stories.ts` normalises it, less what the phone never draws.
public struct Story: Sendable, Equatable, Hashable {
    public var key: String, kind: String
    public var date: Int64, fanId: Int64
    public var itemType: String
    public var itemId: Int64
    public var title: String
    public var bandId: Int64
    public var artist: String
    public var albumId: Int64, featuredTrackId: Int64, artId: Int64
    public var price: Double
    public var currency: String
    public var purchasable: Bool, preorder: Bool
    public var supporters: Int, streamableTracks: Int
    public init(key: String, kind: String, date: Int64, fanId: Int64, itemType: String, itemId: Int64, title: String, bandId: Int64, artist: String, albumId: Int64,
                featuredTrackId: Int64, artId: Int64, price: Double, currency: String, purchasable: Bool, preorder: Bool, supporters: Int, streamableTracks: Int) {
        self.key = key; self.kind = kind; self.date = date; self.fanId = fanId; self.itemType = itemType; self.itemId = itemId; self.title = title; self.bandId = bandId
        self.artist = artist; self.albumId = albumId; self.featuredTrackId = featuredTrackId; self.artId = artId; self.price = price; self.currency = currency
        self.purchasable = purchasable; self.preorder = preorder; self.supporters = supporters; self.streamableTracks = streamableTracks
    }
}

/// A story's own fan, named for Who bought (018 B3): name and photo id, nothing else from `fan_info`.
public struct FanInfo: Sendable, Equatable, Hashable {
    public var name: String
    public var imageId: Int64
    public init(name: String, imageId: Int64) { self.name = name; self.imageId = imageId }
}

public struct FeedPage: Sendable, Equatable {
    public var stories: [Story]
    public var oldest: Int64, newest: Int64
    public var end: Bool
    public var thumbs: [String: [Thumb]]
    public var fans: [Int64: FanInfo]
    public init(stories: [Story], oldest: Int64, newest: Int64, end: Bool, thumbs: [String: [Thumb]], fans: [Int64: FanInfo] = [:]) {
        self.stories = stories; self.oldest = oldest; self.newest = newest; self.end = end; self.thumbs = thumbs; self.fans = fans
    }
}

/// A band or label the person follows: name and photo to draw, the follow date to order by. Nothing else survives.
public struct FollowedBand: Sendable, Equatable, Hashable {
    public var bandId: Int64
    public var name: String
    public var imageId: Int64, followedAt: Int64
    public init(bandId: Int64, name: String, imageId: Int64, followedAt: Int64) { self.bandId = bandId; self.name = name; self.imageId = imageId; self.followedAt = followedAt }
}

public struct FollowingPage: Sendable, Equatable, Hashable {
    public var bands: [FollowedBand]
    public var more: Bool
    public var next: String?
    public init(bands: [FollowedBand], more: Bool, next: String?) { self.bands = bands; self.more = more; self.next = next }
}

/// The person: who they are, what they own and wish for, and which fans they follow (Summary.fetch's result; parse and fetch are BPHost's).
public struct Me: Sendable, Equatable {
    public var fanId: Int64
    public var owned: Set<String>, wished: Set<String>
    public var following: Set<Int64>
    /// 021: the band of each owned or wished key, where the summary names one.
    public var bands: [String: Int64]
    public init(fanId: Int64, owned: Set<String>, wished: Set<String>, following: Set<Int64>, bands: [String: Int64] = [:]) {
        self.fanId = fanId; self.owned = owned; self.wished = wished; self.following = following; self.bands = bands
    }
}

// MARK: - Search

/// Namespace of the search adapter (parse, fetch, link, shared, match, lookup are BPHost's, in an extension).
public enum Search {
    public enum Kind: String, Sendable, Equatable, Hashable, Codable, CaseIterable { case artist = "Artist", label = "Label", album = "Album", track = "Track" }
    /// The chips. Labels has no filter of Bandcamp's own: bands, kept when `is_label`.
    public enum Filter: Sendable, Equatable, Hashable, CaseIterable {
        case all, artists, albums, tracks, labels
        public var wire: String { switch self { case .all: return ""; case .artists: return "b"; case .albums: return "a"; case .tracks: return "t"; case .labels: return "b" } }
    }
}

/// One search hit. For a band or label `bandId` is its own id; for an album or track, the band it belongs to. `address`: the result's own page (spec 020).
public struct SearchHit: Sendable, Equatable, Hashable {
    public var kind: Search.Kind
    public var id: Int64
    public var name: String
    public var bandId: Int64
    public var bandName: String
    public var albumId: Int64, artId: Int64, imageId: Int64
    public var address: Address?
    public init(kind: Search.Kind, id: Int64, name: String, bandId: Int64, bandName: String, albumId: Int64, artId: Int64, imageId: Int64, address: Address? = nil) {
        self.kind = kind; self.id = id; self.name = name; self.bandId = bandId; self.bandName = bandName; self.albumId = albumId; self.artId = artId; self.imageId = imageId; self.address = address
    }
}

/// A Bandcamp link as the app reads it (spec 020 AC-23): `kind` `a`, `t` or `b` (an artist or a label), where it points, and the `text` to search by.
public struct SeedLink: Sendable, Equatable, Hashable {
    public var kind: String, host: String, path: String, text: String
    public init(kind: String, host: String, path: String, text: String) { self.kind = kind; self.host = host; self.path = path; self.text = text }
}
