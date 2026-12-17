import Foundation
import BPModel

/// `POST /api/fancollection/1/collection_items` and `wishlist_items`: the same item shape (research/wishlist, research/fan).
extension Collections {
    /// `<unix seconds>:<item id>:<a|t|p>::`; nothing else is ever sent back as a cursor.
    nonisolated(unsafe) private static let cursor = /[0-9]{1,12}:[0-9]{0,16}:[a-z]{1,2}::?/

    static func isCursor(_ s: String) -> Bool { s.wholeMatch(of: cursor) != nil }

    public static func parse(_ body: String) -> Got<CollectionPage> {
        guard let v = JSONValue(parsing: body) else { return .fail(.shape) }
        // A 200 with {"error":true} is what a lapsed session answers: never read as an empty list (host-page review).
        if v["error"]?.bool == true { return .fail(.loggedOut) }
        guard let items = v["items"]?.array else { return .fail(.shape) }
        let raws = items.filter { r in
            r["tralbum_id"]?.int64 != nil && r["band_id"]?.int64 != nil && (r["tralbum_type"]?.string == "a" || r["tralbum_type"]?.string == "t")
        }
        if !items.isEmpty && raws.isEmpty { return .fail(.shape) }
        // Private and hidden are shown with their flag (the person, 2026-12-05; BP-3 as amended for 024); subscriber-only never.
        let kept = raws.filter { $0["is_subscriber_only"]?.bool != true }
        // Bandcamp's last_token points at the twentieth item whatever the count, so the cursor is the last row's own token (013).
        let next = raws.last?["token"]?.string.flatMap { isCursor($0) ? $0 : nil } ?? v["last_token"]?.string.flatMap { isCursor($0) ? $0 : nil }
        // Dropped rows still advance the walk; more with no cursor we know is a moved shape, not the end of the list.
        let more = v["more_available"]?.bool == true && !raws.isEmpty
        if more && next == nil { return .fail(.shape) }
        return .ok(CollectionPage(items: kept.map(project), more: more, next: next, dropped: raws.count - kept.count))
    }

    private static func project(_ r: JSONValue) -> CollectionItem {
        let type = r["tralbum_type"]?.string ?? "", id = r["tralbum_id"]?.int64 ?? 0, itemType = r["item_type"]?.string
        return CollectionItem(
            key: itemKey(type, id), type: type, id: id, bandId: r["band_id"]?.int64 ?? 0,
            albumId: type == "a" ? id : r["album_id"]?.int64 ?? 0, artId: r["item_art_id"]?.int64 ?? 0, featuredTrackId: r["featured_track"]?.int64 ?? 0,
            title: take(r["item_title"]?.string ?? "", 400), artist: take(r["band_name"]?.string ?? "", 400), supporters: r["also_collected_count"]?.int ?? -1,
            purchasable: r["is_purchasable"]?.bool != false && (itemType == nil || itemType == "album" || itemType == "track"),
            preorder: r["is_preorder"]?.bool == true, trackCount: r["num_streamable_tracks"]?.int, price: r["price"]?.double, currency: r["currency"]?.string.map { take($0, 3) },
            // A token starts with the purchase second, so an owned row's date is `purchased`; a wishlist row has none and keeps `added`.
            added: Optional(bandcampSeconds(r["purchased"]?.string)).flatMap { $0 > 0 ? $0 : nil } ?? bandcampSeconds(r["added"]?.string), labelId: r["label_id"]?.int64 ?? 0,
            kind: r["is_subscription_item"]?.bool == true || itemType == "subscription" ? "Subscription" : itemType == "package" ? "Package" : type == "t" ? "Track" : "Album",
            hidden: r["is_private"]?.bool == true || r["hidden"]?.bool == true)
    }

