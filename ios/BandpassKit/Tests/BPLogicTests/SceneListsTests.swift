import Foundation
import Testing
import BPModel
@testable import BPLogic

/// SceneListsTest.kt: spec 033 P3: a scene on narrows every list the phone ranks, by taste key, and leaves the other filters' counts as they were.
@Suite struct SceneListsTests {
    let cuts = ["a1": 100, "a2": 101, "a3": 0]
    var on: SceneOn { SceneOn(cuts: cuts, on: ["s100"]) }

    struct I: Rankable, Equatable {
        var key: String
        var albumId: Int64 = 0
        var type: String { String(key.prefix(1)) }
        var supporters: Int { -1 }
        var purchasable: Bool { true }
    }

    @Test func aListKeepsWhatItsScenesKeepATrackByItsAlbum() {
        let items = [I(key: "a1"), I(key: "a2"), I(key: "a3"), I(key: "t9", albumId: 1), I(key: "a4")]
        let r = ListRanking.rank(items, ListSelection(), Known(scenes: on))
        #expect(r.items.map(\.key) == ["a1", "t9", "a4"])                                   // a4 has no answer: kept
        #expect(r.counts.albums == 4)                                                       // the other filters count the whole list
        #expect(ListRanking.rank(items, ListSelection(), Known()).items.count == 5)
    }

    @Test func theFeedAndARecListKeepWhatTheirScenesKeep() {
        let feed = Ranking.rank([feedItem("a1", 1_790_000_000, kinds: "nr"), feedItem("a2", 1_790_000_000, kinds: "nr"), feedItem("a3", 1_790_000_000, kinds: "nr")],
                                Selection(range: .all), Facts(nowSeconds: 1_790_000_000, scenes: on))
        #expect(feed.items.map(\.key) == ["a1"])
        let rows = (1...3).map { RecRow(rank: $0, albumId: Int64($0), bandId: Int64($0), title: "T\($0)", artist: "A", artId: 55, trackId: 5, reason: "r", isNew: false) }
        #expect(Recs.view(rows, RecSelection(), RecFacts(scenes: on)).rows.map(\.row.key) == ["a1"])
    }
}
