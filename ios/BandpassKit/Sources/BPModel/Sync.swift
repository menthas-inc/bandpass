import Foundation

// Value types and ports of K/sync/*. `Wire` (body builders and parsers, the sendable checks, constants), HttpServer, HeardSync and KeystoreBox are BPSync's.

public struct HeardPage: Sendable, Equatable, Hashable {
    public var seq: Int64
    public var add: [Heard]
    public var more: Bool
    public init(seq: Int64, add: [Heard], more: Bool) { self.seq = seq; self.add = add; self.more = more }
}

public struct PlaylistPage: Sendable, Equatable, Hashable {
    public var seq: Int64
    public var playlists: [Playlist]
    public var tracks: [PlaylistTrack]
    public var more: Bool
    public init(seq: Int64, playlists: [Playlist], tracks: [PlaylistTrack], more: Bool) { self.seq = seq; self.playlists = playlists; self.tracks = tracks; self.more = more }
}

/// A fan to follow (spec 030 AC-3): who, and why in two numbers: how many of the person's albums they bought first, and how many a year they buy.
public struct FanPick: Sendable, Equatable, Hashable {
    public var fanId: Int64
    public var username: String, name: String
    public var before: Int, perYear: Int
    public var imageId: Int64
    public var bought: Int
    public init(fanId: Int64, username: String, name: String, before: Int, perYear: Int, imageId: Int64 = 0, bought: Int = 0) {
        self.fanId = fanId; self.username = username; self.name = name; self.before = before; self.perYear = perYear; self.imageId = imageId; self.bought = bought
    }
}

/// The nightly list as read: when it was built (0 when it does not say), its albums in order, and the fans to follow beside it (spec 030).
public struct RecsPage: Sendable, Equatable, Hashable {
    public var builtAt: Int64
    public var rows: [RecRow]
    public var fans: [FanPick]
    public init(builtAt: Int64, rows: [RecRow], fans: [FanPick] = []) { self.builtAt = builtAt; self.rows = rows; self.fans = fans }
}

/// Spec 032: a read asked with the kept copy's tag. `raw`: the answer as it came, for a copy on the phone (spec 034).
public enum Tagged<T: Sendable>: Sendable {
    case fresh(tag: String, value: T, raw: String = "")
    case same
    case none
}
extension Tagged: Equatable where T: Equatable {}

/// What the server said about the list: a new one with its tag, the one the phone holds, or none for this fan.
public enum RecsAnswer: Sendable, Equatable {
    case fresh(tag: String, page: RecsPage)
    case same
    case none
}

/// Spec 020: one release of a Like this answer, with what a row draws and what the phone's cut reads; 0 and "" stand for what
/// the answer did not hold. `fans`: its buyers in the archive. `k`: how many of the fans looked at bought it, 0 on a set walk.
public struct LikeItem: Sendable, Equatable, Hashable {
    public var type: String
    public var id: Int64
    public var title: String, artist: String
    public var band: Int64, label: Int64, art: Int64, track: Int64, fans: Int64, k: Int64
    public init(type: String, id: Int64, title: String, artist: String, band: Int64, label: Int64, art: Int64, track: Int64, fans: Int64, k: Int64) {
        self.type = type; self.id = id; self.title = title; self.artist = artist; self.band = band; self.label = label; self.art = art; self.track = track; self.fans = fans; self.k = k
    }
    public var key: String { "\(type)\(id)" }
}

/// `builtAt`: the night's, in milliseconds. `known`: the seed's buyers the archive holds; `looked`: the fans walked, 0 on a set walk. `thin`: the phone may improve it (AC-9).
/// `seedTitle`, `seedArtist`: the server's own words for what it answered (027 AC-10, AC-12), "" when it gave none: an artist or a label, or a server from before them.
/// `seedType`: what that is, `a` an album or `t` a track, or "" when it did not say.
public struct LikePage: Sendable, Equatable, Hashable {
    public var builtAt: Int64
    public var version: String
    public var known: Int64, looked: Int64
    public var thin: Bool
    public var items: [LikeItem]
    public var seedTitle: String, seedArtist: String, seedType: String
    public init(builtAt: Int64, version: String, known: Int64, looked: Int64, thin: Bool, items: [LikeItem], seedTitle: String = "", seedArtist: String = "", seedType: String = "") {
        self.builtAt = builtAt; self.version = version; self.known = known; self.looked = looked; self.thin = thin; self.items = items
        self.seedTitle = seedTitle; self.seedArtist = seedArtist; self.seedType = seedType
    }
}

