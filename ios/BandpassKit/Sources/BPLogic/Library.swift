import Foundation
import BPModel

/// What the car's tree and a controller's request carry, where Android has a Media3 MediaItem: ids, words, art, whether it opens or plays,
/// and the track it names (K/play/PlaybackService.itemOf and refOf).
public struct CarNode: Sendable, Equatable, Hashable {
    public var id: String
    public var title: String?, subtitle: String?
    public var artId: Int64
    public var browsable: Bool, playable: Bool
    public var ref: TrackRef?
    /// A voice request's words: the controller asked for a search, with no id.
    public var searchQuery: String?
    public init(id: String, title: String? = nil, subtitle: String? = nil, artId: Int64 = 0, browsable: Bool = false, playable: Bool = false, ref: TrackRef? = nil, searchQuery: String? = nil) {
        self.id = id; self.title = title; self.subtitle = subtitle; self.artId = artId; self.browsable = browsable; self.playable = playable; self.ref = ref; self.searchQuery = searchQuery
    }
    /// A track as a node: its URI as the id, its words, its cover.
    public static func of(_ ref: TrackRef) -> CarNode { CarNode(id: ref.uri, title: ref.title, subtitle: ref.artist, artId: ref.artId, playable: true, ref: ref) }
    public var artUrl: String? { TrackRef.artUrl(artId) }
}

