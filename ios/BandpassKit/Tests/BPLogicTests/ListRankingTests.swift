import Foundation
import Testing
import BPModel
@testable import BPLogic

/// ListRankingTest.kt: Owned, Wishlist, artist and label lists (feature spec items 7 and 10), ported from src/collection/rank.ts's cases.
@Suite struct ListRankingTests {
    struct I: Rankable, Equatable {
        var key: String
        var albumId: Int64 = 0
        var supporters: Int = -1
        var purchasable: Bool = true
        var hidden: Bool = false
        var bandId: Int64 = 0
        var releasedAt: Int64? = nil
        var type: String { String(key.prefix(1)) }
    }
    // In the list's own order (purchase, date added, newest release).
    let items = [I(key: "a1", supporters: 4), I(key: "t2", albumId: 1, supporters: 9, purchasable: false), I(key: "a3"), I(key: "a4", supporters: 4)]
    let none = Known()
    func keys(_ r: ListRanked<I>) -> [String] { r.items.map(\.key) }

    @Test func positionKeepsTheListsOrderAndReversedTurnsIt() {
        #expect(keys(ListRanking.rank(items, ListSelection(), none)) == ["a1", "t2", "a3", "a4"])
        #expect(keys(ListRanking.rank(items, ListSelection(reversed: true), none)) == ["a4", "a3", "t2", "a1"])
    }

    @Test func supportersMostFirstUnknownLastEitherWayTiesByPosition() {
        #expect(keys(ListRanking.rank(items, ListSelection(order: .supporters), none)) == ["t2", "a1", "a4", "a3"])
        #expect(keys(ListRanking.rank(items, ListSelection(order: .supporters, reversed: true), none)) == ["a1", "a4", "t2", "a3"])
        // A buyer list read for a slow order stands in where the list itself has no count (artist and label pages).
        let read = Known(buyers: ["a3": [1, 2, 3, 4, 5, 6]])
        #expect(keys(ListRanking.rank(items, ListSelection(order: .supporters), read)) == ["t2", "a3", "a1", "a4"])
    }

    @Test func fansYouFollowCountsAlbumBuyersForATrackUnknownLast() {
        let k = Known(followedFans: [1, 2], buyers: ["a1": [1], "t2": [2], "a4": []])
        let r = ListRanking.rank(items, ListSelection(order: .following), k)
        #expect(keys(r) == ["t2", "a1", "a4", "a3"])
        #expect(r.following["t2"] == 2)
        #expect(r.unknown == 1)
    }

    /// 026 AC-2: Your taste on Owned, Wishlist and a band's list: both ways, unscored last, a track by its album.
    @Test func yourTasteBothWaysUnscoredLastAndATrackByItsAlbum() {
        let k = Known(taste: ["a1": 200, "a4": 800, "t2": 999])                              // t2 is a track of album 1
        #expect(keys(ListRanking.rank(items, ListSelection(order: .taste), k)) == ["a4", "a1", "t2", "a3"])
        #expect(keys(ListRanking.rank(items, ListSelection(order: .taste, reversed: true), k)) == ["a1", "t2", "a4", "a3"])
        #expect(keys(ListRanking.rank(items, ListSelection(order: .taste), none)) == ["a1", "t2", "a3", "a4"])
        #expect(ListRanking.rank(items, ListSelection(order: .taste), k).unknown == 1)
    }

    /// The person, 2026-12-05: "add random sort to all feed as well". One shuffle a seed, every item kept; a new seed, a new shuffle.
    @Test func randomShufflesBySeedAndKeepsEveryItem() {
        let many = (1...30).map { I(key: "a\($0)") }
        let one = keys(ListRanking.rank(many, ListSelection(order: .random, seed: 7), none))
        #expect(one == keys(ListRanking.rank(many, ListSelection(order: .random, seed: 7), none)))
        #expect(many.map(\.key).sorted() == one.sorted())
        #expect(one != many.map(\.key))
        #expect(one != keys(ListRanking.rank(many, ListSelection(order: .random, seed: 8), none)))
    }