/// What the server said to a Like this ask: its list, or which of the reasons there is none (AC-14, AC-26).
public enum Liked: Sendable, Equatable {
    case ok(LikePage)
    /// The token: refused, or not there.
    case refused
    case tooMany
    /// No finished night.
    case noData
    /// Another ask of this fan's is still being answered.
    case busy
    /// Unreachable, an error, five seconds gone, or an answer of another shape.
    case away
}

/// Spec 026: the fan's scores for keys that were asked and that the server has one for, whole numbers 0 to 1000. `builtAt`: the night they are from, in seconds.
public struct TastePage: Sendable, Equatable, Hashable {
    public var builtAt: Int64
    public var scores: [String: Int]
    public init(builtAt: Int64, scores: [String: Int]) { self.builtAt = builtAt; self.scores = scores }
}

/// What the server said to a taste ask: scores, or which of the reasons there are none (026, the States).
public enum Tasted: Sendable, Equatable {
    case ok(TastePage)
    /// The token: refused, not there, or another account's; or a build with no server.
    case refused
    /// Nothing built for this fan yet.
    case none
    case tooMany
    /// Unreachable, busy, five seconds gone, or an answer of another shape.
    case away
}

/// Spec 036: an album's key to the track its list starts it on. `builtAt`: the file's, in seconds.
public struct PickPage: Sendable, Equatable, Hashable {
    public var builtAt: Int64
    public var picks: [String: Int64]
    public init(builtAt: Int64, picks: [String: Int64]) { self.builtAt = builtAt; self.picks = picks }
}

/// What the server said to a picks ask.
public enum Picked: Sendable, Equatable {
    case ok(PickPage)
    case refused
    case none
    case tooMany
    case away
}

/// One entry of the Not for me set as it crosses the wire: kind (item or fan) and id (spec 021).
public struct Hidden: Sendable, Equatable, Hashable {
    public var kind: String, id: String
    public init(kind: String, id: String) { self.kind = kind; self.id = id }
}

/// `set`: the whole Not for me set, or nil when the server's version is the one the phone holds.
public struct NegPage: Sendable, Equatable {
    public var seq: Int64
    public var set: [Hidden]?
    public init(seq: Int64, set: [Hidden]?) { self.seq = seq; self.set = set }
}

public enum Answer<T: Sendable>: Sendable {
    case ok(T)
    case refused
    case unreachable
}
extension Answer: Equatable where T: Equatable {}

public enum Outcome: Sendable, Equatable, Hashable { case none, quiet, otherAccount, ok, refused, unreachable }

