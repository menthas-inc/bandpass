import Foundation

// Value types of K/play/*. PlayRules (with its OnError), Tracks, Library (with Release, Sources, CarPlay, ControllerGate), Resolver
// and its errors, NowPlaying's commands and PlaybackService are BPLogic's or BPPlay's.

/// A playable track by ids, plus the words the notification shows. Never a URL (AC-2).
public struct TrackRef: Sendable, Equatable, Hashable, Codable {
    public var bandId: Int64
    public var type: String
    public var tralbumId: Int64, trackId: Int64
    public var title: String, artist: String
    public var artId: Int64
    public var album: String
    /// Played as its release's featured track (a feed or list row, Play all), not chosen from inside the album.
    public var lead: Bool
    /// The album a track release belongs to; 0 for a single, or when not known.
    public var albumId: Int64
    /// Added to the queue by hand: later adds go behind it.
    public var queued: Bool
    /// Spec 021: the list this play was started from, as its short code (`Origins`); empty for every other play.
    public var origin: String
    /// Spec 034 AC-7: the radio this track plays from, by the atlas's id (they start at 0; -1 for none) and its name then: a rebuilt atlas gives the id to another.
    public var scene: Int64
    public var sceneName: String
    /// Spec 036: the track a lead starts on beside the featured one in `trackId`: a track id, `first` for the first that streams, 0 for none. Tried at the play's own read; never a reason to skip.
    public var pick: Int64
    /// Spec 036 AC-12: how the track was chosen, one of `pickWords`; empty for a track chosen by hand. The player says what was really served.
    public var how: String
    /// Spec 037: queued by someone with no login; nothing is written of its play while there is none (AC-4).
    public var guest: Bool

    /// `pick` for the first track that streams.
    public static let first: Int64 = -1
    /// AC-12: the five words of a play, and the radio's second method.
    public static let pickWords: Set<String> = ["fit", "taste", "bought", "featured", "first", "close"]

    public init(bandId: Int64, type: String, tralbumId: Int64, trackId: Int64, title: String = "", artist: String = "", artId: Int64 = 0, album: String = "",
                lead: Bool = false, albumId: Int64 = 0, queued: Bool = false, origin: String = "", scene: Int64 = -1, sceneName: String = "", pick: Int64 = 0, how: String = "", guest: Bool = false) {
        self.bandId = bandId; self.type = type; self.tralbumId = tralbumId; self.trackId = trackId; self.title = title; self.artist = artist; self.artId = artId
        self.album = album; self.lead = lead; self.albumId = albumId; self.queued = queued; self.origin = origin; self.scene = scene; self.sceneName = sceneName
        self.pick = pick; self.how = how; self.guest = guest
    }
    enum CodingKeys: String, CodingKey { case bandId, type, tralbumId, trackId, title, artist, artId, album, lead, albumId, queued, origin, scene, sceneName, pick, how, guest }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(bandId: try c.decode(Int64.self, forKey: .bandId), type: try c.decode(String.self, forKey: .type), tralbumId: try c.decode(Int64.self, forKey: .tralbumId),
                  trackId: try c.decode(Int64.self, forKey: .trackId), title: c.lenient(.title, ""), artist: c.lenient(.artist, ""), artId: c.lenient(.artId, 0),
                  album: c.lenient(.album, ""), lead: c.lenient(.lead, false), albumId: c.lenient(.albumId, 0), queued: c.lenient(.queued, false),
                  origin: c.lenient(.origin, ""), scene: c.lenient(.scene, -1), sceneName: c.lenient(.sceneName, ""), pick: c.lenient(.pick, 0), how: c.lenient(.how, ""), guest: c.lenient(.guest, false))
    }

    /// The radio that is playing while this track does: one added to the queue by hand only passes through.
    public var radio: Int64? { scene >= 0 && !queued ? scene : nil }
    /// The media item's URI; the resolver turns it into a stream at load time.
    public var uri: String { "bandpass://track/\(bandId)/\(type)/\(tralbumId)/\(trackId)" + (pick != 0 ? "?pick=\(pick)&how=\(how)" : "") }
    public var releaseKey: String { "\(type)\(tralbumId)" }

    /// `bandpass://track/<band>/<a|t>/<tralbum>/<track>`, or nil for anything else.
    public static func parse(_ uri: String) -> TrackRef? {
        let prefix = "bandpass://track/"
        guard uri.hasPrefix(prefix) else { return nil }
        let rest = uri.dropFirst(prefix.count).split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        let p = rest[0].split(separator: "/", omittingEmptySubsequences: false)
        guard p.count == 4, p[1] == "a" || p[1] == "t", let band = Int64(p[0]), let tralbum = Int64(p[2]), let track = Int64(p[3]) else { return nil }
        // A word that is not one of the six, or a pick that is not a track, is no pick.
        var query: [Substring: String] = [:]
        if rest.count > 1 { for kv in rest[1].split(separator: "&") { let b = kv.split(separator: "=", maxSplits: 1); if b.count == 2 { query[b[0]] = String(b[1]) } } }
        let pick = query["pick"].flatMap(Int64.init).flatMap { $0 == first || $0 > 0 ? $0 : nil } ?? 0
        let how = query["how"].flatMap { pickWords.contains($0) ? $0 : nil } ?? ""
        return TrackRef(bandId: band, type: String(p[1]), tralbumId: tralbum, trackId: track, pick: pick, how: how)
    }
    /// Bandcamp's image host by art id (the size suffix as the desktop uses it).
    public static func artUrl(_ artId: Int64, size: Int = 10) -> String? { artId > 0 ? "https://f4.bcbits.com/img/a\(artId)_\(size).jpg" : nil }
}

