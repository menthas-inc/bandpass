import Foundation
import BPModel

/// `POST /api/tralbumcollectors/2/initial` and `/thumbs`: who bought an item, as fan ids (src/host/supporters.ts).
public enum Collectors {
    private static let pageSize: Int64 = 500
    public static let defaultPages = 2

    private static func rows(_ list: [JSONValue], _ more: Bool) -> Got<CollectorsPage> {
        let rows = list.compactMap { r in r["fan_id"]?.int64.map { (fan: $0, image: r["image_id"]?.int64, name: r["name"]?.string, token: r["token"]?.string) } }
        if !list.isEmpty && rows.isEmpty { return .fail(.shape) }
        return .ok(CollectorsPage(fans: rows.map { Thumb(fanId: $0.fan, imageId: $0.image.flatMap { $0 > 0 ? $0 : nil } ?? 0, name: String(($0.name ?? "").prefix(80))) }, more: more, token: rows.last { $0.token != nil }?.token))
    }

    public static func parseInitial(_ body: String) -> Got<CollectorsPage> {
        decode(body) { v in v["thumbs"]?.array.flatMap { l in v["more_thumbs_available"]?.bool.map { (l, $0) } } }.then { rows($0.0, $0.1) }
    }

    public static func parsePage(_ body: String) -> Got<CollectorsPage> {
        decode(body) { v in v["results"]?.array.flatMap { l in v["more_available"]?.bool.map { (l, $0) } } }.then { rows($0.0, $0.1) }
    }

    /// The first page alone, with the names: an album's page shows it and keeps nothing of it (039 AC-42).
    public static func first(_ call: Call, type: String, id: Int64) async -> Got<CollectorsPage> {
        await call(Request("/api/tralbumcollectors/2/initial", method: "POST", json: .object(["tralbum_type": .string(type), "tralbum_id": .int(id), "reviews_count": 0, "thumbs_count": .int(pageSize)]))).body().then(parseInitial)
    }

    /// Up to two pages of 500, the desktop's page cap; the paging token stays in this function. `pages`: 1 for a thin Like this seed, one call (spec 020 AC-24).
    public static func fetch(_ call: Call, type: String, id: Int64, pages: Int = defaultPages) async -> Got<Buyers> {
        if type != "a" && type != "t" { return .fail(.shape) }
        let base: [String: JSONValue] = ["tralbum_type": .string(type), "tralbum_id": .int(id)]
        var page = await call(Request("/api/tralbumcollectors/2/initial", method: "POST",
                                      json: .object(base.merging(["reviews_count": 0, "thumbs_count": .int(pageSize)]) { $1 }))).body().then(parseInitial)
        var seen: [Int64] = [], seenSet = Set<Int64>()
        var read = 0
        while true {
            let p: CollectorsPage
            switch page { case .fail(let f): return .fail(f); case .ok(let v): p = v }
            read += 1
            let before = seenSet.count
            for t in p.fans where seenSet.insert(t.fanId).inserted { seen.append(t.fanId) }
            guard p.more, let token = p.token, read < pages, seenSet.count != before else { return .ok(Buyers(fanIds: seen, complete: !p.more)) }
            page = await call(Request("/api/tralbumcollectors/2/thumbs", method: "POST",
                                      json: .object(base.merging(["token": .string(token), "count": .int(pageSize)]) { $1 }))).body().then(parsePage)
        }
    }
}