/// The car's browse tree (feature spec item 19, AC-31): Playlists, Feed, Wishlist, Owned; each opens to releases or
/// playlists, then tracks; at most a hundred items a level. A track's id names the level it came from, so a press on it
/// queues its siblings from there with their words.
public actor Library {
    public struct Release: Sendable, Equatable, Hashable {
        public var type: String
        public var id: Int64, bandId: Int64
        public var title: String, artist: String
        public var artId: Int64
        public var lead: Int64
        public init(type: String, id: Int64, bandId: Int64, title: String, artist: String, artId: Int64, lead: Int64 = 0) {
            self.type = type; self.id = id; self.bandId = bandId; self.title = title; self.artist = artist; self.artId = artId; self.lead = lead
        }
    }

    /// Where the items come from: the phone's own stores, and the release and search calls at the press pace.
    public protocol Sources: Sendable {
        func playlists() async -> [PlaylistSummary]
        func playlistTracks(_ id: String) async -> [TrackRef]
        /// The feed in the order, range and filters chosen on the phone.
        func feed(_ order: Order?) async -> [Release]
        func owned() async -> [Release]
        func wishlist() async -> [Release]
        func releaseTracks(type: String, id: Int64, bandId: Int64) async -> [TrackRef]?
        /// Best match first.
        func search(_ query: String) async -> [TrackRef]
        /// Whether Owned or Wishlist is being read for the car right now.
        func reading(_ tab: String) -> Bool
    }

    public static let root = "root"
    public static let level = 100
    private static let empty = "Nothing here yet."
    private static let orders: [(Order, String)] = [(.following, "By fans you follow"), (.supporters, "By supporters"), (.released, "By release date"), (.random, "Random")]
    private static let tabs = [("playlists", "Playlists"), ("feed", "Feed"), ("wishlist", "Wishlist"), ("owned", "Owned")]

    private let sources: any Sources
    /// Search results have no level to come back to; their words are kept here for the press that follows (the newest 200).
    private var served: [String: CarNode] = [:]
    private var servedOrder: [String] = []
    private var lastSearch: (String, [CarNode])?

    public init(_ sources: any Sources) { self.sources = sources }

    /// The levels that show these playlists, with their sizes.
    public static func changed(_ lists: [PlaylistSummary]) -> [(String, Int)] { [("playlists", lists.count)] + lists.map { ("playlist:\($0.id)", $0.count) } }

    public func children(_ parent: String, page: Int, pageSize: Int) async -> [CarNode] { await childrenOrNull(parent, page: page, pageSize: pageSize) ?? [] }

    /// Nil when a release could not be read (paused, refused, offline, changed), so the car can say so instead of showing it empty.
    public func childrenOrNull(_ parent: String, page: Int, pageSize: Int) async -> [CarNode]? {
        guard let all = await levelOf(parent).map({ Array($0.prefix(Self.level)) }) else { return nil }
        if pageSize <= 0 || page < 0 { return [] }
        // Two large ints overflow to a negative drop (security review).
        let (p, over) = page.multipliedReportingOverflow(by: pageSize)
        let skip = over ? Int.max : min(p, all.count)
        return Array(all.dropFirst(skip).prefix(pageSize))
    }

    private func levelOf(_ parent: String) async -> [CarNode]? {
        if parent == Self.root { return Self.tabs.map { folder($0.0, $0.1) } }
        if parent == "playlists" {
            let all = await sources.playlists().map { folder("playlist:\($0.id)", $0.name, $0.count == 1 ? "1 track" : "\($0.count) tracks") }
            return all.isEmpty ? [note("No playlists yet. Make one on your phone.")] : all
        }
        // The car has no sort control: the other orders sit above the feed, each a folder of the feed that way (the person, 2026-11-03).
        // A row that plays on a tap cannot open (Android Auto): the arrow opens a release, and playing has rows of its own (the person, 2026-11-03).
        if parent == "feed" { return [playAll(parent)] + Self.orders.map { folder("feed:\($0.0.rawValue)", $0.1) } + (await sources.feed(nil)).map { release($0, parent) } }
        if parent.hasPrefix("feed:") {
            guard let o = orderOf(parent) else { return [] }
            return [playAll(parent)] + (await sources.feed(o)).map { release($0, parent) }
        }
        // Owned and Wishlist are read when opened, in the car too (AC-16): while that runs, and if it finds nothing, the tab says so.
        if parent == "owned" || parent == "wishlist" {
            let rows = (parent == "owned" ? await sources.owned() : await sources.wishlist()).map { release($0, parent) }
            if !rows.isEmpty { return [playAll(parent)] + rows }
            return [note(sources.reading(parent) ? "Reading your \(parent == "owned" ? "collection" : "wishlist")…" : Self.empty)]
        }
        if parent.hasPrefix("playlist:") { return (await sources.playlistTracks(String(parent.dropFirst("playlist:".count)))).map { track($0, parent) } }
        if parent.hasPrefix("release:") {
            guard let (type, id, band) = releaseOf(parent) else { return [] }
            guard let refs = await sources.releaseTracks(type: type, id: id, bandId: band) else { return nil }
            return (parent.contains("|") ? [play("from:\(parent)", "Play from here")] : []) + refs.map { track($0, parent) }
        }
        return []
    }

    /// The queue a press on `mediaId` starts: its level from that track, or the track alone when it came from search.
    public func queueFor(_ mediaId: String) async -> ([CarNode], Int)? {
        // Play all and Play from here: lead tracks down a list, from its top or from a release, as the phone's row play does.
        if mediaId.hasPrefix("all|") || mediaId.hasPrefix("from:release:") {
            guard let list = await releasesOf(String(mediaId[(mediaId.lastIndex(of: "|").map { mediaId.index(after: $0) } ?? mediaId.startIndex)...])) else { return nil }
            var at = 0
            if !mediaId.hasPrefix("all|") {
                guard let (type, id, _) = releaseOf(String(mediaId.dropFirst("from:".count))), let i = list.firstIndex(where: { $0.type == type && $0.id == id }) else { return nil }
                at = i
            }
            let queue = list.dropFirst(at).filter { $0.lead > 0 }.prefix(Self.level).map {
                track(TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.id, trackId: $0.lead, title: $0.title, artist: $0.artist, artId: $0.artId, album: $0.title, lead: true), nil)
            }
            queue.forEach(remember)
            return queue.isEmpty ? nil : (Array(queue), 0)
        }
        if let parent = Self.parentOf(mediaId) {
            // Only the tracks: Play from here sits above an album's tracks and must not shift the start.
            let siblings = await children(parent, page: 0, pageSize: Self.level).filter { Self.trackRef(id: $0.id) != nil }
            if let at = siblings.firstIndex(where: { $0.id == mediaId }) { return (siblings, at) }
        }
        return served[mediaId].map { ([$0], 0) }
    }

    /// The player's source line for a queue started in the car.
    public func sourceOf(_ mediaId: String) async -> String {
        // A release's id is not a URL: its list follows the bar (seen failing on the head unit, 2026-11-03).
        let parent: String
        if !mediaId.contains("://") { parent = mediaId.contains("|") ? String(mediaId[mediaId.index(after: mediaId.lastIndex(of: "|")!)...]) : "" }
        else { let p = Self.parentOf(mediaId) ?? ""; parent = p.contains("|") ? String(p[p.index(after: p.lastIndex(of: "|")!)...]) : p }
        if parent == "feed" || parent.hasPrefix("feed:") { return "Playing from your feed" }
        if parent == "owned" { return "Playing from your collection" }
        if parent == "wishlist" { return "Playing from your wishlist" }
        if parent.hasPrefix("playlist:") {
            let id = String(parent.dropFirst("playlist:".count))
            return (await sources.playlists()).first { $0.id == id }.map { "Playing \($0.name)" } ?? "Playing a playlist"
        }
        return "Playing in the car"
    }

    /// The car asks for a count and then for pages of one query: one search call answers them all; under two characters, none (AC-15).
    public func search(_ query: String) async -> [CarNode] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if q.count < 2 { return [] }
        if let last = lastSearch, last.0 == q { return last.1 }
        // An empty answer is not kept: it may be a search lost to the connection (the audit, 2026-12-14).
        let nodes = (await sources.search(q)).prefix(Self.level).map { track($0, nil) }
        nodes.forEach(remember)
        if !nodes.isEmpty { lastSearch = (q, Array(nodes)) }
        return Array(nodes)
    }

    private func remember(_ n: CarNode) {
        if served[n.id] == nil { servedOrder.append(n.id) }
        served[n.id] = n
        while servedOrder.count > 200 { served[servedOrder.removeFirst()] = nil }
    }

    // MARK: Nodes

    private func folder(_ id: String, _ name: String, _ subtitle: String? = nil) -> CarNode { CarNode(id: id, title: name, subtitle: subtitle, browsable: true) }
    private func playAll(_ level: String) -> CarNode { play("all|\(level)", "Play all") }
    private func play(_ id: String, _ title: String) -> CarNode { CarNode(id: id, title: title, playable: true) }
    private func note(_ text: String) -> CarNode { CarNode(id: "note", title: text) }

    private func releasesOf(_ level: String) async -> [Release]? {
        if level == "feed" { return await sources.feed(nil) }
        if level.hasPrefix("feed:") { if let o = orderOf(level) { return await sources.feed(o) }; return nil }
        if level == "owned" { return await sources.owned() }
        if level == "wishlist" { return await sources.wishlist() }
        return nil
    }

    private func orderOf(_ level: String) -> Order? {
        let name = level.hasPrefix("feed:") ? String(level.dropFirst("feed:".count)) : level
        return Self.orders.first { $0.0.rawValue == name }?.0
    }

    /// Opens to Play from here and its tracks; the id names its list after the bar.
    private func release(_ r: Release, _ level: String) -> CarNode {
        CarNode(id: "release:\(r.type):\(r.id):\(r.bandId)|\(level)", title: r.title, subtitle: r.artist, artId: r.artId, browsable: true)
    }

    private func track(_ ref: TrackRef, _ parent: String?) -> CarNode {
        var r = ref; r.origin = Origins.car
        var n = CarNode.of(r)
        if let parent { n.id = "\(ref.uri)?in=\(Self.encode(parent))" }
        return n
    }

    private func releaseOf(_ id: String) -> (String, Int64, Int64)? {
        let p = id.split(separator: "|", maxSplits: 1, omittingEmptySubsequences: false)[0].split(separator: ":", omittingEmptySubsequences: false)
        guard p.count == 4, p[1] == "a" || p[1] == "t", let a = Int64(p[2]), let b = Int64(p[3]) else { return nil }
        return (String(p[1]), a, b)
    }

    // MARK: Ids

    /// Android's `Uri.encode`: letters, digits and `_-!.~'()*` stay, everything else is %XX.
    static func encode(_ s: String) -> String {
        var out = ""
        for b in s.utf8 {
            if (b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122) || "_-!.~'()*".utf8.contains(b) { out.unicodeScalars.append(Unicode.Scalar(b)) }
            else { out += String(format: "%%%02X", b) }
        }
        return out
    }

    /// The `in` of a tree track's id: the level it came from, or nil.
    public static func parentOf(_ id: String) -> String? {
        guard let q = id.firstIndex(of: "?") else { return nil }
        for part in id[id.index(after: q)...].split(separator: "&") where part.hasPrefix("in=") { return String(part.dropFirst(3)).removingPercentEncoding }
        return nil
    }
    public static func level(of id: String) -> String? { parentOf(id) }

    /// The track an id names, query or not (`TrackRef.parse` alone does not read past the track's own four parts).
    public static func trackRef(id: String) -> TrackRef? { TrackRef.parse(String(id.prefix { $0 != "?" })) }
}

