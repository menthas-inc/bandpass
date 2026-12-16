import Foundation
import BPModel

/// `POST /fan_dash_feed_updates`: one page of the person's feed, older than a date (research/feed/FEED_REFERENCE.md).
public enum Feed {
    public static func parse(_ body: String) -> Got<FeedPage> {
        decode(body) { v in
            guard v["ok"]?.bool == true, let s = v["stories"], let entries = s["entries"]?.array,
                  let oldest = s["oldest_story_date"]?.int64, let newest = s["newest_story_date"]?.int64 else { return nil }
            let stories = entries.compactMap(story)
            var thumbs: [String: [Thumb]] = [:]
            for (key, c) in v["story_collectors"]?.object ?? [:] where isItemKey(key) {
                thumbs[key] = (c["thumbs"]?.array ?? []).compactMap { t in
                    t["fan_id"]?.int64.map { Thumb(fanId: $0, imageId: positive(t["image_id"]?.int64)) }
                }
            }
            var fans: [Int64: FanInfo] = [:]
            for f in (v["fan_info"]?.object ?? [:]).values {
                if let id = f["fan_id"]?.int64, id > 0 { fans[id] = FanInfo(name: take(f["name"]?.string ?? "", 200), imageId: positive(f["image_id"]?.int64)) }
            }
            return FeedPage(stories: stories, oldest: oldest, newest: newest, end: entries.isEmpty, thumbs: thumbs, fans: fans)
        }
    }

    private static func positive(_ id: Int64?) -> Int64 { id.flatMap { $0 > 0 ? $0 : nil } ?? 0 }

    private static func story(_ e: JSONValue) -> Story? {
        guard let storyType = e["story_type"]?.string, let itemType = e["item_type"]?.string, let itemId = e["item_id"]?.int64 else { return nil }
        let tralbum = e["tralbum_type"]?.string
        guard let type = (itemType == "a" || itemType == "t") ? itemType : (tralbum == "a" || tralbum == "t") ? tralbum : nil else { return nil }
        let id = e["tralbum_id"]?.int64 ?? itemId
        return Story(
            key: itemKey(type, id), kind: storyType, date: bandcampSeconds(e["story_date"]?.string), fanId: e["fan_id"]?.int64 ?? 0,
            itemType: type, itemId: id, title: e["item_title"]?.string ?? e["album_title"]?.string ?? "",
            bandId: e["band_id"]?.int64 ?? 0, artist: e["band_name"]?.string ?? "", albumId: e["album_id"]?.int64 ?? (type == "a" ? id : 0),
            featuredTrackId: e["featured_track"]?.int64 ?? 0, artId: e["item_art_id"]?.int64 ?? 0,
            price: max(0.0, e["price"]?.double ?? 0.0), currency: e["currency"]?.string.flatMap { isCurrency($0) ? $0 : nil } ?? "",
            purchasable: e["is_purchasable"]?.bool == true, preorder: e["is_preorder"]?.bool == true,
            supporters: saturatingInt32(min(max(e["also_collected_count"]?.double ?? 0.0, 0.0), 1e9)), streamableTracks: max(0, e["num_streamable_tracks"]?.int ?? 0))
    }

    public static func older(_ call: Call, fanId: Int64, olderThanSeconds: Int64) async -> Got<FeedPage> {
        await call(Request("/fan_dash_feed_updates", method: "POST", form: ["fan_id": String(fanId), "older_than": String(olderThanSeconds)])).body().then(parse)
    }
}
