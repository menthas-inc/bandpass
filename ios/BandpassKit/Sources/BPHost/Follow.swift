import BPModel

/// Bandcamp's own follow, of an artist or a label and of a fan (039 AC-43): `POST /fan_follow_band_cb` (research/feed/FEED_REFERENCE.md) and `POST /fan_follow_cb`
/// (research/fan/FAN_REFERENCE.md: read in the page's own code, not yet seen answering). The answer is whether it is followed now.
public enum Follow {
    public static func band(_ call: Call, fanId: Int64, bandId: Int64, on: Bool) async -> Got<Bool> {
        if fanId <= 0 || bandId <= 0 { return .fail(.shape) }
        return await CrumbPost.send(call, "fan_follow_band_cb", ["fan_id": String(fanId), "band_id": String(bandId), "action": on ? "follow" : "unfollow"]).then { .ok($0["is_following"]?.bool ?? on) }
    }
    public static func fan(_ call: Call, fanId: Int64, followId: Int64, on: Bool) async -> Got<Bool> {
        if fanId <= 0 || followId <= 0 || followId == fanId { return .fail(.shape) }
        return await CrumbPost.send(call, "fan_follow_cb", ["fan_id": String(fanId), "follow_id": String(followId), "action": on ? "follow" : "unfollow"]).then { _ in .ok(on) }
    }
}