/// What a controller's play request becomes (AC-3, AC-31).
public enum CarPlay: Sendable, Equatable {
    case refuse, resume
    case search(String)
    case expand(String)
    case asGiven

    public static func decide(lapsed: Bool, mayBrowse: Bool, _ items: [CarNode]) -> CarPlay {
        // AC-3: no new track starts while the session has lapsed.
        if lapsed { return .refuse }
        // A controller that may not browse never makes us search or read for it, whatever it asks (host-page review).
        if !mayBrowse { return .asGiven }
        guard items.count == 1, let one = items.first else { return .asGiven }
        if one.id.isEmpty, let query = one.searchQuery { return query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? .resume : .search(query) }
        // A press in the car's tree names one track and nothing else; the app always sends the words.
        if one.title == nil && !one.id.isEmpty { return .expand(one.id) }
        return .asGiven
    }
}

/// The now-playing actions of our own (AC-30, AC-31): the heart, then the top three playlists, numbered so they stay apart where a car shows icons only.
public enum NowPlaying {
    public static let playlist = "dev.bandpass.PLAYLIST_"
    public static let slots = 3

    public static func slotName(_ s: NowPlayingSlot) -> String { s.holds ? "In \(s.name)" : "Add to \(s.name)" }
    /// The slot a custom action names, or nil.
    public static func slotOf(_ action: String) -> Int? {
        guard action.hasPrefix(playlist), let n = Int(action.dropFirst(playlist.count)), (0..<slots).contains(n) else { return nil }
        return n
    }
    /// The slots a car or a lock screen shows: the first three.
    public static func visible(_ slots: [NowPlayingSlot]) -> [NowPlayingSlot] { Array(slots.prefix(Self.slots)) }
}
