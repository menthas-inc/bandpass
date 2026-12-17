import BPModel
import Testing
@testable import BPLogic

/// 039 AC-19 to AC-21: where the person is in the wishlist.
struct AuditionTests {
    private let rows = [Audition.Wish(key: "t1", albumId: 7), .init(key: "a2", albumId: 0), .init(key: "t3", albumId: 7), .init(key: "t4", albumId: 0)]
    private func ref(_ type: String, _ id: Int64, track: Int64 = 0) -> TrackRef { TrackRef(bandId: 9, type: type, tralbumId: id, trackId: track) }

    @Test @MainActor func aHeldArrowKeyPlaysOneRecordTheOneItStopsOn() async {
        let settle = Settle(ms: 60)
        var on = "t1", played: [String] = []
        for _ in 0..<3 {
            on = Audition.step(on, 1, rows) ?? on
            let k = on
            settle.then { played.append(k) }
            try? await Task.sleep(for: .milliseconds(10))
        }
        #expect(on == "t4" && played.isEmpty)
        for _ in 0..<100 where played.isEmpty { try? await Task.sleep(for: .milliseconds(10)) }
        #expect(played == ["t4"])
    }

    @Test func stepsStopAtTheEnds() {
        #expect(Audition.step("t4", 1, rows) == nil && Audition.step("t1", -1, rows) == nil)
        #expect(Audition.step("t3", -1, rows) == "a2")
        #expect(Audition.step(nil, 1, rows) == "t1" && Audition.step("gone", 1, rows) == "t1" && Audition.step(nil, 1, []) == nil)
    }

    @Test func anotherTrackOfTheRecordKeepsThePlace() {
        // Two wishes of one album: whichever is in view stays there while another of its tracks plays.
        #expect(Audition.wish(of: ref("a", 7, track: 99), on: "t3", rows) == "t3")
        #expect(Audition.wish(of: ref("a", 7, track: 99), on: "a2", rows) == "t1")
        #expect(Audition.wish(of: ref("a", 7, track: 3), on: "t1", rows) == "t3", "a track that is itself a wish is that wish")
        #expect(Audition.wish(of: ref("a", 2, track: 50), on: "t1", rows) == "a2")
        #expect(Audition.wish(of: ref("t", 4, track: 4), on: nil, rows) == "t4")
        #expect(Audition.wish(of: ref("a", 8), on: "t1", rows) == nil)
    }

    @Test func aRemovedWishGivesWayToTheNext() {
        #expect(Audition.after("a2", rows) == "t3")
        #expect(Audition.after("t4", rows) == "t3", "the last one to the one before it")
        #expect(Audition.after("t1", [rows[0]]) == nil)
    }
}
