import Foundation

// State the screens take (K/ui/*). Screens are pure: a state struct in, closures out. Compose-only helpers (rememberListPosition,
// Saver, Modifier work), the theme (Tide, TideMap, Covers, Marks, CoverLines), Weeks, FeedModel's functions, imageUrl, kindOf,
// wishLine, orderLabel and the closure holders (RadioPress, TasteUi, ui.Scenes) are not here: BPLogic or BPUI own them.

/// What a screen shows besides its data (feature spec item 22, AC-34).
public enum Status: Sendable, Equatable, Hashable {
    case ready, loading, failed
    case paused(until: Int64, why: Pause = .limit)
    /// No connection; `slow`: the phone has one, but it did not answer in time.
    case noConnection(slow: Bool)
    case changed, lapsed
}

/// A feed row's story line (feature spec item 4): a new release, or buyers with the fans the person follows first.
public struct StoryLine: Sendable, Equatable, Hashable {
    public var newRelease: Bool
    public var avatars: [String]
    public var supporters: Int, youFollow: Int
    public init(newRelease: Bool, avatars: [String], supporters: Int, youFollow: Int) { self.newRelease = newRelease; self.avatars = avatars; self.supporters = supporters; self.youFollow = youFollow }
    // shortcut: buyer names are not kept, so the line counts instead of naming ("Mina Park and 6 others").
    public var text: String {
        if newRelease { return "New release" }
        var s = supporters == 1 ? "1 supporter" : "\(supporters) supporters"
        // Its own line, rather than wrapping wherever the width falls (the person, 2026-11-03).
        if youFollow > 0 { s += "\n\(youFollow) you follow" }
        return s
    }
}

public enum FeedEntry: Sendable, Equatable, Hashable {
    case row(Row)
    /// "Older stories not loaded · Load": the gap below `run` (AC-6).
    case gap(Gap)
    public struct Row: Sendable, Equatable, Hashable {
        public var item: FeedItem
        public var line: StoryLine
        public var heard: Bool
        public init(item: FeedItem, line: StoryLine, heard: Bool) { self.item = item; self.line = line; self.heard = heard }
    }
    public struct Gap: Sendable, Equatable, Hashable {
        public var run: FeedRun
        public init(run: FeedRun) { self.run = run }
    }
}

/// The feed as the screen draws it: ranked, gaps placed, counts for the chips, Who bought and the result line.
public struct FeedView: Sendable, Equatable {
    public var entries: [FeedEntry]
    public var shown: Int, total: Int
    public var counts: Counts
    public var fans: [FanRow]
    public var otherFans: Int, otherCount: Int
    public init(entries: [FeedEntry], shown: Int, total: Int, counts: Counts, fans: [FanRow], otherFans: Int, otherCount: Int) {
        self.entries = entries; self.shown = shown; self.total = total; self.counts = counts; self.fans = fans; self.otherFans = otherFans; self.otherCount = otherCount
    }
}

/// A range walk or a Rebuild under way, in days read of days asked (AC-10).
public struct Walk: Sendable, Equatable, Hashable {
    public var done: Int64, of: Int64
    public init(done: Int64, of: Int64) { self.done = done; self.of = of }
}

/// Spec 033: the fan's scenes over a list, as a screen draws them: the group, and the presses. Nil where used when there is nothing to draw.
/// Equality is the group's alone: the closures are the screen's own.
public struct SceneUi: Sendable, Equatable {
    public var group: SceneGroup
    public var press: @Sendable (String) -> Void
    public var none: @Sendable () -> Void
    public var expand: @Sendable () -> Void
    public init(group: SceneGroup, press: @escaping @Sendable (String) -> Void, none: @escaping @Sendable () -> Void, expand: @escaping @Sendable () -> Void) {
        self.group = group; self.press = press; self.none = none; self.expand = expand
    }
    public var any: Bool { group.rows.contains { $0.on } }
    public static func == (a: SceneUi, b: SceneUi) -> Bool { a.group == b.group }
}

/// Spec 036 AC-8 to AC-11: "Albums start on" on one list. `chosen`: the list's choice; `connected`: Your taste and Best fit are offered only then; `note`: the line under the group
/// when a pick was chosen and the server has none. Equality is the data's alone: the press is the screen's own.
public struct StartUi: Sendable, Equatable {
    public var list: PickList
    public var chosen: Start
    public var connected: Bool
    public var note: PickNote
    public var onPick: @Sendable (Start) -> Void
    public init(list: PickList, chosen: Start, connected: Bool, note: PickNote = PickNote(), onPick: @escaping @Sendable (Start) -> Void = { _ in }) {
        self.list = list; self.chosen = chosen; self.connected = connected; self.note = note; self.onPick = onPick
    }
    public var offered: [Start] { list.offers.filter { connected || $0.by == nil } }
    public static func == (a: StartUi, b: StartUi) -> Bool { a.list == b.list && a.chosen == b.chosen && a.connected == b.connected && a.note == b.note }
}

