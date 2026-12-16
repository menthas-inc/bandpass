import Foundation
import BPModel

/// K/ui/FeedModel.kt: the feed's lines and entries.
public enum FeedModel {
    public static func avatar(_ imageId: Int64) -> String? { imageId > 0 ? "https://f4.bcbits.com/img/\(zeroPadded(imageId))_42.jpg" : nil }

    /// A track on an album opens the album, the track highlighted.
    public static func albumRoute(_ i: FeedItem) -> String {
        i.type == "t" && i.albumId > 0 ? "album/a/\(i.albumId)/\(i.bandId)?track=\(i.itemId)" : "album/\(i.type)/\(i.itemId)/\(i.bandId)?track=\(i.featuredTrackId)"
    }

    public static func line(_ item: FeedItem, _ following: Set<Int64>) -> StoryLine {
        let fans = item.fans.split(separator: ",", omittingEmptySubsequences: false).compactMap { Int64($0) }
        let thumbs: [(Int64, Int64)] = item.thumbs.split(separator: ",", omittingEmptySubsequences: false).compactMap { t in
            let p = t.split(separator: ":", omittingEmptySubsequences: false)
            guard p.count == 2, let f = Int64(p[0]) else { return nil }
            return (f, Int64(p[1]) ?? 0)
        }
        // Followed fans first among the avatars, as the desktop's supporter row does.
        let ordered = (thumbs.filter { following.contains($0.0) } + thumbs.filter { !following.contains($0.0) }).compactMap { avatar($0.1) }.prefix(3)
        let kinds = item.kinds.split(separator: ",", omittingEmptySubsequences: false)
        return StoryLine(newRelease: kinds.contains("nr") && fans.isEmpty, avatars: Array(ordered), supporters: max(item.supporters, fans.count), youFollow: fans.filter { following.contains($0) }.count)
    }

    public static func view(_ items: [FeedItem], _ runs: [FeedRun], _ sel: Selection, _ facts: Facts) -> FeedView {
        let r = Ranking.rank(items, sel, facts)
        var entries: [FeedEntry] = []
        // A gap sits below every run but the oldest, and only where rows are in story order, newest first.
        var gaps: [FeedRun] = sel.order == .newest && !sel.reversed ? Array(runs.dropLast()) : []
        for i in r.items {
            while let g = gaps.first, i.newestStoryDate < g.oldest { entries.append(.gap(FeedEntry.Gap(run: gaps.removeFirst()))) }
            entries.append(.row(FeedEntry.Row(item: i, line: line(i, facts.followedFans), heard: Ranking.heard(i.key, i.albumId, facts.heard))))
        }
        return FeedView(entries: entries, shown: r.items.count, total: r.total, counts: r.counts, fans: r.fans, otherFans: r.otherFans, otherCount: r.otherCount)
    }

    // shortcut: decodes every held release for the release-date order; upgrade to a column if 20,000 rows make the order slow to show.
    public static func releaseDates(_ rows: [ReleaseRow]) -> [String: Int64] {
        var out: [String: Int64] = [:]
        for r in rows { if let rel = try? JSONDecoder().decode(Release.self, from: Data(r.projection.utf8)), rel.releaseDate > 0 { out[r.key] = rel.releaseDate } }
        return out
    }

    /// What the feed's line says once a refresh lands after it was said, the background job's included.
    public static func landed(_ status: Status) -> Status { status == .loading ? status : .ready }

    /// "Updated 12 min ago" (AC-7).
    public static func age(_ refreshedAt: Int64, _ now: Int64, refreshing: Bool = false) -> String {
        if refreshing { return "Refreshing…" }
        if refreshedAt <= 0 { return "Not updated yet" }
        let min = (now - refreshedAt) / 60_000
        if min < 1 { return "Updated just now" }
        if min < 60 { return "Updated \(min) min ago" }
        if min < 24 * 60 { return "Updated \(min / 60) h ago" }
        return "Updated \(min / (24 * 60)) d ago"
    }
}

/// An image id as Bandcamp's host writes it: ten digits.
func zeroPadded(_ id: Int64) -> String { let s = String(id); return String(repeating: "0", count: max(0, 10 - s.count)) + s }
