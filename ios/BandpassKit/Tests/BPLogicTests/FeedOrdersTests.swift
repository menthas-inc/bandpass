import Foundation
import Testing
import BPModel
@testable import BPLogic

/// FeedOrdersTest.kt: the feed's orders, range, filters and Who bought, ported from src/feed/ranking.ts's cases.
@Suite struct FeedOrdersTests {
    let now: Int64 = 1_790_000_000
    // Newest first, as the store hands them over: position is the tie-breaker.
    var items: [FeedItem] {
        [feedItem("t1", now - 100, supporters: 3, storyFans: "5"),
         feedItem("a2", now - 200, supporters: 9, kinds: "nr"),
         feedItem("t3", now - 300, supporters: 3, storyFans: "5,6", purchasable: false, albumId: 2),
         feedItem("a4", now - 3 * 86_400, supporters: 1, storyFans: "7")]
    }
    var facts: Facts { Facts(nowSeconds: now) }
    func keys(_ r: Ranked) -> [String] { r.items.map(\.key) }
    func with(_ f: Facts, _ edit: (inout Facts) -> Void) -> Facts { var g = f; edit(&g); return g }

    /// 026 AC-1, AC-2.
    @Test func yourTasteSortsByTheFansScoreUnscoredLastAndATrackByItsAlbum() {
        let sel = Selection(order: .taste, range: .all)
        var rev = sel; rev.reversed = true
        let scored = with(facts) { $0.taste = ["t1": 300, "a2": 900, "t3": 5] }               // t3 is a track of album 2: its own number is never read
        #expect(keys(Ranking.rank(items, sel, scored)) == ["a2", "t3", "t1", "a4"])           // the album and its track tie, and keep the feed's order
        #expect(keys(Ranking.rank(items, rev, scored)) == ["t1", "a2", "t3", "a4"])
        #expect(keys(Ranking.rank(items, sel, facts)) == ["t1", "a2", "t3", "a4"])            // no score yet: the feed's own order
        #expect([Order.taste.label, Order.taste.forward, Order.taste.backward] == ["Your taste", "Closest to your taste first", "Furthest from your taste first"])
        #expect([Taste.key("t3", "t", 2), Taste.key("t1", "t", 0), Taste.key("a2", "a", 2)] == ["a2", "t1", "a2"])
        // The one comparator every list of taste uses: scored first, the rest after in the list's order, either way.
        let score: [String: Int] = ["a": 1, "b": 9, "c": 9]
        #expect(Taste.order(["a", "b", "c", "d"], reversed: false) { score[$0] } == ["b", "c", "a", "d"])
        #expect(Taste.order(["a", "b", "c", "d"], reversed: true) { score[$0] } == ["a", "b", "c", "d"])
    }

    @Test func newestKeepsTheFeedsOrderAndReversedIsOldestFirst() {
        #expect(keys(Ranking.rank(items, Selection(), facts)) == ["t1", "a2", "t3", "a4"])
        #expect(keys(Ranking.rank(items, Selection(reversed: true), facts)) == ["a4", "t3", "a2", "t1"])
    }

    // The person, 2026-11-06. A shuffle holds still until it is asked again: the queue and the list read it more than once.
    @Test func randomMixesTheFeedAndHoldsStillUntilTheSeedChanges() {
        let many = (1...30).map { feedItem("a\($0)", now - Int64($0)) }
        let first = keys(Ranking.rank(many, Selection(order: .random, seed: 1), facts))
        #expect(Set(first) == Set(many.map(\.key)))
        #expect(first != many.map(\.key))
        #expect(first == keys(Ranking.rank(many, Selection(order: .random, seed: 1), facts)))
        #expect(first != keys(Ranking.rank(many, Selection(order: .random, seed: 2), facts)))
        // A story arriving doesn't reshuffle what is already there.
        #expect(first == keys(Ranking.rank(many + [feedItem("a99", now)], Selection(order: .random, seed: 1), facts)).filter { $0 != "a99" })
    }

    @Test func theRangeHidesOlderItemsAndAllKeepsThem() {
        let day = Ranking.rank(items, Selection(range: .day), facts)
        #expect(keys(day) == ["t1", "a2", "t3"])
        #expect(day.olderHidden == 1)
        #expect(Ranking.rank(items, Selection(range: .all), facts).items.count == 4)
    }

    @Test func supportersOrdersByCountTiesByPositionBothWays() {
        #expect(keys(Ranking.rank(items, Selection(order: .supporters), facts)) == ["a2", "t1", "t3", "a4"])
        #expect(keys(Ranking.rank(items, Selection(order: .supporters, reversed: true), facts)) == ["a4", "t1", "t3", "a2"])
    }