public struct FeedState: Sendable, Equatable {
    public var view: FeedView
    public var age: String
    public var status: Status
    public var selection: Selection
    /// Who bought's names and photos, from the feed's own `fan_info`.
    public var fanNames: [Int64: String], fanImages: [Int64: Int64]
    public var walk: Walk?
    /// Spec 026: where the order Your taste stands.
    public var taste: TasteNote
    /// Spec 033: the fan's scenes over the list; nil, none drawn.
    public var scenes: SceneUi?
    /// Spec 036: Albums start on; nil, none drawn.
    public var start: StartUi?
    public init(view: FeedView, age: String, status: Status, selection: Selection, fanNames: [Int64: String] = [:], fanImages: [Int64: Int64] = [:], walk: Walk? = nil,
                taste: TasteNote = TasteNote(), scenes: SceneUi? = nil, start: StartUi? = nil) {
        self.view = view; self.age = age; self.status = status; self.selection = selection; self.fanNames = fanNames; self.fanImages = fanImages; self.walk = walk
        self.taste = taste; self.scenes = scenes; self.start = start
    }
}

/// What a list row draws: a feed item, or a recommended album (spec 021). `line`: the story line, or the reason.
public struct RowView: Sendable, Equatable, Hashable {
    public var key: String, title: String, artist: String
    public var artId: Int64
    public var line: String
    public var avatars: [String]
    public var heard: Bool
    public init(key: String, title: String, artist: String, artId: Int64, line: String, avatars: [String] = [], heard: Bool = false) {
        self.key = key; self.title = title; self.artist = artist; self.artId = artId; self.line = line; self.avatars = avatars; self.heard = heard
    }
}

/// A list of recommended albums as a screen draws it (spec 021): its `heading`, what stands above or in place of the list,
/// the rows the filters keep, and how many entries Not for me holds.
public struct RecsState: Sendable, Equatable {
    public var heading: String
    public var standing: RecStanding
    public var view: RecView
    public var selection: RecSelection
    /// Spec 020 AC-25: a list the person asked for by a press. Its heading takes focus on arrival and the line under it is a polite live region.
    public var announce: Bool
    /// Spec 027 AC-11: which screen this is. Two lists on the back stack keep their own place by it, and a heading takes focus once a screen, not once a wording.
    public var key: String
    /// Spec 026 AC-9: the list's order, for a source that offers one (Like this); nil, and the screen shows no Order head (For you).
    public var order: RecOrder?
    public var taste: TasteNote
    /// 2026-12-06: orders the phone applies to the list itself (a scene's: Most supporters, Newest, Random), and which is on.
    public var choices: [String]?
    public var chosen: Int
    /// Spec 033: the fan's scenes over the list; nil, none drawn.
    public var scenes: SceneUi?
    /// Spec 036: Albums start on; nil, none drawn (a radio's list has it in Settings).
    public var start: StartUi?
    public init(heading: String, standing: RecStanding, view: RecView, selection: RecSelection, announce: Bool = false, key: String? = nil, order: RecOrder? = nil,
                taste: TasteNote = TasteNote(), choices: [String]? = nil, chosen: Int = 0, scenes: SceneUi? = nil, start: StartUi? = nil) {
        self.heading = heading; self.standing = standing; self.view = view; self.selection = selection; self.announce = announce; self.key = key ?? heading
        self.order = order; self.taste = taste; self.choices = choices; self.chosen = chosen; self.scenes = scenes; self.start = start
    }
}

/// The radio being asked for and the one on the player, for every page that draws radios.
public struct OnAir: Sendable, Equatable, Hashable {
    public var starting: Int64?, playing: Int64?
    /// 034 AC-8: where the one on the player sits in the tree, nil for a catch-all, and whether it is the fan's own: every level over it shows a wave.
    public var place: Place?
    public var own: Bool
    public init(starting: Int64? = nil, playing: Int64? = nil, place: Place? = nil, own: Bool = false) { self.starting = starting; self.playing = playing; self.place = place; self.own = own }
    public func within(_ kind: Kind) -> Bool { place?.kind == kind }
    public func within(_ kind: Kind, _ sub: String) -> Bool { within(kind) && place?.sub == sub }
    public static func of(starting: Int64?, playing: Int64?, index: [SceneEntry], mine: [MyScene]) -> OnAir {
        let entry = playing.flatMap { id in index.first { $0.id == id } }
        return OnAir(starting: starting, playing: playing, place: entry.flatMap { $0.mixed ? nil : $0.place }, own: playing != nil && mine.contains { $0.id == playing })
    }
}

