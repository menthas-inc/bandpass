import Foundation

// Rows and value types of K/data/*. Never stored: cookies, crumbs, stream URLs, the password (SchemaTest).
// Entities keep their Kotlin field names, which are the SQLite column names BPData uses.

/// One entry per item, the desktop's rule: the same release in several stories is one row.
public struct FeedItem: Sendable, Equatable, Hashable {
    public var key: String
    public var type: String
    public var itemId: Int64, bandId: Int64, albumId: Int64
    public var title: String, artist: String
    public var artId: Int64, featuredTrackId: Int64
    public var price: Double
    public var currency: String
    public var purchasable: Bool, preorder: Bool
    public var supporters: Int, streamableTracks: Int
    public var newestStoryDate: Int64
    /// Story kinds seen for this item, comma-separated (nr, np, fp).
    public var kinds: String
    /// Fan ids of the buyers shown on its stories, newest first, comma-separated.
    public var fans: String
    /// Photo id per shown buyer, "fanId:imageId" comma-separated, at most six.
    public var thumbs: String
    /// Whether the release and buyers calls for this item are done (or given up after three tries).
    public var enriched: Bool
    public var attempts: Int
    /// v2: fan ids of the stories' own buyers (Who bought), unlike `fans`, which also holds the shown supporters.
    public var storyFans: String
    public init(key: String, type: String, itemId: Int64, bandId: Int64, albumId: Int64, title: String, artist: String, artId: Int64, featuredTrackId: Int64,
                price: Double, currency: String, purchasable: Bool, preorder: Bool, supporters: Int, streamableTracks: Int, newestStoryDate: Int64,
                kinds: String, fans: String, thumbs: String, enriched: Bool = false, attempts: Int = 0, storyFans: String = "") {
        self.key = key; self.type = type; self.itemId = itemId; self.bandId = bandId; self.albumId = albumId; self.title = title; self.artist = artist
        self.artId = artId; self.featuredTrackId = featuredTrackId; self.price = price; self.currency = currency; self.purchasable = purchasable; self.preorder = preorder
        self.supporters = supporters; self.streamableTracks = streamableTracks; self.newestStoryDate = newestStoryDate; self.kinds = kinds; self.fans = fans
        self.thumbs = thumbs; self.enriched = enriched; self.attempts = attempts; self.storyFans = storyFans
    }
}

/// v2: a fan's name and photo, from the feed's `fan_info`, for Who bought. Public profile data, never logged.
public struct Fan: Sendable, Equatable, Hashable {
    public var fanId: Int64
    public var name: String
    public var imageId: Int64
    public init(fanId: Int64, name: String, imageId: Int64) { self.fanId = fanId; self.name = name; self.imageId = imageId }
}

/// v2: one owned or wished item (feature spec item 10), in Bandcamp's own order by `position`, newest at 0.
public struct CollectionRow: Sendable, Equatable, Hashable, Rankable {
    public var list: String
    public var key: String
    public var type: String
    public var itemId: Int64, bandId: Int64, albumId: Int64, artId: Int64, featuredTrackId: Int64
    public var title: String, artist: String
    public var supporters: Int
    public var purchasable: Bool, preorder: Bool
    public var trackCount: Int
    public var price: Double
    public var currency: String
    public var added: Int64, position: Int64, fetchedAt: Int64
    /// v4: Album, Track, Subscription, Package; empty until the list is read again.
    public var kind: String
    /// v10: private or hidden on the fan's page (the person, 2026-12-05); false until the list is read again.
    public var hidden: Bool
    public init(list: String, key: String, type: String, itemId: Int64, bandId: Int64, albumId: Int64, artId: Int64, featuredTrackId: Int64, title: String, artist: String,
                supporters: Int, purchasable: Bool, preorder: Bool, trackCount: Int, price: Double, currency: String, added: Int64, position: Int64, fetchedAt: Int64,
                kind: String = "", hidden: Bool = false) {
        self.list = list; self.key = key; self.type = type; self.itemId = itemId; self.bandId = bandId; self.albumId = albumId; self.artId = artId
        self.featuredTrackId = featuredTrackId; self.title = title; self.artist = artist; self.supporters = supporters; self.purchasable = purchasable
        self.preorder = preorder; self.trackCount = trackCount; self.price = price; self.currency = currency; self.added = added; self.position = position
        self.fetchedAt = fetchedAt; self.kind = kind; self.hidden = hidden
    }
}

