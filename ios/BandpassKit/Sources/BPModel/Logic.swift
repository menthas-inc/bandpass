import Foundation

// Value types and enums of K/feed/*. The algorithms (Ranking, ListRanking, Recs, Like, Scenes, SceneFilter, Kinds, Taste, TasteScores,
// SearchQuery) are BPLogic's. Raw values of the persisted enums are the Kotlin names (they are what a stored Selection holds).

// MARK: - Feed ranking (Ranking.kt)

/// The desktop's orders (src/feed/selectionStore.ts, less Fans like you): each runs both ways.
public enum Order: String, Sendable, Equatable, Hashable, Codable, CaseIterable {
    case newest = "Newest", following = "Following", supporters = "Supporters", released = "Released"
    /// Spec 026: the fan's own score for each item, from the Bandpass server.
    case taste = "Taste"
    case random = "Random"
    public var label: String {
        switch self {
        case .newest: return "Newest first"
        case .following: return "Bought by fans you follow"
        case .supporters: return "Supporters"
        case .released: return "Release date"
        case .taste: return "Your taste"
        case .random: return "Random"
        }
    }
    public var forward: String {
        switch self {
        case .newest: return "Newest first"
        case .following: return "Fans you follow, most first"
        case .supporters: return "Supporters, most first"
        case .released: return "Release date, newest first"
        case .taste: return "Closest to your taste first"
        case .random: return "Random"
        }
    }
    public var backward: String {
        switch self {
        case .newest: return "Oldest first"
        case .following: return "Fans you follow, fewest first"
        case .supporters: return "Supporters, fewest first"
        case .released: return "Release date, oldest first"
        case .taste: return "Furthest from your taste first"
        case .random: return "Random"
        }
    }
}

/// Feature spec item 4: 24h, 7d, 30d, All.
/// Kotlin's `Range`, renamed: that name hides Swift's own.
public enum FeedRange: String, Sendable, Equatable, Hashable, Codable, CaseIterable {
    case day = "Day", week = "Week", month = "Month", all = "All"
    public var label: String { switch self { case .day: return "24h"; case .week: return "7d"; case .month: return "30d"; case .all: return "All" } }
    public var seconds: Int64 { switch self { case .day: return 86_400; case .week: return 7 * 86_400; case .month: return 30 * 86_400; case .all: return 0 } }
}

/// What the person chose on the feed, remembered across launches (AC-11). The default is the last week (the person's call after S1).
public struct Selection: Sendable, Equatable, Hashable, Codable {
    public var order: Order, reversed: Bool, range: FeedRange
    public var unheardOnly: Bool, releasesOnly: Bool, notOwned: Bool, purchasable: Bool, albumsOnly: Bool
    public var fansOff: Set<Int64>
    public var otherOff: Bool
    /// Which shuffle Random shows.
    public var seed: Int64
    public init(order: Order = .newest, reversed: Bool = false, range: FeedRange = .week, unheardOnly: Bool = false, releasesOnly: Bool = false, notOwned: Bool = false,
                purchasable: Bool = false, albumsOnly: Bool = false, fansOff: Set<Int64> = [], otherOff: Bool = false, seed: Int64 = 0) {
        self.order = order; self.reversed = reversed; self.range = range; self.unheardOnly = unheardOnly; self.releasesOnly = releasesOnly; self.notOwned = notOwned
        self.purchasable = purchasable; self.albumsOnly = albumsOnly; self.fansOff = fansOff; self.otherOff = otherOff; self.seed = seed
    }
    enum CodingKeys: String, CodingKey { case order, reversed, range, unheardOnly, releasesOnly, notOwned, purchasable, albumsOnly, fansOff, otherOff, seed }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(order: c.lenient(.order, .newest), reversed: c.lenient(.reversed, false), range: c.lenient(.range, .week), unheardOnly: c.lenient(.unheardOnly, false),
                  releasesOnly: c.lenient(.releasesOnly, false), notOwned: c.lenient(.notOwned, false), purchasable: c.lenient(.purchasable, false),
                  albumsOnly: c.lenient(.albumsOnly, false), fansOff: c.lenient(.fansOff, []), otherOff: c.lenient(.otherOff, false), seed: c.lenient(.seed, 0))
    }
    public var filtered: Bool { unheardOnly || releasesOnly || notOwned || purchasable || albumsOnly || !fansOff.isEmpty || otherOff }
    public func clearFilters() -> Selection {
        var s = self
        s.unheardOnly = false; s.releasesOnly = false; s.notOwned = false; s.purchasable = false; s.albumsOnly = false; s.fansOff = []; s.otherOff = false
        return s
    }
}

