import Testing
import BPModel
@testable import BPLogic

/// 039 AC-41: what the Mac's Fans, one fan and Following pages group and count.
@Suite struct MacPeopleTests {
    func story(_ key: String, at: Int64, fans: String) -> FeedItem {
        FeedItem(key: key, type: "a", itemId: Int64(key.dropFirst())!, bandId: 1, albumId: 0, title: key, artist: "x", artId: 0, featuredTrackId: 1, price: 0, currency: "", purchasable: true, preorder: false,
                 supporters: 0, streamableTracks: 1, newestStoryDate: at, kinds: "", fans: "", thumbs: "", storyFans: fans)
    }
    let day: Int64 = 86_400

    @Test func aFanIsCountedForEachStoryOfTheLastWeekTheyBoughtAndForNoOlderOne() {
        let now: Int64 = 10 * 86_400
        let items = [story("a1", at: now - day, fans: "7,8"), story("a2", at: now - 6 * day, fans: "7"), story("a3", at: now - 8 * day, fans: "7,9"), story("a4", at: now - 2 * day, fans: "")]
        #expect(MacPeople.week(items, now: now) == [7: 2, 8: 1])
    }

    @Test func fansAreMostActiveFirstThenByNameAndOneWithNoStoriesIsLast() {
        let names: [Int64: String] = [1: "Zed", 2: "Amy", 3: "Bo", 4: "Cy"]
        #expect(MacPeople.mostActive([1, 2, 3, 4], week: [3: 2, 1: 2, 2: 1], name: { names[$0] ?? "" }) == [3, 1, 2, 4])
    }

    @Test func aBandIsCountedByItsPurchasesAndTheMostBoughtComeFirstWithTiesByName() {
        let rows: [(bandId: Int64, name: String)] = [(2, "Beta"), (1, "Alpha"), (2, "Beta"), (3, "Gamma"), (3, "Gamma"), (1, "Alpha"), (4, "Delta")]
        let top = MacPeople.buysMost(rows, limit: 3)
        #expect(top.map(\.bandId) == [1, 2, 3])
        #expect(top.map(\.count) == [2, 2, 2])
        #expect(MacPeople.buysMost(rows, limit: 10).last?.bandId == 4)
        #expect(MacPeople.buysMost([(0, "none"), (5, "")], limit: 5).isEmpty)
    }

    @Test func followingByWhatTheyOwnPutsTheMostBoughtFirstAndKeepsFollowOrderForTies() {
        let held = [1, 2, 3, 4].map { FollowedBandRow(bandId: Int64($0), name: "b\($0)", imageId: 0, followedAt: 0, position: $0) }
        let mine = [Mine(key: "a1", owned: true, bandId: 3), Mine(key: "a2", owned: true, bandId: 3), Mine(key: "a3", owned: true, bandId: 2), Mine(key: "a4", owned: false, bandId: 4), Mine(key: "a5", owned: true, bandId: 0)]
        #expect(MacPeople.byOwned(held, mine: mine).map(\.bandId) == [3, 2, 1, 4])
    }
}