    /// One page of a hundred; with no cursor in hand the first ask starts from the clock (013's `firstCursor`).
    public static func fetch(_ call: Call, kind: Kind, fanId: Int64, cursor: String?, nowMs: Int64 = wallClockMs()) async -> Got<CollectionPage> {
        let json: JSONValue = ["fan_id": .int(fanId), "older_than_token": .string(cursor ?? "\(nowMs / 1000)::a::"), "count": 100]
        return await call(Request(kind.path, method: "POST", json: json)).body().then(parse)
    }

    /// The owner's `collection_items` answer for `key`: its tracks and their mp3-v0 URLs (this play only). Shape when the item or its tracklist is not in it.
    public static func parseOwn(_ body: String, key: String) -> Got<OwnStreams> {
        guard let v = JSONValue(parsing: body) else { return .fail(.shape) }
        if v["error"]?.bool == true { return .fail(.loggedOut) }
        let here = (v["items"]?.array ?? []).filter { r in r["tralbum_id"]?.int64 != nil && itemKey(r["tralbum_type"]?.string ?? "", r["tralbum_id"]?.int64 ?? 0) == key }
        // A package (a record with its download) has its tracks under its own number, not its album's.
        guard let list = here.lazy.compactMap({ r in v["tracklists"]?[r["item_type"]?.string == "package" ? "p\(r["item_id"]?.int64 ?? 0)" : key]?.array }).first else { return .fail(.shape) }
        var tracks: [ReleaseTrack] = [], streams: [Int64: String] = [:]
        for t in list {
            guard let id = t["id"]?.int64 else { continue }
            tracks.append(ReleaseTrack(id: id, title: take(t["title"]?.string ?? "", 400), duration: max(0, t["duration"]?.double ?? 0), num: max(0, t["track_number"]?.int ?? 0), streamable: true))
            if let url = Releases.stream(t["file"]?["mp3-v0"]?.string) { streams[id] = url }
        }
        return .ok(OwnStreams(tracks: tracks, streams: streams))
    }

    /// One purchase, asked as the second after it was bought (a token starts with its purchase second) for every owned row that shares it.
    public static func fetchOwn(_ call: Call, _ o: OwnedPurchase) async -> Got<OwnStreams> { await purchase(call, o).then { parseOwn($0, key: o.key) } }
    public static func fetchPage(_ call: Call, _ o: OwnedPurchase) async -> Got<Request> { await purchase(call, o).then { parsePage($0, key: o.key) } }
    private static func purchase(_ call: Call, _ o: OwnedPurchase) async -> Got<String> {
        if !isItemKey(o.key) || o.fanId <= 0 || o.at <= 0 { return .fail(.shape) }
        let json: JSONValue = ["fan_id": .int(o.fanId), "older_than_token": .string("\(o.at + 1)::a::"), "count": .int(Int64(min(100, max(1, o.same))))]
        return await call(Request(Kind.owned.path, method: "POST", json: json)).body()
    }

    /// The page of `key`'s files, as the call that asks it (research/fan/FAN_REFERENCE.md, "A file"): its sale's own address, on bandcamp.com and nowhere else. It signs the person in: held for this download only.
    public static func parsePage(_ body: String, key: String) -> Got<Request> {
        guard let v = JSONValue(parsing: body) else { return .fail(.shape) }
        if v["error"]?.bool == true { return .fail(.loggedOut) }
        for r in v["items"]?.array ?? [] where itemKey(r["tralbum_type"]?.string ?? "", r["tralbum_id"]?.int64 ?? 0) == key {
            guard let kind = r["sale_item_type"]?.string, let id = r["sale_item_id"]?.int64, let u = v["redownload_urls"]?["\(kind)\(id)"]?.string.flatMap({ URLComponents(string: $0) }),
                  u.scheme == "https", u.host == "bandcamp.com", u.user == nil, u.port == nil, u.percentEncodedPath == "/download", let q = u.percentEncodedQuery else { continue }
            return .ok(Request("/download?" + q, headers: ["accept": "text/html"], expects: .html))
        }
        return .fail(.shape)
    }
}