    @Test func filtersCombineAndCountAlone() {
        let k = Known(owned: ["a1"], heard: ["a3"])
        #expect(keys(ListRanking.rank(items, ListSelection(albumsOnly: true), k)) == ["a1", "a3", "a4"])
        #expect(keys(ListRanking.rank(items, ListSelection(purchasable: true), k)) == ["a1", "a3", "a4"])
        #expect(keys(ListRanking.rank(items, ListSelection(notOwned: true), k)) == ["t2", "a3", "a4"])
        #expect(keys(ListRanking.rank(items, ListSelection(unheardOnly: true), k)) == ["a1", "t2", "a4"])
        #expect(keys(ListRanking.rank(items, ListSelection(albumsOnly: true, notOwned: true, unheardOnly: true), k)) == ["a4"])
        #expect(ListRanking.rank(items, ListSelection(), k).counts == ListCounts(albums: 3, purchasable: 3, notOwned: 3, unheard: 3, bothHave: 1))
    }

    @Test func privateOnlyKeepsWhatTheFanKeepsPrivateOrHidden() {
        let mixed = items + [I(key: "a5", hidden: true)]
        #expect(keys(ListRanking.rank(mixed, ListSelection(hiddenOnly: true), none)) == ["a5"])
        #expect(ListRanking.rank(mixed, ListSelection(), none).counts.hidden == 1)
    }

    /// The shared contract: a track whose album was heard reads heard.
    @Test func aTrackOfAHeardAlbumReadsHeard() {
        let k = Known(heard: ["a1"])
        #expect(keys(ListRanking.rank(items, ListSelection(unheardOnly: true), k)) == ["a3", "a4"])
        #expect(ListRanking.rank(items, ListSelection(), k).counts.unheard == 2)
    }

    @Test func unheardOnlyKeepsThePlayingRecordAndCountsIt() {
        let k = Known(heard: ["a1", "a3"], playing: "a1")
        let r = ListRanking.rank(items, ListSelection(unheardOnly: true), k)
        #expect(keys(r) == ["a1", "t2", "a4"])      // t2 is a track of heard album 1
        #expect(r.counts.unheard == 3)
        // A track playing from a heard album is kept by the album's key too.
        #expect(keys(ListRanking.rank(items, ListSelection(unheardOnly: true), Known(heard: ["a1"], playing: "a1"))).contains("t2"))
        // Without a playing key nothing changes.
        #expect(keys(ListRanking.rank(items, ListSelection(unheardOnly: true), Known(heard: ["a1", "a3"]))) == ["a4"])
    }

    @Test func byFollowedKeepsFollowedBandsAndCounts() {
        let rows = [I(key: "a1", bandId: 7), I(key: "a2", bandId: 8), I(key: "a3")]
        let r = ListRanking.rank(rows, ListSelection(byFollowed: true), Known(followedBands: [7]))
        #expect(r.items.map(\.key) == ["a1"])
        #expect(r.counts.byFollowed == 1)
    }

    @Test func bothHaveKeepsWhatIsOwnedToo() {
        let r = ListRanking.rank(items, ListSelection(bothHave: true), Known(owned: ["a3", "a4"]))
        #expect(keys(r) == ["a3", "a4"])
        #expect(r.counts.bothHave == 2)
    }

    @Test func releaseDateNewestFirstUnknownLastEitherWay() {
        let rows = [I(key: "a1", releasedAt: 100), I(key: "a2"), I(key: "a3", releasedAt: 300), I(key: "a4", releasedAt: 200)]
        #expect(rows.count == 4)
        #expect(ListRanking.rank(rows, ListSelection(order: .released), none).items.map(\.key) == ["a3", "a4", "a1", "a2"])
        #expect(ListRanking.rank(rows, ListSelection(order: .released, reversed: true), none).items.map(\.key) == ["a1", "a4", "a3", "a2"])
    }
}