/// What the stores know about the held items: the ranking reads, never fetches.
public struct Facts: Sendable, Equatable {
    public var nowSeconds: Int64
    public var owned: Set<String>
    public var heard: Set<String>
    public var followedFans: Set<Int64>
    /// Buyer lists by item key, present only once the item's own list is stored.
    public var buyers: [String: [Int64]]
    /// Release dates (unix seconds) by item key, from the release cache.
    public var releaseDates: [String: Int64]
    /// The item key now playing: Unheard only never hides it.
    public var playing: String?
    /// Spec 026: the fan's scores by taste key (`Taste.key`), as held in memory; empty until asked for.
    public var taste: [String: Int]
    /// Spec 033: the scenes on, kept by taste key.
    public var scenes: SceneOn
    public init(nowSeconds: Int64, owned: Set<String> = [], heard: Set<String> = [], followedFans: Set<Int64> = [], buyers: [String: [Int64]] = [:],
                releaseDates: [String: Int64] = [:], playing: String? = nil, taste: [String: Int] = [:], scenes: SceneOn = SceneOn()) {
        self.nowSeconds = nowSeconds; self.owned = owned; self.heard = heard; self.followedFans = followedFans; self.buyers = buyers
        self.releaseDates = releaseDates; self.playing = playing; self.taste = taste; self.scenes = scenes
    }
}

public struct FanRow: Sendable, Equatable, Hashable {
    public var id: Int64
    public var count: Int
    public var on: Bool
    public init(id: Int64, count: Int, on: Bool) { self.id = id; self.count = count; self.on = on }
}

/// How many items each filter would keep on its own: the count on its switch and chip.
public struct Counts: Sendable, Equatable, Hashable {
    public var unheard: Int, releases: Int, notOwned: Int, purchasable: Int, albums: Int
    public init(unheard: Int, releases: Int, notOwned: Int, purchasable: Int, albums: Int) {
        self.unheard = unheard; self.releases = releases; self.notOwned = notOwned; self.purchasable = purchasable; self.albums = albums
    }
}

public struct Ranked: Sendable, Equatable {
    public var items: [FeedItem]
    public var total: Int
    public var counts: Counts
    public var fans: [FanRow]
    public var otherFans: Int, otherCount: Int
    /// Followed-fan counts by item key, where the item's buyer list is known.
    public var following: [String: Int]
    public var unknownLists: Int, unknownDates: Int, olderHidden: Int
    public init(items: [FeedItem], total: Int, counts: Counts, fans: [FanRow], otherFans: Int, otherCount: Int, following: [String: Int], unknownLists: Int, unknownDates: Int, olderHidden: Int) {
        self.items = items; self.total = total; self.counts = counts; self.fans = fans; self.otherFans = otherFans; self.otherCount = otherCount
        self.following = following; self.unknownLists = unknownLists; self.unknownDates = unknownDates; self.olderHidden = olderHidden
    }
}

// MARK: - List ranking (ListRanking.kt)

/// What the list ranking reads of an item. `supporters` is -1 when the list itself does not say.
public protocol Rankable: Sendable {
    var key: String { get }
    var type: String { get }
    var albumId: Int64 { get }
    var supporters: Int { get }
    var purchasable: Bool { get }
    /// Private or hidden on the fan's Bandcamp page.
    var hidden: Bool { get }
    /// The band's id where the row carries one: 0 when it does not (By artists you follow keeps none of those).
    var bandId: Int64 { get }
    /// Release date in unix seconds where the row carries one.
    var releasedAt: Int64? { get }
}
extension Rankable {
    public var hidden: Bool { false }
    public var bandId: Int64 { 0 }
    public var releasedAt: Int64? { nil }
}

