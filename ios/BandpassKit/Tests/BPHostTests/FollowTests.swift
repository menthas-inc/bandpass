import Foundation
import Testing
import BPModel
@testable import BPHost

/// 039 AC-43: following an artist, a label or a fan is Bandcamp's own follow. Shapes: research/feed/FEED_REFERENCE.md (the artist's, seen both ways 2026-09-08) and
/// research/fan/FAN_REFERENCE.md (the fan's, read in the bundle; never exercised).
struct FollowTests {
    @Test func anArtistIsFollowedWithThePagesCrumbAndAChallengeIsReplayedOnce() async {
        let sent = Sent(), queue = Queue([#"{"error":"invalid_crumb","crumb":"fresh"}"#, #"{"ok":true,"is_following":true}"#])
        let r = await Follow.band({ sent.add($0); return reply(queue.next()) }, fanId: 7, bandId: 9, on: true)
        #expect(r == .ok(true))
        let s = sent.requests
        #expect(s.count == 2)
        #expect(s[0].path == "/fan_follow_band_cb" && s[0].crumbFor == "fan_follow_band_cb" && s[0].form == ["fan_id": "7", "band_id": "9", "action": "follow"])
        #expect(s[1].form?["crumb"] == "fresh")
    }

    @Test func theAnswersOwnStateWinsAndARefusalIsAFailureWithItsReason() async {
        #expect(await Follow.band({ _ in reply(#"{"ok":true,"is_following":false}"#) }, fanId: 7, bandId: 9, on: true) == .ok(false))
        #expect(await Follow.band({ _ in reply(#"{"ok":true}"#) }, fanId: 7, bandId: 9, on: false) == .ok(false))
        #expect(await Follow.fan({ _ in reply(#"{"ok":false,"reason":"read_only"}"#) }, fanId: 7, followId: 8, on: true) == .fail(.http(status: 403, reason: "read_only")))
    }

    @Test func aFanIsFollowedByTheirNumberAndNobodyFollowsThemselves() async {
        let sent = Sent(), call: Call = { sent.add($0); return reply(#"{"ok":true}"#) }
        #expect(await Follow.fan(call, fanId: 7, followId: 8, on: false) == .ok(false))
        #expect(sent.requests.first?.form == ["fan_id": "7", "follow_id": "8", "action": "unfollow"])
        #expect(sent.requests.first?.path == "/fan_follow_cb")
        #expect(await Follow.fan(call, fanId: 7, followId: 7, on: true) == .fail(.shape))
        #expect(await Follow.band(call, fanId: 7, bandId: 0, on: true) == .fail(.shape))
        #expect(sent.requests.count == 1)
    }
}
