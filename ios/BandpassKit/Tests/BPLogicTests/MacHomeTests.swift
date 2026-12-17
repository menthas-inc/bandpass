import Foundation
import Testing
import BPModel
@testable import BPLogic

/// 039 AC-18: what Home's shelves hold.
@Suite struct MacHomeTests {
    static let now: Int64 = 1_790_000_000, day: Int64 = 86_400
    func row(_ key: String, _ daysAgo: Int64 = 0, album: Int64 = 0) -> CollectionRow {
        CollectionRow(list: "owned", key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: 1, albumId: album, artId: 0, featuredTrackId: 0, title: key, artist: "A",
                      supporters: 0, purchasable: false, preorder: false, trackCount: 1, price: 0, currency: "", added: Self.now - daysAgo * Self.day, position: 0, fetchedAt: 0)
    }
    func story(_ key: String, _ kinds: String, _ daysAgo: Int64 = 0, by: String = "") -> FeedItem {
        FeedItem(key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: 1, albumId: 0, title: key, artist: "A", artId: 0, featuredTrackId: 1, price: 0, currency: "", purchasable: true, preorder: false,
                 supporters: 0, streamableTracks: 1, newestStoryDate: Self.now - daysAgo * Self.day, kinds: kinds, fans: "", thumbs: "", enriched: true, attempts: 0, storyFans: by)
    }
    func make(_ owned: [CollectionRow] = [], _ feed: [FeedItem] = [], heard: Set<String> = [], at: [(key: String, at: Int64)] = [], followed: Set<Int64> = []) -> MacHome {
        MacHome.make(owned: owned, feed: feed, heard: heard, heardAt: at, followed: followed, now: Self.now)
    }

    @Test func pickUpAgainIsWhatIsOwnedAndWasHeardTheLastHeardFirst() {
        let h = make([row("a1"), row("a2"), row("a3"), row("t4", album: 9)], heard: ["a2", "a1", "a9"], at: [("a9", 50), ("a2", 40), ("a7", 35), ("a1", 10)])
        #expect(h.again == ["t4", "a2", "a1"], "a track's play is kept under its album; a7 is not owned")
        #expect(h.never == ["a3"])
    }
    @Test func aYearAgoIsWithinTwentyFiveDaysOfIt() {
        #expect(make([row("a1", 339), row("a2", 341), row("a3", 365), row("a4", 389), row("a5", 391)]).year == ["a2", "a3", "a4"])
    }
    @Test func whatIsNewIsNeitherOwnedNorHeard() {
        let h = make([row("a1")], [story("a1", "nr"), story("a2", "nr,fp"), story("a3", "nr"), story("a4", "fp")], heard: ["a3"])
        #expect(h.fresh == ["a2"])
    }
    @Test func whatFansBuyIsTheLastTwoWeeksTheMostOfThemFirst() {
        let h = make([row("a9")], [story("a1", "fp", 1, by: "5"), story("a2", "fp", 2, by: "5,6,7"), story("a3", "fp", 15, by: "5,6,7"), story("a4", "nr", 1, by: "5,6"), story("a5", "fp", 3, by: "8"), story("a9", "fp", 1, by: "5,6")], followed: [5, 6, 7])
        #expect(h.crowd == ["a2", "a1"], "a fan not followed is nobody here; a new release has its own shelf")
    }
    @Test func theSeedsAreTheNewestAlbumAndTheThird() {
        #expect(make([row("t1"), row("a2"), row("a3"), row("a4")]).seeds == ["a2", "a4"])
        #expect(make([row("a2")]).seeds == ["a2"] && make([row("t2")]).seeds == [])
    }
    @Test func aShelfHoldsThirty() { #expect(make((1...50).map { row("a\($0)") }).never.count == 30) }
}