/// v2: how far a list has been read: `complete` once a first read reached the end; a Stop leaves it false. v9: `wholeAt`, when a read last took the whole list.
public struct CollectionRead: Sendable, Equatable, Hashable {
    public var list: String
    public var complete: Bool
    public var readAt: Int64
    public var wholeAt: Int64
    /// v12: a whole read cut short goes on from here: the next page's cursor, when it started, and how many it had read.
    public var cursor: String?
    public var wholeStart: Int64
    public var done: Int
    public init(list: String, complete: Bool, readAt: Int64, wholeAt: Int64 = 0, cursor: String? = nil, wholeStart: Int64 = 0, done: Int = 0) {
        self.list = list; self.complete = complete; self.readAt = readAt; self.wholeAt = wholeAt; self.cursor = cursor; self.wholeStart = wholeStart; self.done = done
    }
}

/// v2: a band or label the person follows, in follow order by `position`, newest follow at 0.
public struct FollowedBandRow: Sendable, Equatable, Hashable {
    public var bandId: Int64
    public var name: String
    public var imageId: Int64, followedAt: Int64
    public var position: Int
    public init(bandId: Int64, name: String, imageId: Int64, followedAt: Int64, position: Int) {
        self.bandId = bandId; self.name = name; self.imageId = imageId; self.followedAt = followedAt; self.position = position
    }
}

/// v2: a band's or label's page as `Bands` projects it, as JSON, with when it was read.
public struct BandRow: Sendable, Equatable, Hashable {
    public var bandId: Int64
    public var projection: String
    public var fetchedAt: Int64
    public init(bandId: Int64, projection: String, fetchedAt: Int64) { self.bandId = bandId; self.projection = projection; self.fetchedAt = fetchedAt }
}

/// v3: a playlist of Bandpass's own (feature spec item 15). `rank` is set on the three the person pinned by dragging (AC-28).
public struct Playlist: Sendable, Equatable, Hashable {
    // A UUID and `updatedAt`, so a later sync with the extension can match and merge (the person, 2026-11-02).
    public var id: String
    public var name: String
    public var createdAt: Int64, updatedAt: Int64, lastAddedAt: Int64
    public var rank: Int?
    /// v5 (006 AC-27): a deleted playlist is kept as a mark, so the sync can tell the other devices. No query but the sync's reads it.
    public var deleted: Bool
    public init(id: String, name: String, createdAt: Int64, updatedAt: Int64, lastAddedAt: Int64, rank: Int? = nil, deleted: Bool = false) {
        self.id = id; self.name = name; self.createdAt = createdAt; self.updatedAt = updatedAt; self.lastAddedAt = lastAddedAt; self.rank = rank; self.deleted = deleted
    }
}

/// v3: one track in a playlist, once each, with the words and art id that draw it offline. Never a URL.
public struct PlaylistTrack: Sendable, Equatable, Hashable {
    public var playlistId: String
    public var trackId: Int64, bandId: Int64
    public var type: String
    public var tralbumId: Int64
    public var title: String, artist: String, album: String
    public var artId: Int64
    public var position: Int
    public var addedAt: Int64
    /// v5 (006 AC-27): a track taken out is kept as a mark. `changedAt`: when the row last changed on this phone, 0 for a row as the server sent it.
    public var removed: Bool
    public var changedAt: Int64
    public init(playlistId: String, trackId: Int64, bandId: Int64, type: String, tralbumId: Int64, title: String, artist: String, album: String, artId: Int64,
                position: Int, addedAt: Int64, removed: Bool = false, changedAt: Int64 = 0) {
        self.playlistId = playlistId; self.trackId = trackId; self.bandId = bandId; self.type = type; self.tralbumId = tralbumId; self.title = title; self.artist = artist
        self.album = album; self.artId = artId; self.position = position; self.addedAt = addedAt; self.removed = removed; self.changedAt = changedAt
    }
}