/// What the phone remembers about the sync; present exactly while a token is. Times are this phone's clock.
public struct SyncState: Sendable, Equatable, Hashable, Codable {
    public var fanId: Int64
    public var heardSeq: Int64, pushedAt: Int64, syncedAt: Int64
    public var error: String?
    /// Slice D: the playlists' cursor and last push, and the newest play sent. Apart from the heard record's, so one failing costs the other nothing.
    public var listSeq: Int64, listPushedAt: Int64, listenAt: Int64
    /// The whole play log went up once after plays gained device, album and length, so the server fills them on the plays it holds.
    public var listensResent: Bool
    /// Spec 021: the version of the Not for me set this phone holds, and whether the set here was made as another fan (it is then neither sent nor merged).
    public var negSeq: Int64
    public var negOther: Bool
    /// Spec 021: the kept list's tag and build time, when the server was last asked for it, and how that went (nil, `none` or `unreachable`).
    public var recsTag: String
    public var recsBuiltAt: Int64, recsTriedAt: Int64
    public var recsStanding: String?
    public init(fanId: Int64, heardSeq: Int64 = 0, pushedAt: Int64 = 0, syncedAt: Int64 = 0, error: String? = nil, listSeq: Int64 = 0, listPushedAt: Int64 = 0, listenAt: Int64 = 0,
                listensResent: Bool = false, negSeq: Int64 = 0, negOther: Bool = false, recsTag: String = "", recsBuiltAt: Int64 = 0, recsTriedAt: Int64 = 0, recsStanding: String? = nil) {
        self.fanId = fanId; self.heardSeq = heardSeq; self.pushedAt = pushedAt; self.syncedAt = syncedAt; self.error = error; self.listSeq = listSeq
        self.listPushedAt = listPushedAt; self.listenAt = listenAt; self.listensResent = listensResent; self.negSeq = negSeq; self.negOther = negOther
        self.recsTag = recsTag; self.recsBuiltAt = recsBuiltAt; self.recsTriedAt = recsTriedAt; self.recsStanding = recsStanding
    }
    enum CodingKeys: String, CodingKey { case fanId, heardSeq, pushedAt, syncedAt, error, listSeq, listPushedAt, listenAt, listensResent, negSeq, negOther, recsTag, recsBuiltAt, recsTriedAt, recsStanding }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(fanId: try c.decode(Int64.self, forKey: .fanId), heardSeq: c.lenient(.heardSeq, 0), pushedAt: c.lenient(.pushedAt, 0), syncedAt: c.lenient(.syncedAt, 0),
                  error: c.lenientOptional(.error), listSeq: c.lenient(.listSeq, 0), listPushedAt: c.lenient(.listPushedAt, 0), listenAt: c.lenient(.listenAt, 0),
                  listensResent: c.lenient(.listensResent, false), negSeq: c.lenient(.negSeq, 0), negOther: c.lenient(.negOther, false), recsTag: c.lenient(.recsTag, ""),
                  recsBuiltAt: c.lenient(.recsBuiltAt, 0), recsTriedAt: c.lenient(.recsTriedAt, 0), recsStanding: c.lenientOptional(.recsStanding))
    }
    public static let refused = "refused"
    public static let other = "other-account"
    public static let unreachable = "unreachable"
    public static let none = "none"
}

// MARK: - Ports

/// How the sync's token rests on the phone (spec 006 AC-9): sealed, so the preferences file never holds it as text.
public protocol TokenBox: Sendable {
    /// nil when it cannot be sealed; the token is then not kept at all.
    func seal(_ token: String) -> String?
    func open(_ sealed: String) -> String?
}

/// Where the token and the standing are kept (data/Settings, the token sealed by `TokenBox`).
public protocol SyncStore: Sendable {
    func token() async -> String?
    func state() async -> SyncState?
    /// False when the token could not be kept; nothing is then stored.
    func connect(token: String, state: SyncState) async -> Bool
    func save(_ state: SyncState) async
    func clear() async
}

/// The heard table, as the sync needs it.
public protocol HeardPort: Sendable {
    func since(afterMs: Int64) async -> [Heard]
    /// Keys already there keep their first time.
    func add(_ rows: [Heard]) async
}

/// The playlists, as the sync needs them (data/Playlists).
public protocol PlaylistPort: Sendable {
    func changedSince(afterMs: Int64) async -> (lists: [Playlist], tracks: [PlaylistTrack])
    func merge(lists: [Playlist], tracks: [PlaylistTrack], startedAt: Int64) async
}

/// The Not for me set, as the sync needs it (data/Negatives).
public protocol NegativePort: Sendable {
    /// What waits to go up: hidden here and not yet sent, then restored or cleared here and not yet sent.
    func waiting() async -> (hidden: [Hidden], restored: [Hidden])
    func pending() async -> Int
    /// The server's whole set, after a request.
    func merge(_ set: [Hidden]) async
    /// Whether the set here is this fan's (AC-15); an empty or unclaimed one becomes theirs.
    func belongsTo(_ fan: Int64) async -> Bool
}