public enum ListOrder: Sendable, Equatable, Hashable, CaseIterable {
    case position, supporters, following
    /// Spec 026: the fan's own score.
    case taste
    /// Release date, newest first.
    case released
    /// One shuffle a `ListSelection.seed`.
    case random
}

public struct ListSelection: Sendable, Equatable, Hashable {
    public var order: ListOrder, reversed: Bool
    public var albumsOnly: Bool, purchasable: Bool, notOwned: Bool, unheardOnly: Bool
    /// Only what the fan keeps private or hidden (the person, 2026-12-05).
    public var hiddenOnly: Bool
    /// Mac: only bands the person follows; only what the person owns too (another fan's collection).
    public var byFollowed: Bool, bothHave: Bool
    /// Which shuffle Random shows.
    public var seed: Int64
    public init(order: ListOrder = .position, reversed: Bool = false, albumsOnly: Bool = false, purchasable: Bool = false, notOwned: Bool = false, unheardOnly: Bool = false,
                hiddenOnly: Bool = false, seed: Int64 = 0, byFollowed: Bool = false, bothHave: Bool = false) {
        self.byFollowed = byFollowed; self.bothHave = bothHave
        self.order = order; self.reversed = reversed; self.albumsOnly = albumsOnly; self.purchasable = purchasable; self.notOwned = notOwned
        self.unheardOnly = unheardOnly; self.hiddenOnly = hiddenOnly; self.seed = seed
    }
}

public struct Known: Sendable, Equatable {
    public var owned: Set<String>, heard: Set<String>
    public var followedFans: Set<Int64>
    public var buyers: [String: [Int64]]
    /// Spec 026: the fan's scores by taste key, as held in memory.
    public var taste: [String: Int]
    /// Spec 033: the scenes on, kept by taste key; the other filters' counts are over the whole list.
    public var scenes: SceneOn
    /// The item key now playing: Unheard only never hides it (nil on the iPhone, which keeps its own behaviour).
    public var playing: String?
    /// Band ids the person follows, for By artists you follow.
    public var followedBands: Set<Int64>
    public init(owned: Set<String> = [], heard: Set<String> = [], followedFans: Set<Int64> = [], buyers: [String: [Int64]] = [:], taste: [String: Int] = [:], scenes: SceneOn = SceneOn(),
                playing: String? = nil, followedBands: Set<Int64> = []) {
        self.playing = playing; self.followedBands = followedBands
        self.owned = owned; self.heard = heard; self.followedFans = followedFans; self.buyers = buyers; self.taste = taste; self.scenes = scenes
    }
}

public struct ListCounts: Sendable, Equatable, Hashable {
    public var albums: Int, purchasable: Int, notOwned: Int, unheard: Int, hidden: Int
    public var byFollowed: Int, bothHave: Int
    public init(albums: Int, purchasable: Int, notOwned: Int, unheard: Int, hidden: Int = 0, byFollowed: Int = 0, bothHave: Int = 0) {
        self.byFollowed = byFollowed; self.bothHave = bothHave
        self.albums = albums; self.purchasable = purchasable; self.notOwned = notOwned; self.unheard = unheard; self.hidden = hidden
    }
}

public struct ListRanked<T: Sendable>: Sendable {
    public var items: [T]
    public var total: Int
    public var counts: ListCounts
    public var following: [String: Int]
    public var unknown: Int
    public init(items: [T], total: Int, counts: ListCounts, following: [String: Int], unknown: Int) {
        self.items = items; self.total = total; self.counts = counts; self.following = following; self.unknown = unknown
    }
}
extension ListRanked: Equatable where T: Equatable {}

// MARK: - Recommendations (Recs.kt)

/// Spec 021 item 7: the list's three filters, remembered across launches.
public struct RecSelection: Sendable, Equatable, Hashable, Codable {
    public var unheardOnly: Bool, newToMe: Bool, newOnly: Bool
    public init(unheardOnly: Bool = false, newToMe: Bool = false, newOnly: Bool = false) { self.unheardOnly = unheardOnly; self.newToMe = newToMe; self.newOnly = newOnly }
    enum CodingKeys: String, CodingKey { case unheardOnly, newToMe, newOnly }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(unheardOnly: c.lenient(.unheardOnly, false), newToMe: c.lenient(.newToMe, false), newOnly: c.lenient(.newOnly, false))
    }
    public var filtered: Bool { unheardOnly || newToMe || newOnly }
}