/// A playlist with its track count, as the lists draw it.
public struct PlaylistSummary: Sendable, Equatable, Hashable {
    public var id: String
    public var name: String
    public var count: Int
    public var lastAddedAt: Int64, createdAt: Int64
    public var rank: Int?
    public init(id: String, name: String, count: Int, lastAddedAt: Int64, createdAt: Int64, rank: Int?) {
        self.id = id; self.name = name; self.count = count; self.lastAddedAt = lastAddedAt; self.createdAt = createdAt; self.rank = rank
    }
}

/// How many of some tracks a playlist holds: the sheet's filled state.
public struct Holding: Sendable, Equatable, Hashable {
    public var playlistId: String
    public var n: Int
    public init(playlistId: String, n: Int) { self.playlistId = playlistId; self.n = n }
}

public struct FeedStory: Sendable, Equatable, Hashable {
    public var storyKey: String, itemKey: String
    public var date: Int64
    public init(storyKey: String, itemKey: String, date: Int64) { self.storyKey = storyKey; self.itemKey = itemKey; self.date = date }
}

/// A contiguous run of the feed that is held; the gap between two runs is what "Load" fills.
public struct FeedRun: Sendable, Equatable, Hashable {
    /// 0 until stored (autogenerated).
    public var id: Int64
    public var newest: Int64, oldest: Int64
    public init(id: Int64 = 0, newest: Int64, oldest: Int64) { self.id = id; self.newest = newest; self.oldest = oldest }
}

/// A release's projection (no URL), as JSON, with when it was read.
public struct ReleaseRow: Sendable, Equatable, Hashable {
    public var key: String
    public var projection: String
    public var fetchedAt: Int64
    public init(key: String, projection: String, fetchedAt: Int64) { self.key = key; self.projection = projection; self.fetchedAt = fetchedAt }
}

public struct BuyersRow: Sendable, Equatable, Hashable {
    public var key: String
    public var fanIds: String
    public var complete: Bool
    public var fetchedAt: Int64
    public init(key: String, fanIds: String, complete: Bool, fetchedAt: Int64) { self.key = key; self.fanIds = fanIds; self.complete = complete; self.fetchedAt = fetchedAt }
}

/// History: a heard album and the words the phone holds for it; null where nothing here names it.
public struct HistoryRow: Sendable, Equatable, Hashable {
    public var key: String
    public var at: Int64
    public var title: String?, artist: String?
    public var artId: Int64?, bandId: Int64?
    public init(key: String, at: Int64, title: String?, artist: String?, artId: Int64?, bandId: Int64?) {
        self.key = key; self.at = at; self.title = title; self.artist = artist; self.artId = artId; self.bandId = bandId
    }
}

public struct Heard: Sendable, Equatable, Hashable {
    public var key: String
    public var at: Int64
    public init(key: String, at: Int64) { self.key = key; self.at = at }
}

/// v5 (006 AC-30): one play that crossed the heard mark, written when it ends. Sent to the server, never fetched. Ids and numbers only.
public struct Listen: Sendable, Equatable, Hashable {
    public var key: String
    public var at: Int64
    public var seconds: Int
    public var outcome: String
    /// v6 (021): the list the play was started from, as its short code; nil for every other play.
    public var origin: String?
    /// v7 (the shared play contract): the album as `a{id}`, and the track's length in whole seconds; nil when not known, and on every play logged before v7.
    public var album: String?
    public var duration: Int?
    /// v2 here, Android's v15 (036 AC-12): how the track was chosen, one of five words; nil for a track chosen by hand and every play before.
    public var how: String?
    public init(key: String, at: Int64, seconds: Int, outcome: String, origin: String? = nil, album: String? = nil, duration: Int? = nil, how: String? = nil) {
        self.key = key; self.at = at; self.seconds = seconds; self.outcome = outcome; self.origin = origin; self.album = album; self.duration = duration; self.how = how
    }
}