/// Spec 034: Radio's landing, everything on it worked out on the phone. `own`: the fan's, most of their albums first.
public struct RadioPage: Sendable, Equatable {
    public var own: [SceneHit]
    public var usual: [(SceneHit, Int)]
    public var discover: [SceneHit]
    public var groups: [(String, [KindRow])]
    public init(own: [SceneHit] = [], usual: [(SceneHit, Int)] = [], discover: [SceneHit] = [], groups: [(String, [KindRow])] = []) {
        self.own = own; self.usual = usual; self.discover = discover; self.groups = groups
    }
    public static func == (a: RadioPage, b: RadioPage) -> Bool {
        a.own == b.own && a.discover == b.discover && a.usual.elementsEqual(b.usual) { $0 == $1 } && a.groups.elementsEqual(b.groups) { $0 == $1 }
    }
}

/// The Radio screen as drawn. `line`: the state's one line (032 AC-9); `failed`: the radios could not be loaded, with Retry.
/// With words typed, `hits` take the page's place; `nothing`: they match no radio.
public struct RadioState: Sendable, Equatable {
    public var text: String
    public var hits: [SceneHit]
    public var line: String?
    public var failed: Bool, enabled: Bool
    public var air: OnAir
    public var nothing: Bool
    public var page: RadioPage
    public init(text: String, hits: [SceneHit], line: String?, failed: Bool, enabled: Bool, air: OnAir = OnAir(), nothing: Bool = false, page: RadioPage = RadioPage()) {
        self.text = text; self.hits = hits; self.line = line; self.failed = failed; self.enabled = enabled; self.air = air; self.nothing = nothing; self.page = page
    }
}

/// What the player draws (frames 02, 03): the track, where it came from, where it is, and anything that went wrong.
public struct PlayerState: Sendable, Equatable, Hashable {
    public var ref: TrackRef?
    public var source: String
    public var playing: Bool, starting: Bool
    public var positionMs: Int64, durationMs: Int64
    public var note: String?
    public init(ref: TrackRef?, source: String, playing: Bool, starting: Bool, positionMs: Int64, durationMs: Int64, note: String?) {
        self.ref = ref; self.source = source; self.playing = playing; self.starting = starting; self.positionMs = positionMs; self.durationMs = durationMs; self.note = note
    }
}

/// The player's top three as name buttons and the rest behind a menu (frames 02, 03); filled with a check when the track is in it.
public struct PlayerSlot: Sendable, Equatable, Hashable {
    public var name: String
    public var holds: Bool
    public init(name: String, holds: Bool) { self.name = name; self.holds = holds }
}

/// The cover's back once read: `release` nil when it could not be; `buyers` nil while not known.
public struct CoverBack: Sendable, Equatable {
    public var release: Release?
    public var buyers: Buyers?
    public init(release: Release?, buyers: Buyers? = nil) { self.release = release; self.buyers = buyers }
}

/// A discography entry as the list ranking reads it: no count of its own, so Supporters is a slow order here.
public struct BandItem: Sendable, Equatable, Hashable, Rankable {
    public var release: BandRelease
    public init(release: BandRelease) { self.release = release }
    public var key: String { release.key }
    public var type: String { release.type }
    public var albumId: Int64 { release.type == "a" ? release.id : 0 }
    public var supporters: Int { -1 }
    public var purchasable: Bool { true }
    public var bandId: Int64 { release.bandId }
    // 0 reads as unknown, as the discography's own parse leaves it.
    public var releasedAt: Int64? { release.releasedAt > 0 ? release.releasedAt : nil }
}

public struct BandState: Sendable, Equatable {
    public var band: Band?
    public var label: String?
    public var status: Status
    public var rows: [BandItem]
    public var held: Int
    public var counts: ListCounts
    public var selection: ListSelection
    public var owned: Set<String>
    public var slow: Reading?
    public var moreToRead: Int
    /// Spec 026: where the order Your taste stands.
    public var taste: TasteNote
    /// Spec 033: the fan's scenes over the list; nil, none drawn.
    public var scenes: SceneUi?
    /// Spec 036: Albums start on.
    public var start: StartUi?
    public init(band: Band?, label: String?, status: Status, rows: [BandItem], held: Int, counts: ListCounts, selection: ListSelection, owned: Set<String>, slow: Reading? = nil,
                moreToRead: Int = 0, taste: TasteNote = TasteNote(), scenes: SceneUi? = nil, start: StartUi? = nil) {
        self.band = band; self.label = label; self.status = status; self.rows = rows; self.held = held; self.counts = counts; self.selection = selection; self.owned = owned
        self.slow = slow; self.moreToRead = moreToRead; self.taste = taste; self.scenes = scenes; self.start = start
    }
}