/// The lists a play can be logged as coming from. A code names the list, not the device: the extension uses the same ones (src/recommend/metrics.ts).
public enum Origins {
    /// Spec 026 AC-15: a play from a list in taste order says so, the list's own code with the spec's number.
    public static func taste(_ list: String) -> String { "\(list)@026" }
    /// The server's nightly list: the For you screen here, Local in the extension.
    public static let forYou = "local@1"
    public static let feed = "feed"
    /// A press on an album's screen, or on the album behind the player.
    public static let album = "album"
    public static let search = "search"
    public static let playlist = "playlist"
    /// Android Auto's library (CarPlay here).
    public static let car = "car"
    /// A band's or a label's page, as the web's "band".
    public static let band = "band"
    /// Owned.
    public static let collection = "collection"
    public static let wishlist = "wishlist"
    /// Spec 030: another fan's purchases, opened from Fans to follow.
    public static let fan = "fan@030"
    /// Spec 032: a scene's radio, from Radio or a scene's list.
    public static let scene = "scene@032"
}

/// AC-22: the queue, its source, where it was. Ids and words only. `encode`/`decode` as `Json.encodeToString`: a queue saved without a field still reads.
public struct SavedQueue: Sendable, Equatable, Hashable, Codable {
    public var source: String
    public var items: [TrackRef]
    public var index: Int
    public var positionMs: Int64
    public init(source: String, items: [TrackRef], index: Int, positionMs: Int64) { self.source = source; self.items = items; self.index = index; self.positionMs = positionMs }
    public func encode() -> String { (try? JSONEncoder().encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "" }
    public static func decode(_ s: String) -> SavedQueue? { s.data(using: .utf8).flatMap { try? JSONDecoder().decode(SavedQueue.self, from: $0) } }
}

/// Hearts.Item: the item a heart is pressed on.
public struct HeartItem: Sendable, Equatable, Hashable {
    public var key: String, type: String
    public var id: Int64, bandId: Int64
    public init(key: String, type: String, id: Int64, bandId: Int64) { self.key = key; self.type = type; self.id = id; self.bandId = bandId }
}

/// Hearts.State: one state for every surface that draws an item.
public enum HeartState: Sendable, Equatable, Hashable {
    case off, on
    case pending(on: Bool)
}

/// NowPlaying.Slot: one of the player's top playlists, for the car and the lock screen.
public struct NowPlayingSlot: Sendable, Equatable, Hashable {
    public var id: String, name: String
    public var holds: Bool
    public init(id: String, name: String, holds: Bool) { self.id = id; self.name = name; self.holds = holds }
}

// Resolver.kt's error values: BPPlay throws them, BPLogic's PlayRules.onError reads them (a Swift `Error` array stands for Kotlin's `List<Throwable>`).

public struct PlayLimitReached: Error, Sendable, Equatable, Hashable { public init() {} }
/// Calls are paused until `until` (0: not known), by `why`.
public struct CallsPaused: Error, Sendable, Equatable, Hashable {
    public var until: Int64
    public var why: Pause
    public init(until: Int64, why: Pause) { self.until = until; self.why = why }
}
/// No connection, or one too slow to answer: the queue waits for the network rather than skipping (the subway, 2026-12-13).
public struct Offline: Error, Sendable, Equatable, Hashable { public init() {} }
