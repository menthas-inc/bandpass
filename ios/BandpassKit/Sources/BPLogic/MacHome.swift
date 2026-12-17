import BPModel
import Foundation

/// Home's shelves (039 AC-18): keys only, from what the pages behind them already hold, the person's own music first and what is new after.
public struct MacHome: Equatable, Sendable {
    public var again: [String] = [], never: [String] = [], year: [String] = [], fresh: [String] = [], crowd: [String] = []
    /// The two purchases the server's lists are asked by: the newest album and the third.
    public var seeds: [String] = []
    public init() {}
    public static let shelf = 30

    /// `owned` in purchase order, newest first; `heardAt` the history, newest first; `now` in seconds.
    public static func make(owned: [CollectionRow], feed: [FeedItem], heard: Set<String>, heardAt: [(key: String, at: Int64)], followed: Set<Int64>, now: Int64) -> MacHome {
        var h = MacHome()
        let when = Dictionary(heardAt.enumerated().map { ($1.key, $0) }, uniquingKeysWith: min), day: Int64 = 86_400
        // A track's play is kept under its album.
        h.again = owned.compactMap { r in (when[r.key] ?? when["a\(r.albumId)"]).map { ($0, r.key) } }.sorted { $0.0 < $1.0 }.prefix(shelf).map(\.1)
        h.never = CollectionShelves.make(owned, heard: heard).never
        h.year = owned.filter { abs(now - 365 * day - $0.added) <= 25 * day }.prefix(shelf).map(\.key)
        h.seeds = owned.lazy.filter { $0.type == "a" }.prefix(3).enumerated().filter { $0.offset != 1 }.map(\.element.key)
        let mine = Set(owned.map(\.key)), open = feed.filter { !mine.contains($0.key) && !$0.preorder }
        func new(_ i: FeedItem) -> Bool { i.kinds.split(separator: ",").contains("nr") }
        h.fresh = open.filter { new($0) && !Ranking.heard($0.key, $0.albumId, heard) }.sorted { $0.newestStoryDate > $1.newestStoryDate }.prefix(shelf).map(\.key)
        h.crowd = open.filter { !new($0) && $0.newestStoryDate > now - 14 * day }
            .map { i in (i, i.storyFans.split(separator: ",").count { Int64($0).map(followed.contains) ?? false }) }.filter { $0.1 > 0 }
            .sorted { ($0.1, $0.0.newestStoryDate) > ($1.1, $1.0.newestStoryDate) }.prefix(shelf).map(\.0.key)
        return h
    }
}