/// What the phone holds about the listed albums: the view reads, never fetches.
public struct RecFacts: Sendable, Equatable {
    /// Owned or on the wishlist, as last read: always left out. The screen passes these as they were when it opened, so a row hearted on it stays.
    public var mine: Set<String>
    public var heard: Set<String>
    /// The item key now playing: Unheard only never hides it.
    public var playing: String?
    /// The bands the person has something from, owned or wished, or follows: New to me leaves these out.
    public var bands: Set<Int64>
    /// Spec 033: the scenes on, kept by item key.
    public var scenes: SceneOn
    public init(mine: Set<String> = [], heard: Set<String> = [], playing: String? = nil, bands: Set<Int64> = [], scenes: SceneOn = SceneOn()) {
        self.mine = mine; self.heard = heard; self.playing = playing; self.bands = bands; self.scenes = scenes
    }
}

/// Spec 026 AC-9: a Like this list's order: the engine's own, or the fan's taste, which runs both ways.
public struct RecOrder: Sendable, Equatable, Hashable {
    public var taste: Bool, reversed: Bool
    public init(taste: Bool = false, reversed: Bool = false) { self.taste = taste; self.reversed = reversed }
    public var label: String { !taste ? "List order" : reversed ? Order.taste.backward : Order.taste.forward }
    /// 027 AC-21: a play's code, the web's likeOrigin for the walk (Fans also bought): List order `.1`, Your taste `.3` either way.
    public var origin: String { taste ? "like@027.3" : "like@027.1" }
}

/// How many albums each filter would keep on its own.
public struct RecCounts: Sendable, Equatable, Hashable {
    public var unheard: Int, newToMe: Int, newOnly: Int
    public init(unheard: Int, newToMe: Int, newOnly: Int) { self.unheard = unheard; self.newToMe = newToMe; self.newOnly = newOnly }
}

public struct RecEntry: Sendable, Equatable, Hashable {
    public var row: RecRow
    public var heard: Bool
    public init(row: RecRow, heard: Bool) { self.row = row; self.heard = heard }
}

/// Why a list shows no row.
public enum RecEmpty: Sendable, Equatable, Hashable { case noList, nothingLeft, filtered }

/// A list of recommendations as a screen draws it. `total`: what is left once owned and wished albums are out, the
/// result line's second number. `drawable`: the albums the list could draw at all.
public struct RecView: Sendable, Equatable {
    public var rows: [RecEntry]
    public var total: Int, drawable: Int
    public var counts: RecCounts
    public init(rows: [RecEntry], total: Int, drawable: Int, counts: RecCounts) { self.rows = rows; self.total = total; self.drawable = drawable; self.counts = counts }
    public var shown: Int { rows.count }
    public var empty: RecEmpty? { !rows.isEmpty ? nil : drawable == 0 ? .noList : total == 0 ? .nothingLeft : .filtered }
}

/// What stands where the list is: the note above it, whether there is a list to draw, and whether Retry is offered.
public struct RecStanding: Sendable, Equatable, Hashable {
    public var note: String?
    public var list: Bool
    public var retry: Bool, loading: Bool
    public init(note: String?, list: Bool, retry: Bool = false, loading: Bool = false) { self.note = note; self.list = list; self.retry = retry; self.loading = loading }
}

// MARK: - Taste (Taste.kt) and search (SearchQuery.kt)

/// Where the order stands on a list: `line` under its controls, Try again when asking again can help, and how many of the list's items have a score.
public struct TasteNote: Sendable, Equatable, Hashable {
    public var line: String?
    public var retry: Bool, asking: Bool
    public var scored: Int
    public init(line: String? = nil, retry: Bool = false, asking: Bool = false, scored: Int = 0) { self.line = line; self.retry = retry; self.asking = asking; self.scored = scored }
}