/// v7: a wishlist add made here, kept until the server's action log took it. Ids and a time only.
public struct QueuedAction: Sendable, Equatable, Hashable {
    public var key: String, kind: String
    public var at: Int64
    public init(key: String, kind: String, at: Int64) { self.key = key; self.kind = kind; self.at = at }
}

/// v14 (034 AC-7): a track that does not belong in the radio it played from, kept until the server took it. `name`: the radio's, as it was; `reason`: the person's words, if any.
public struct QueuedMisfit: Sendable, Equatable, Hashable {
    public var scene: Int64
    public var name: String, key: String
    public var track: Int64, at: Int64
    public var reason: String?
    public init(scene: Int64, name: String, key: String, track: Int64, at: Int64, reason: String? = nil) {
        self.scene = scene; self.name = name; self.key = key; self.track = track; self.at = at; self.reason = reason
    }
}

public struct Plays: Sendable, Equatable, Hashable {
    public var trackId: Int64
    public var count: Int
    public init(trackId: Int64, count: Int) { self.trackId = trackId; self.count = count }
}

/// The queue as JSON of track refs (ids only), its index and position. One row.
public struct QueueRow: Sendable, Equatable, Hashable {
    public var id: Int
    public var state: String
    public init(id: Int = 0, state: String) { self.id = id; self.state = state }
}

/// The person's own collection keys from the summary: owned or wished. Replaced whole on each summary read.
public struct Mine: Sendable, Equatable, Hashable {
    public var key: String
    public var owned: Bool
    /// v6 (021): the item's band, from the summary, for New to me; 0 when the summary gave none, and until the next refresh.
    public var bandId: Int64
    public init(key: String, owned: Bool, bandId: Int64 = 0) { self.key = key; self.owned = owned; self.bandId = bandId }
}

/// v6 (021): one album of a list of recommendations with the words that draw it, in the list's order by `rank`. The server's
/// nightly list is kept here as last fetched; 0 and "" stand for what the list did not hold. Never a URL.
/// 025 AC-18: a row with no album is a track sold on its own, and its `trackId` is the item itself.
public struct RecRow: Sendable, Equatable, Hashable {
    public var rank: Int
    public var albumId: Int64, bandId: Int64
    public var title: String, artist: String
    public var artId: Int64, trackId: Int64
    public var reason: String
    public var isNew: Bool
    public init(rank: Int, albumId: Int64, bandId: Int64, title: String, artist: String, artId: Int64, trackId: Int64, reason: String, isNew: Bool) {
        self.rank = rank; self.albumId = albumId; self.bandId = bandId; self.title = title; self.artist = artist; self.artId = artId; self.trackId = trackId; self.reason = reason; self.isNew = isNew
    }
    public var type: String { albumId > 0 ? "a" : "t" }
    public var itemId: Int64 { albumId > 0 ? albumId : trackId }
    public var key: String { "\(type)\(itemId)" }
    /// A row needs its title, its band and its lead track (021 feature spec item 4).
    public var drawable: Bool { !title.isEmpty && bandId > 0 && trackId > 0 }
}

/// v6 (021): Not for me, the set and what the server has seen of it in one table, so they are lost together. `mine`: the
/// entry is in this phone's set. `seen`: the server's set held it at its last answer. A removal is a row with seen and not
/// mine, which only a restore or a Clear makes. `kind`: item or fan; fans are kept and synced, never drawn.
public struct Negative: Sendable, Equatable, Hashable {
    public var kind: String, id: String
    public var mine: Bool, seen: Bool
    public init(kind: String, id: String, mine: Bool, seen: Bool) { self.kind = kind; self.id = id; self.mine = mine; self.seen = seen }
}