public struct FollowingState: Sendable, Equatable, Hashable {
    public var bands: [FollowedBandRow]
    public var order: FollowOrder
    public var reversed: Bool
    public var status: Status
    public var slow: Reading?
    public var moreToRead: Int
    public var reading: Bool
    public init(bands: [FollowedBandRow], order: FollowOrder, reversed: Bool, status: Status, slow: Reading? = nil, moreToRead: Int = 0, reading: Bool = false) {
        self.bands = bands; self.order = order; self.reversed = reversed; self.status = status; self.slow = slow; self.moreToRead = moreToRead; self.reading = reading
    }
}

public enum CollectionTab: Sendable, Equatable, Hashable, CaseIterable {
    case owned, wishlist, playlists
    public var label: String { switch self { case .owned: return "Owned"; case .wishlist: return "Wishlist"; case .playlists: return "Playlists" } }
    public var position: String { switch self { case .owned: return "Purchase order"; case .wishlist: return "Date added"; case .playlists: return "" } }
}

public struct CollectionState: Sendable, Equatable {
    public var tab: CollectionTab
    public var rows: [CollectionRow]
    public var held: Int, total: Int
    public var counts: ListCounts
    public var selection: ListSelection
    public var status: Status
    public var reading: Reading?, slow: Reading?
    /// Items a slow order still has not read after its 800 (AC-17).
    public var moreToRead: Int
    /// Spec 026: where the order Your taste stands.
    public var taste: TasteNote
    /// The last read reached the end: the list is what Bandcamp's pages list, whatever its summary counts.
    public var whole: Bool
    /// Spec 033: the fan's scenes over the list; nil, none drawn.
    public var scenes: SceneUi?
    /// Spec 036: Albums start on.
    public var start: StartUi?
    public init(tab: CollectionTab, rows: [CollectionRow], held: Int, total: Int, counts: ListCounts, selection: ListSelection, status: Status, reading: Reading? = nil,
                slow: Reading? = nil, moreToRead: Int = 0, taste: TasteNote = TasteNote(), whole: Bool = false, scenes: SceneUi? = nil, start: StartUi? = nil) {
        self.tab = tab; self.rows = rows; self.held = held; self.total = total; self.counts = counts; self.selection = selection; self.status = status
        self.reading = reading; self.slow = slow; self.moreToRead = moreToRead; self.taste = taste; self.whole = whole; self.scenes = scenes; self.start = start
    }
}

/// Spec 030 AC-8: a fan's page, their purchases as far as this visit has read them (memory only), ranked by the lists' own controls.
public struct FanPageState: Sendable, Equatable {
    public var name: String, username: String
    public var imageId: Int64
    public var rows: [CollectionRow]
    public var status: Status
    public var more: Bool
    public var held: Int
    public var counts: ListCounts
    public var selection: ListSelection
    public var taste: TasteNote
    public var slow: Reading?
    public var moreToRead: Int
    /// The download: how many have landed, while it runs; `total` how many the night counted public (0 when it did not say).
    public var reading: Int?
    public var total: Int
    /// Spec 033: the fan's scenes over the list; nil, none drawn.
    public var scenes: SceneUi?
    /// Spec 036: Albums start on.
    public var start: StartUi?
    public init(name: String, username: String, imageId: Int64, rows: [CollectionRow], status: Status, more: Bool, held: Int? = nil, counts: ListCounts = ListCounts(albums: 0, purchasable: 0, notOwned: 0, unheard: 0),
                selection: ListSelection = ListSelection(), taste: TasteNote = TasteNote(), slow: Reading? = nil, moreToRead: Int = 0, reading: Int? = nil, total: Int = 0, scenes: SceneUi? = nil, start: StartUi? = nil) {
        self.name = name; self.username = username; self.imageId = imageId; self.rows = rows; self.status = status; self.more = more; self.held = held ?? rows.count
        self.counts = counts; self.selection = selection; self.taste = taste; self.slow = slow; self.moreToRead = moreToRead; self.reading = reading; self.total = total; self.scenes = scenes; self.start = start
    }
}