/// What the search screen draws: `busy` is the quiet in-flight state, `asked` tells "no results" from not asked yet.
public struct SearchState: Sendable, Equatable {
    public var text: String
    public var filter: Search.Filter
    public var hits: [SearchHit]
    public var busy: Bool
    public var failure: Failure?
    public var asked: Bool
    public init(text: String = "", filter: Search.Filter = .all, hits: [SearchHit] = [], busy: Bool = false, failure: Failure? = nil, asked: Bool = false) {
        self.text = text; self.filter = filter; self.hits = hits; self.busy = busy; self.failure = failure; self.asked = asked
    }
}

// MARK: - Scenes (Scenes.kt, SceneFilter.kt, Kinds.kt)

/// Spec 034: one of the sixteen kinds of radio. `hue`: the colour of its covers, in degrees round the wheel, as far apart as sixteen go.
public struct Kind: Sendable, Equatable, Hashable {
    public var name: String, group: String
    public var hue: Int
    public init(name: String, group: String, hue: Int) { self.name = name; self.group = group; self.hue = hue }
}

/// Where a radio sits in the tree: its kind, then its subgroup.
public struct Place: Sendable, Equatable, Hashable {
    public var kind: Kind
    public var sub: String
    public init(kind: Kind, sub: String) { self.kind = kind; self.sub = sub }
    /// What `Kinds.place("", "")` answers: a radio the server's sort does not know sits in Experimental until it is sorted (034 AC-3).
    public static let unsorted = Place(kind: Kind(name: "Experimental", group: "Listening", hue: 292), sub: "Leftfield")
}

/// Spec 033: what a ranker keeps for the scenes on: a value, so a screen's keys compare it. `keeps(_:)` is BPLogic's (SceneFilter.keeps), in an extension.
public struct SceneOn: Sendable, Equatable, Hashable {
    public var cuts: [String: Int]
    public var on: Set<String>
    public init(cuts: [String: Int] = [:], on: Set<String> = []) { self.cuts = cuts; self.on = on }
}

/// One toggle of the group: a scene (`s<node>`) or `SceneFilter.NONE`, with its count over the list.
public struct SceneRow: Sendable, Equatable, Hashable {
    public var id: String, label: String
    public var count: Int
    public var on: Bool
    public init(id: String, label: String, count: Int, on: Bool) { self.id = id; self.label = label; self.count = count; self.on = on }
}

/// The rows drawn, in their order, and how many more are folded under More scenes.
public struct SceneGroup: Sendable, Equatable, Hashable {
    public var rows: [SceneRow]
    public var more: Int
    public init(rows: [SceneRow], more: Int) { self.rows = rows; self.more = more }
}

/// Spec 032: one named scene of the atlas, as GET /scenes/names gives it. `tier` 1: one label, one artist or a catch-all.
/// Spec 034: `place`, where the server's sort puts it; `mixed`, a catch-all. Kotlin's `named` and `told` word lists (Scenes.words) are BPLogic's, in an extension.
public struct SceneEntry: Sendable, Equatable, Hashable {
    public var id: Int64
    public var name: String, sentence: String
    public var aliases: [String]
    public var tier: Int
    public var size: Int64
    public var place: Place
    public var mixed: Bool
    public init(id: Int64, name: String, sentence: String, aliases: [String], tier: Int, size: Int64, place: Place = .unsorted, mixed: Bool = false) {
        self.id = id; self.name = name; self.sentence = sentence; self.aliases = aliases; self.tier = tier; self.size = size; self.place = place; self.mixed = mixed
    }
    public func hit(_ own: MyScene?) -> SceneHit { SceneHit(id: id, name: name, sentence: sentence, mine: own != nil, count: own?.count ?? 0, place: place) }
}

public struct SceneIndex: Sendable, Equatable {
    public var builtAt: Int64
    public var scenes: [SceneEntry]
    public init(builtAt: Int64, scenes: [SceneEntry]) { self.builtAt = builtAt; self.scenes = scenes }
}

/// One of the fan's own scenes, the night's cut (GET /scenes v2): `count` of their albums sit there.
public struct MyScene: Sendable, Equatable, Hashable {
    public var id: Int64
    public var name: String
    public var count: Int
    public init(id: Int64, name: String, count: Int) { self.id = id; self.name = name; self.count = count }
}

