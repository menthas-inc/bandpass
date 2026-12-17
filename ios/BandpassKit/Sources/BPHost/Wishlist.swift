import Foundation
import BPModel

/// The success of a call that answers nothing (Kotlin's `Unit`, which Foundation's `Unit` would shadow).
public struct Done: Sendable, Equatable, Hashable { public init() {} }

/// `POST /collect_item_cb` and `/uncollect_item_cb` with the page's crumb (src/host/wishlist.ts, crumb.ts): the first post
/// takes the crumb in the page, a crumb challenge is replayed once with the crumb it hands back. The crumb is a local.
public enum Wishlist {
    public static func set(_ call: Call, fanId: Int64, itemType: String, itemId: Int64, bandId: Int64, on: Bool) async -> Got<Done> {
        if (itemType != "a" && itemType != "t") || fanId <= 0 || itemId < 0 || bandId <= 0 { return .fail(.shape) }
        let cb = on ? "collect_item_cb" : "uncollect_item_cb"
        return await CrumbPost.send(call, cb, ["fan_id": String(fanId), "item_id": String(itemId), "item_type": itemType, "band_id": String(bandId)]).then { _ in .ok(Done()) }
    }
}

/// A post Bandcamp guards with the page's crumb: the first takes the crumb in the page, a challenge is replayed once with the crumb it hands back. The answer is one that says `ok`.
enum CrumbPost {
    static func send(_ call: Call, _ cb: String, _ base: [String: String]) async -> Got<JSONValue> {
        var request = Request("/\(cb)", method: "POST", form: base, crumbFor: cb)
        for attempt in 0..<2 {
            let reply: Reply
            switch await call(request) { case .fail(let f): return .fail(f); case .ok(let r): reply = r }
            if !(200...299).contains(reply.status) && reply.status != 400 && reply.status != 403 { return .fail(.http(status: reply.status)) }
            guard let a = JSONValue(parsing: reply.body), a.object != nil else { return .fail(.shape) }
            if a["ok"]?.bool == true { return .ok(a) }
            if attempt == 0, a["error"]?.string == "invalid_crumb", let crumb = a["crumb"]?.string, (1...399).contains(crumb.utf16.count), crumb != request.form?["crumb"] {
                request = Request("/\(cb)", method: "POST", form: base.merging(["crumb": crumb]) { $1 })
            } else {
                let reason = a["reason"]?.string.flatMap { r in (1...32).contains(r.utf8.count) && r.utf8.allSatisfy { $0 == UInt8(ascii: "_") || ($0 >= 97 && $0 <= 122) } ? r : nil }
                return .fail(.http(status: 403, reason: reason))
            }
        }
        return .fail(.http(status: 403))
    }
}