/// v8 (027): one of the last twenty Like this requests made on this phone: what was asked by, and the words that name it.
/// Never a result: a list is asked for again each time. `seeds`: the item keys asked by, comma-separated. `kind`: `b` for an
/// artist or a label, whose own id is `bandId` (0 for a release); for a release, what the server said it answered for, `a`
/// an album or `t` a track, and empty until it said. `title` is empty until an answer named the seed; such a record is an
/// address and is not listed.
public struct LikeLink: Sendable, Equatable, Hashable {
    public var id: String, seeds: String, kind: String
    public var bandId: Int64
    public var title: String, artist: String
    public var at: Int64
    public init(id: String, seeds: String, kind: String, bandId: Int64, title: String, artist: String, at: Int64) {
        self.id = id; self.seeds = seeds; self.kind = kind; self.bandId = bandId; self.title = title; self.artist = artist; self.at = at
    }
}

/// Spec 034 AC-1: how often a radio was started on this phone, and when last. It stays on the phone.
public struct ScenePlay: Sendable, Equatable, Hashable {
    public var sceneId: Int64
    public var plays: Int
    public var lastAt: Int64
    public init(sceneId: Int64, plays: Int, lastAt: Int64) { self.sceneId = sceneId; self.plays = plays; self.lastAt = lastAt }
}

public struct PacingRow: Sendable, Equatable, Hashable {
    public var id: Int
    public var hourKey: Int64
    public var hourCount: Int
    public var dayKey: Int64
    public var dayCount: Int
    public var pausedUntil: Int64
    public var limited: Bool
    public init(id: Int = 0, hourKey: Int64, hourCount: Int, dayKey: Int64, dayCount: Int, pausedUntil: Int64, limited: Bool = false) {
        self.id = id; self.hourKey = hourKey; self.hourCount = hourCount; self.dayKey = dayKey; self.dayCount = dayCount; self.pausedUntil = pausedUntil; self.limited = limited
    }
}

// MARK: - Other value types in K/data/*

/// What an artist or label page has to draw: the page held (maybe stale), and why it could not be read again.
public struct BandRead: Sendable, Equatable {
    public var band: Band?
    public var failure: Failure?
    public init(band: Band?, failure: Failure?) { self.band = band; self.failure = failure }
}

public struct RefreshResult: Sendable, Equatable {
    public var failure: Failure?
    public var added: Int
    public var busy: Bool
    public init(failure: Failure? = nil, added: Int = 0, busy: Bool = false) { self.failure = failure; self.added = added; self.busy = busy }
}

public enum FollowOrder: Sendable, Equatable, Hashable, CaseIterable {
    case name, followed, release
    public var label: String { switch self { case .name: return "Name"; case .followed: return "Followed most recently"; case .release: return "Most recent release" } }
}

/// "Reading 300 of 1,646": a list's first read, or a slow order's reads.
public struct Reading: Sendable, Equatable, Hashable {
    public var done: Int
    public var of: Int
    public init(done: Int, of: Int) { self.done = done; self.of = of }
}

/// How a slow order's press ended: a refusal or nil, and how many items it left unread past its 800.
public struct SlowRead: Sendable, Equatable {
    public var failure: Failure?
    public var left: Int
    public init(failure: Failure?, left: Int) { self.failure = failure; self.left = left }
}

/// The background switch (feature spec item 20). `refreshedAt`: the last refresh that landed, in ms; what "Updated 12 min ago" reads (AC-7).
public struct Prefs: Sendable, Equatable, Hashable {
    public var background: Bool
    public var refreshedAt: Int64
    public init(background: Bool = true, refreshedAt: Int64 = 0) { self.background = background; self.refreshedAt = refreshedAt }
}

/// What became of a hide: done, refused because the set is full, or refused because the set on this phone is another fan's.
public enum Hid: Sendable, Equatable, Hashable { case done, full, notYours }