/// Spec 030 AC-6: how many fans to follow are left, or why there are none.
public struct FansCard: Sendable, Equatable, Hashable {
    public var line: String
    public var covers: [String?]
    public init(line: String, covers: [String?] = []) { self.line = line; self.covers = covers }
}

/// Home's first row: this week's hearted and bought, and albums heard in each of the last fourteen weeks (the last is this week), with the weeks that start a month.
public struct WeekStats: Sendable, Equatable {
    public var hearted: Int, bought: Int
    public var perWeek: [Int]
    public var months: [(Int, String)]
    public init(hearted: Int, bought: Int, perWeek: [Int], months: [(Int, String)]) { self.hearted = hearted; self.bought = bought; self.perWeek = perWeek; self.months = months }
    public static func == (a: WeekStats, b: WeekStats) -> Bool {
        a.hearted == b.hearted && a.bought == b.bought && a.perWeek == b.perWeek && a.months.elementsEqual(b.months) { $0 == $1 }
    }
}

/// Spec 021 item 1: the server's nightly list on Home. `note`: the list's age or why there is none. `count`: how many albums
/// are unheard, or the screen's own result line while a filter is on, since the button plays what the screen shows.
public struct ForYouCard: Sendable, Equatable, Hashable {
    public var note: String?, count: String?
    public var covers: [String?]
    public var canPlay: Bool
    public init(note: String?, count: String?, covers: [String?], canPlay: Bool) { self.note = note; self.count = count; self.covers = covers; self.canPlay = canPlay }
}

public struct HomeState: Sendable, Equatable {
    public var feedAge: String
    public var unheard: Int
    public var covers: [String?]
    public var owned: Int, wished: Int, following: Int, playlists: Int
    /// Spec 021: the For you card, or nil while the phone is not connected to the server.
    public var forYou: ForYouCard?
    /// Spec 027 AC-11: how many Like this links the phone holds; the row is drawn from one up, and never without a token.
    public var recent: Int
    /// Direction C (design/decisions.md 2026-12-05): the week line, and how many albums History holds.
    public var week: WeekStats?
    public var heardTotal: Int
    /// Spec 030 AC-6: the Fans to follow card beside Radio.
    public var fans: FansCard?
    /// Spec 032 AC-1: Radio opens while the phone is connected to the server.
    public var radio: Bool
    /// Spec 034 AC-8: a radio is on the player.
    public var radioOn: Bool
    public init(feedAge: String, unheard: Int, covers: [String?], owned: Int, wished: Int, following: Int = 0, playlists: Int = 0, forYou: ForYouCard? = nil, recent: Int = 0,
                week: WeekStats? = nil, heardTotal: Int = 0, fans: FansCard? = nil, radio: Bool = false, radioOn: Bool = false) {
        self.feedAge = feedAge; self.unheard = unheard; self.covers = covers; self.owned = owned; self.wished = wished; self.following = following; self.playlists = playlists
        self.forYou = forYou; self.recent = recent; self.week = week; self.heardTotal = heardTotal; self.fans = fans; self.radio = radio; self.radioOn = radioOn
    }
}

public struct AlbumState: Sendable, Equatable {
    public var release: Release?
    public var status: Status
    public var highlight: Int64
    public var playingTrack: Int64?, startingTrack: Int64?
    public init(release: Release?, status: Status, highlight: Int64, playingTrack: Int64?, startingTrack: Int64?) {
        self.release = release; self.status = status; self.highlight = highlight; self.playingTrack = playingTrack; self.startingTrack = startingTrack
    }
}

/// 006: the admin screen's Sync section. `line`: its one status line. `asking`: the token field shows (nothing connected, or a token to replace).
public struct SyncUi: Sendable, Equatable, Hashable {
    public var line: String
    public var connected: Bool, asking: Bool, hasServer: Bool
    /// 038 AC-24: "Use with my other devices".
    public var devices: Bool
    public init(line: String, connected: Bool, asking: Bool, hasServer: Bool = true, devices: Bool = false) { self.line = line; self.connected = connected; self.asking = asking; self.hasServer = hasServer; self.devices = devices }
}

public struct AdminState: Sendable, Equatable, Hashable {
    public var hour: Int, day: Int
    public var pausedUntil: Int64
    public var background: Bool
    public var version: String
    /// Spec 036 decision 6: one setting for every radio.
    public var radio: RadioStart
    public init(hour: Int, day: Int, pausedUntil: Int64, background: Bool, version: String, radio: RadioStart = .default) {
        self.hour = hour; self.day = day; self.pausedUntil = pausedUntil; self.background = background; self.version = version; self.radio = radio
    }
}
