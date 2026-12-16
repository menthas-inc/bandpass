import Foundation
import BPModel

/// `POST /api/fancollection/1/following_bands` (research/following/FOLLOWING_REFERENCE.md); the token is opaque.
public enum Following {
    nonisolated(unsafe) private static let token = /[0-9a-z:]{1,64}/

    public static func parse(_ body: String) -> Got<FollowingPage> {
        // The envelope's list key is spelled `followeers` (sic).
        guard let v = JSONValue(parsing: body), let list = v["followeers"]?.array else { return .fail(.shape) }
        let raws = list.filter { ($0["band_id"]?.int64 ?? 0) > 0 }
        if !list.isEmpty && raws.isEmpty { return .fail(.shape) }
        let bands = raws.map { FollowedBand(bandId: $0["band_id"]?.int64 ?? 0, name: take($0["name"]?.string ?? "", 400), imageId: $0["image_id"]?.int64 ?? 0, followedAt: bandcampSeconds($0["date_followed"]?.string)) }
        // The last row's own token first, as Collections does: last_token may point at the twentieth row (013, host-page review).
        func ok(_ s: String?) -> String? { s.flatMap { $0.wholeMatch(of: token) != nil ? $0 : nil } }
        let next = ok(raws.last?["token"]?.string) ?? ok(v["last_token"]?.string)
        let more = v["more_available"]?.bool == true && !raws.isEmpty
        return more && next == nil ? .fail(.shape) : .ok(FollowingPage(bands: bands, more: more, next: next))
    }

    public static func fetch(_ call: Call, fanId: Int64, cursor: String?, nowMs: Int64 = wallClockMs()) async -> Got<FollowingPage> {
        // The research crawl's first cursor (src/host/research.ts).
        let json: JSONValue = ["fan_id": .int(fanId), "older_than_token": .string(cursor ?? "\(nowMs / 1000)::a::"), "count": 100]
        return await call(Request("/api/fancollection/1/following_bands", method: "POST", json: json)).body().then(parse)
    }
}