    @Test func fansYouFollowCountsTheItemsBuyersAndItsAlbumsWithUnknownListsLast() {
        let f = with(facts) { $0.followedFans = [5, 6, 8]; $0.buyers = ["t1": [5], "t3": [5], "a2": [6, 8], "a4": []] }
        let r = Ranking.rank(items, Selection(order: .following), f)
        // t3 is a track of album a2: its count is the union of both lists (5, 6, 8).
        #expect(keys(r) == ["t3", "a2", "t1", "a4"])
        #expect(r.following["t3"] == 3)
        let g = with(facts) { $0.followedFans = [5]; $0.buyers = ["t1": [5]] }
        let unknown = Ranking.rank(items, Selection(order: .following), g)
        #expect(keys(unknown).first == "t1")
        #expect(unknown.unknownLists == 3)
        // Reversed: fewest first, but what is unknown stays last.
        #expect(keys(Ranking.rank(items, Selection(order: .following, reversed: true), g)) == ["t1", "a2", "t3", "a4"])
    }

    @Test func releaseDateNewestFirstUnknownAfterATrackFallsBackToItsAlbum() {
        let f = with(facts) { $0.releaseDates = ["t1": 10, "a2": 30, "a4": 20] }
        #expect(keys(Ranking.rank(items, Selection(order: .released), f)) == ["a2", "t3", "a4", "t1"])
        #expect(keys(Ranking.rank(items, Selection(order: .released, reversed: true), f)) == ["t1", "a4", "a2", "t3"])
        let none = Ranking.rank(items, Selection(order: .released), facts)
        #expect(none.unknownDates == 4)
        #expect(keys(none) == ["t1", "a2", "t3", "a4"])
    }

    @Test func eachFilterHidesWhatItSaysAndCountsWhatItAloneKeeps() {
        let f = with(facts) { $0.owned = ["a2"]; $0.heard = ["t1"] }
        #expect(keys(Ranking.rank(items, Selection(unheardOnly: true), f)) == ["a2", "t3", "a4"])
        #expect(keys(Ranking.rank(items, Selection(releasesOnly: true), f)) == ["a2"])
        #expect(keys(Ranking.rank(items, Selection(notOwned: true), f)) == ["t1", "t3", "a4"])
        #expect(keys(Ranking.rank(items, Selection(purchasable: true), f)) == ["t1", "a2", "a4"])
        #expect(keys(Ranking.rank(items, Selection(albumsOnly: true), f)) == ["a2", "a4"])
        #expect(Ranking.rank(items, Selection(), f).counts == Counts(unheard: 3, releases: 1, notOwned: 3, purchasable: 3, albums: 2))
        // They combine.
        #expect(keys(Ranking.rank(items, Selection(notOwned: true, albumsOnly: true), f)) == ["a4"])
    }

    /// The shared contract: a track whose album was heard reads heard, as the album does.
    @Test func aTrackOfAHeardAlbumReadsHeard() {
        let f = with(facts) { $0.heard = ["a2"] }
        #expect(keys(Ranking.rank(items, Selection(range: .all, unheardOnly: true), f)) == ["t1", "a4"])
        #expect(Ranking.rank(items, Selection(), f).counts.unheard == 2)
        #expect(Ranking.heard("t3", 2, ["a2"])); #expect(!Ranking.heard("t3", 0, ["a0"]))
    }

    @Test func unheardOnlyNeverHidesWhatIsPlaying() {
        let f = with(facts) { $0.heard = ["t1"]; $0.playing = "t1" }
        #expect(keys(Ranking.rank(items, Selection(unheardOnly: true), f)).contains("t1"))
    }

    @Test func whoBoughtListsStoryFansByCountAndAFanOffHidesWhatOnlyTheyBrought() {
        let r = Ranking.rank(items, Selection(), facts)
        #expect(r.fans == [FanRow(id: 5, count: 2, on: true), FanRow(id: 6, count: 1, on: true), FanRow(id: 7, count: 1, on: true)])
        // t3 was also brought by 6, so 5 off hides t1 only; a release story is never a fan's.
        #expect(keys(Ranking.rank(items, Selection(fansOff: [5]), facts)) == ["a2", "t3", "a4"])
        #expect(keys(Ranking.rank(items, Selection(fansOff: [5, 6, 7]), facts)) == ["a2"])
    }

    @Test func everyoneElseFoldsTheTailPastTheCut() {
        let many = (1...25).map { feedItem("t\(100 + $0)", now - 1000 - Int64($0), storyFans: "\(1000 + $0)") }
        let r = Ranking.rank(items + many, Selection(), facts, fanCut: 20)
        #expect(r.fans.count == 20)
        #expect(r.fans.first == FanRow(id: 5, count: 2, on: true))
        #expect(r.otherFans == 8)                                                           // 3 fans + 25, minus 20
        #expect(r.otherCount == 8)
        let off = Ranking.rank(items + many, Selection(otherOff: true), facts, fanCut: 20)
        #expect(off.items.count == 29 - 8)
    }
}