public struct SceneHit: Sendable, Equatable, Hashable {
    public var id: Int64
    public var name: String, sentence: String
    public var mine: Bool
    public var count: Int
    public var place: Place
    public init(id: Int64, name: String, sentence: String, mine: Bool, count: Int = 0, place: Place = .unsorted) {
        self.id = id; self.name = name; self.sentence = sentence; self.mine = mine; self.count = count; self.place = place
    }
}

/// A scene's radio list in the server's order, most bought first. `released`: a row's release date by its key, where the server had one (the phone sorts by it).
public struct SceneRadio: Sendable, Equatable {
    public var id: Int64
    public var name: String
    public var rows: [RecRow]
    public var released: [String: Int64]
    public init(id: Int64, name: String, rows: [RecRow], released: [String: Int64] = [:]) { self.id = id; self.name = name; self.rows = rows; self.released = released }
}

/// A scene's list, sorted on the phone: the server's own order (most supporters), newest first, or shuffled.
public enum SceneOrder: Sendable, Equatable, Hashable, CaseIterable {
    case supporters, newest, random
    public var label: String { switch self { case .supporters: return "Most supporters"; case .newest: return "Newest"; case .random: return "Random" } }
}

/// One subgroup of a kind as its page lists it: how many radios, and those drawn.
public struct SubView: Sendable, Equatable, Hashable {
    public var name: String
    public var count: Int
    public var hits: [SceneHit]
    public init(name: String, count: Int, hits: [SceneHit]) { self.name = name; self.count = count; self.hits = hits }
}

/// A kind's page. `own`, how many of it are the fan's; `subs` are its chips, the largest first, whichever is on; `sections`, what is drawn under Yours.
public struct KindView: Sendable, Equatable {
    public var count: Int, own: Int
    public var subs: [(String, Int)]
    public var yours: [SceneHit]
    public var sections: [SubView]
    public init(count: Int, own: Int, subs: [(String, Int)], yours: [SceneHit], sections: [SubView]) {
        self.count = count; self.own = own; self.subs = subs; self.yours = yours; self.sections = sections
    }
    public static func == (a: KindView, b: KindView) -> Bool {
        a.count == b.count && a.own == b.own && a.yours == b.yours && a.sections == b.sections && a.subs.elementsEqual(b.subs) { $0 == $1 }
    }
}

/// A kind in its group's page and on Radio: how many radios, and the first of them.
public struct KindRow: Sendable, Equatable, Hashable {
    public var kind: Kind
    public var count: Int
    public var hits: [SceneHit]
    public init(kind: Kind, count: Int, hits: [SceneHit]) { self.kind = kind; self.count = count; self.hits = hits }
}

// MARK: - Like this (Like.kt)

/// Spec 020 slice B: what to find music like. A release is asked by its own id, a track of an album by its album; an artist
/// or a label by its twenty newest releases as a set (AC-8). The phone holds these ids already: nothing is looked up.
public struct LikeSeed: Sendable, Equatable, Hashable {
    public var title: String, artist: String
    /// What the server is asked by, `[type, id]`.
    public var seeds: [SeedKey]
    /// An artist's or label's own band id, whose releases the list leaves out; 0 for a release.
    public var band: Int64
    /// What the server said it answered for (027 AC-12): `a` an album, `t` a track, "" when it did not say.
    public var what: String
    public init(title: String, artist: String, seeds: [SeedKey], band: Int64 = 0, what: String = "") {
        self.title = title; self.artist = artist; self.seeds = seeds; self.band = band; self.what = what
    }

    /// A seed `[type, id]` (Kotlin's `Pair<String, Long>`).
    public struct SeedKey: Sendable, Equatable, Hashable {
        public var type: String
        public var id: Int64
        public init(_ type: String, _ id: Int64) { self.type = type; self.id = id }
    }

