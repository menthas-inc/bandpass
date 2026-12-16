import Foundation
import BPModel

/// Home's week line and History's rows (the queries of K/data/Db.kt, over what the phone holds). Albums only: a track sold on its own is heard under a `t` key, so it is not counted.
public enum HomeStats {
    /// When each album was first heard, from `after` on.
    public static func heardAlbumTimes(_ heard: [Heard], after: Int64) -> [Int64] { heard.filter { $0.key.hasPrefix("a") && $0.at >= after }.map(\.at) }
    public static func heardAlbumCount(_ heard: [Heard]) -> Int { heard.filter { $0.key.hasPrefix("a") }.count }

    /// Wished since `afterS` by Bandcamp's own date, for what is still wished; and, once the list was read, what is wished and not in it yet, since that was wished after the read.
    // shortcut: a wish made before this week but after an older read counts as this week's; opening Wishlist reads it and fixes it.
    public static func heartedSince(_ rows: [CollectionRow], _ mine: [Mine], reads: [CollectionRead], afterS: Int64) -> Int {
        let wished = Set(mine.filter { !$0.owned }.map(\.key))
        let listed = rows.filter { $0.list == "wishlist" }
        var n = listed.filter { $0.added >= afterS && wished.contains($0.key) }.count
        if reads.contains(where: { $0.list == "wishlist" && $0.readAt > 0 }) {
            let inList = Set(listed.map(\.key))
            n += wished.filter { !inList.contains($0) }.count
        }
        return n
    }

    /// Bought since `afterS` by Bandcamp's own date, as of the last read of Owned. Hidden and private items are never in the list, so the summary adds nothing.
    public static func boughtSince(_ rows: [CollectionRow], _ mine: [Mine], afterS: Int64) -> Int {
        let owned = Set(mine.filter(\.owned).map(\.key))
        return rows.filter { $0.list == "owned" && $0.added >= afterS && owned.contains($0.key) }.count
    }

    /// Every heard album, newest first, named by the feed, the collection or For you, whichever holds it.
    public static func history(heard: [Heard], feed: [FeedItem], collection: [CollectionRow], recs: [RecRow]) -> [HistoryRow] {
        var f: [String: FeedItem] = [:], c: [String: CollectionRow] = [:], r: [String: RecRow] = [:]
        for i in feed { f[i.key] = i }
        for i in collection where c[i.key] == nil { c[i.key] = i }
        for i in recs where i.albumId > 0 && r["a\(i.albumId)"] == nil { r["a\(i.albumId)"] = i }
        return heard.enumerated().filter { $0.element.key.hasPrefix("a") }
            .sorted { $0.element.at != $1.element.at ? $0.element.at > $1.element.at : $0.offset < $1.offset }.map(\.element)
            .map { h in
                let a = f[h.key], b = c[h.key], d = r[h.key]
                return HistoryRow(key: h.key, at: h.at, title: a?.title ?? b?.title ?? d?.title, artist: a?.artist ?? b?.artist ?? d?.artist,
                                  artId: a?.artId ?? b?.artId ?? d?.artId, bandId: a?.bandId ?? b?.bandId ?? d?.bandId)
            }
    }

    /// The week line: hearted and bought this week, and albums heard in each of the last fourteen weeks.
    public static func week(heardTimes: [Int64], hearted: Int, bought: Int, starts: [Int64], zone: TimeZone = .current, locale: Locale = .current) -> WeekStats {
        WeekStats(hearted: hearted, bought: bought, perWeek: Weeks.counts(heardTimes, starts), months: Weeks.months(starts, zone: zone, locale: locale))
    }
}
