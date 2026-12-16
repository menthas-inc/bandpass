import Foundation
import BPModel

/// `GET /api/fan/2/collection_summary` (src/host/collection.ts). Logged out, Bandcamp answers an error object.
public enum Summary {
    public static func parse(_ body: String) -> Got<Me> {
        if JSONValue(parsing: body)?["error"]?.bool == true { return .fail(.loggedOut) }
        return decode(body) { v in
            guard let fanId = v["fan_id"]?.int64, let lookup = v["collection_summary"]?["tralbum_lookup"]?.object else { return nil }
            var owned = Set<String>(), wished = Set<String>(), bands: [String: Int64] = [:]
            for (key, e) in lookup {
                // A lookup entry without its type and id is a moved shape, for the whole answer.
                guard e["item_type"]?.string != nil, e["item_id"]?.int64 != nil else { return nil }
                guard isItemKey(key) else { continue }
                if (e["purchased"]?.string ?? "").isEmpty { wished.insert(key) } else { owned.insert(key) }
                if let b = e["band_id"]?.int64, b > 0 { bands[key] = b }
            }
            let following = Set((v["collection_summary"]?["follows"]?["following"]?.object ?? [:]).keys.compactMap { Int64($0) })
            return Me(fanId: fanId, owned: owned, wished: wished, following: following, bands: bands)
        }
    }

    public static func fetch(_ call: Call) async -> Got<Me> { await call(Request("/api/fan/2/collection_summary")).body().then(parse) }
}