/// Where the server's nightly list is kept (the rec table). An empty list forgets it.
public protocol RecPort: Sendable {
    func replace(_ rows: [RecRow]) async
    /// Spec 030: the fans to follow that came with the list; an empty list forgets them. Default: nothing.
    func fans(_ list: [FanPick]) async
}
extension RecPort { public func fans(_ list: [FanPick]) async {} }

/// The plays this phone logged after a time, oldest first.
public protocol ListenPort: Sendable {
    func since(afterMs: Int64) async -> [Listen]
}

/// What was made here and not yet taken by the server: wishlist adds (the action_queue table), a radio's misfits (misfit_queue).
public protocol Outbox<Item>: Sendable {
    associatedtype Item: Sendable
    func waiting() async -> [Item]
    func sent(_ rows: [Item]) async
}

/// The Bandpass server. Every call that a server may not have answers the default shown in its extension.
public protocol Server: Sendable {
    func me(token: String) async -> Answer<Int64>
    func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage>
    func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage>
    func listens(token: String, rows: [Listen]) async -> Answer<Int64>
    /// Wishlist adds made here. A server that has no such call does not answer it.
    func actions(token: String, rows: [QueuedAction]) async -> Answer<Int64>
    func misfits(token: String, rows: [QueuedMisfit]) async -> Answer<Int64>
    /// Spec 021. A server that has no such call does not answer it.
    func negatives(token: String, since: Int64, add: [Hidden], remove: [Hidden]) async -> Answer<NegPage>
    /// `tag`: the kept copy's, or empty. `fan`: whose list it must be.
    func recs(token: String, tag: String, fan: Int64) async -> Answer<RecsAnswer>
    /// Spec 020: music like `seeds`, with a thin seed's `buyers` when the phone read them.
    func like(token: String, seeds: [LikeSeed.SeedKey], buyers: [Int64]) async -> Liked
    /// Spec 026: this fan's scores for `keys` (item keys, 2,000 at most).
    func taste(token: String, keys: [String]) async -> Tasted
    /// Spec 033: each of `keys`'s scene cut, 0 under none.
    func sceneAlbum(token: String, keys: [String]) async -> Tasted
    /// Spec 036: the track each album of `keys` starts on, by `ask`'s method.
    func picks(token: String, ask: PickAsk, keys: [String]) async -> Picked
    /// Spec 032: the atlas's search index, asked with the kept copy's `tag`.
    /// With no token (037) the two radio asks are the open ones.
    func sceneNames(token: String?, tag: String) async -> Answer<Tagged<SceneIndex>>
    /// Spec 032: the fan's own scenes.
    func sceneMine(token: String, tag: String) async -> Answer<Tagged<[MyScene]>>
    /// Spec 032: a scene's radio list.
    func sceneRadio(token: String?, id: Int64) async -> Answer<SceneRadio>
}

extension Server {
    public func actions(token: String, rows: [QueuedAction]) async -> Answer<Int64> { .unreachable }
    public func misfits(token: String, rows: [QueuedMisfit]) async -> Answer<Int64> { .unreachable }
    public func negatives(token: String, since: Int64, add: [Hidden], remove: [Hidden]) async -> Answer<NegPage> { .unreachable }
    public func recs(token: String, tag: String, fan: Int64) async -> Answer<RecsAnswer> { .unreachable }
    public func like(token: String, seeds: [LikeSeed.SeedKey], buyers: [Int64]) async -> Liked { .away }
    public func taste(token: String, keys: [String]) async -> Tasted { .away }
    public func sceneAlbum(token: String, keys: [String]) async -> Tasted { .away }
    public func picks(token: String, ask: PickAsk, keys: [String]) async -> Picked { .away }
    public func sceneNames(token: String?, tag: String) async -> Answer<Tagged<SceneIndex>> { .unreachable }
    public func sceneMine(token: String, tag: String) async -> Answer<Tagged<[MyScene]>> { .unreachable }
    public func sceneRadio(token: String?, id: Int64) async -> Answer<SceneRadio> { .unreachable }
}