    /// The web's own wording (src/recommend/wiring.ts seedLine): what was answered for, when the server said.
    public var heading: String {
        if title.isEmpty { return "Like this" }
        if band > 0 { return "Like \(title)" }
        let what = self.what == "a" ? "the album " : self.what == "t" ? "the track " : ""
        return "Like " + what + title + (artist.isEmpty ? "" : " by \(artist)")
    }
    /// Whose buyer lists a thin seed reads, a call each: the release sent, or the three newest of a set (AC-9).
    public var readable: [SeedKey] { Array(seeds.prefix(3)) }
    /// The seed under the words the server's answer gave for what it answered (027 AC-12); an artist or a label, and an answer with no words, keep the phone's own.
    public func named(title: String, artist: String, what: String = "") -> LikeSeed {
        if band > 0 || title.isEmpty { return self }
        var s = self; s.title = title; s.artist = artist; s.what = what; return s
    }
    /// `albumId`: the album a track release belongs to, when known. `album`: its title when known, which names the seed whenever the album is what is asked by.
    public static func release(type: String, id: Int64, albumId: Int64, title: String, artist: String, album: String = "") -> LikeSeed {
        let folded = type == "t" && albumId > 0
        return LikeSeed(title: (type == "a" || folded) && !album.isEmpty ? album : title, artist: artist, seeds: [folded ? SeedKey("a", albumId) : SeedKey(type, id)])
    }
    /// Wire.MAX_SEEDS (20) newest releases.
    public static func band(_ b: Band) -> LikeSeed {
        LikeSeed(title: b.name, artist: "", seeds: b.releases.sorted { $0.releasedAt > $1.releasedAt }.prefix(20).map { SeedKey($0.type, $0.id) }, band: b.id)
    }
}

/// What a press came to: a list, or which of the reasons there is none.
public enum LikeOutcome: Sendable, Equatable {
    case listed(Listed)
    case none(None)
    /// A thin seed whose buyer lists Bandcamp would not give, with nothing else to show: said in Bandcamp's terms, not as Bandpass's data being short.
    case unread(Failure)

    /// `builtAt`: the server's night, in milliseconds. `title`, `artist`: the answer's words for the seed, or "".
    public struct Listed: Sendable, Equatable {
        public var rows: [RecRow]
        public var builtAt: Int64
        public var title: String, artist: String, what: String
        public var page: LikePage?
        public init(rows: [RecRow], builtAt: Int64, title: String = "", artist: String = "", what: String = "", page: LikePage? = nil) {
            self.rows = rows; self.builtAt = builtAt; self.title = title; self.artist = artist; self.what = what; self.page = page
        }
    }
    public enum None: Sendable, Equatable, Hashable, CaseIterable {
        case away, refused, tooMany, noData, busy, notEnough, allYours
        /// Whether asking again can help; a refused token asks nothing more (AC-26).
        public var retry: Bool { switch self { case .away, .tooMany, .noData, .busy: return true; case .refused, .notEnough, .allYours: return false } }
    }
}

/// The Like this screen's list for one seed, held while the app runs and never synced. `seed`: nil until a shared link is
/// resolved, `link` then being what to look up again. `asking`: the line of a press under way. `line`, `retry`: why the last
/// press gave no list; `rows` stay under it (AC-26).
public struct LikeList: Sendable, Equatable {
    public var heading: String
    public var seed: LikeSeed?
    public var link: SeedLink?
    /// Like.ASKING.
    public var asking: String?
    public var rows: [RecRow]
    public var builtAt: Int64
    public var line: String?
    public var retry: Bool
    /// Spec 027: the link record this list was asked for, which is also its screen's address.
    public var id: String
    /// Spec 026 AC-8: the whole answer, held while the list is, so Your taste sorts all of it and not the 200 it was cut to. Memory only.
    public var page: LikePage?
    /// A link's screen, opened before Bandcamp's search named a seed that turned out to have a record of its own: the screen this list moved from.
    public var from: String
    public init(heading: String, seed: LikeSeed?, link: SeedLink? = nil, asking: String? = "Finding similar…", rows: [RecRow] = [], builtAt: Int64 = 0, line: String? = nil,
                retry: Bool = false, id: String = "", page: LikePage? = nil, from: String = "") {
        self.heading = heading; self.seed = seed; self.link = link; self.asking = asking; self.rows = rows; self.builtAt = builtAt; self.line = line
        self.retry = retry; self.id = id; self.page = page; self.from = from
    }
}

/// What the screen at a record's id is to the list in memory (027 AC-11): its own, its own under another record's id, or another screen's.
public enum LikeShown: Sendable, Equatable, Hashable {
    case mine
    case moved(to: String)
    case other
}
