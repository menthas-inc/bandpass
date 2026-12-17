import BPModel
import Foundation

/// What the Mac's Fans, one fan and Following pages group and count (039 AC-41).
public enum MacPeople {
    /// How many stories of the week before `now` each fan is a buyer of.
    public static func week(_ items: [FeedItem], now: Int64) -> [Int64: Int] {
        var out: [Int64: Int] = [:]
        for i in items where i.newestStoryDate > now - 7 * 86_400 { for f in i.storyFans.split(separator: ",").compactMap({ Int64($0) }) { out[f, default: 0] += 1 } }
        return out
    }

    /// Most stories first, then by name; a fan with none is last.
    public static func mostActive(_ ids: [Int64], week: [Int64: Int], name: (Int64) -> String) -> [Int64] {
        ids.sorted { a, b in
            let x = week[a] ?? 0, y = week[b] ?? 0
            return x != y ? x > y : name(a).localizedCaseInsensitiveCompare(name(b)) == .orderedAscending
        }
    }

    /// The bands a list holds most of, most first, ties by name; a row with no band or no name counts for nothing.
    public static func buysMost(_ rows: [(bandId: Int64, name: String)], limit: Int) -> [(bandId: Int64, name: String, count: Int)] {
        var by: [Int64: (name: String, count: Int)] = [:]
        for r in rows where r.bandId > 0 && !r.name.isEmpty { by[r.bandId] = (r.name, (by[r.bandId]?.count ?? 0) + 1) }
        let all = by.map { (bandId: $0.key, name: $0.value.name, count: $0.value.count) }
        return Array(all.sorted { $0.count != $1.count ? $0.count > $1.count : $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }.prefix(limit))
    }

    /// The followed bands the person owns most of first; ties keep the order they came in.
    public static func byOwned(_ held: [FollowedBandRow], mine: [Mine]) -> [FollowedBandRow] {
        var n: [Int64: Int] = [:]
        for m in mine where m.owned && m.bandId > 0 { n[m.bandId, default: 0] += 1 }
        return held.enumerated().sorted { a, b in
            let x = n[a.element.bandId] ?? 0, y = n[b.element.bandId] ?? 0
            return x != y ? x > y : a.offset < b.offset
        }.map(\.element)
    }
}
