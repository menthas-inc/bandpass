import Foundation
import Testing
import BPModel
@testable import BPLogic

/// 039 AC-14, AC-15: the Mac's text field, day groups and card lines.
@Suite struct MacListsTests {
    func cal(_ zone: String) -> Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: zone)!; return c }
    func at(_ c: Calendar, _ y: Int, _ mo: Int, _ d: Int, _ h: Int, _ mi: Int = 0) -> Int64 { Int64(c.date(from: DateComponents(year: y, month: mo, day: d, hour: h, minute: mi))!.timeIntervalSince1970) }
    let us = Locale(identifier: "en_US")

    @Test func theFieldKeepsWhatHasEveryWordInTitleOrArtistWhateverTheCaseAndAccents() {
        #expect(ListText.keeps("Low Tide", "Nina", "  "))
        #expect(ListText.keeps("Low Tide", "Nina", "tide"))
        #expect(ListText.keeps("Low Tide", "Nina", "NINA low"))
        #expect(ListText.keeps("Homogenic", "Björk", "bjork"))
        #expect(!ListText.keeps("Low Tide", "Nina", "tide ocean"))
        #expect(!ListText.keeps("Low Tide", "Nina", "x"))
    }

    @Test func aStoryIsTodayYesterdayOrItsDate() {
        let c = cal("America/New_York"), now = at(c, 2026, 12, 17, 9)
        #expect(Days.label(at(c, 2026, 12, 17, 0, 5), now: now, calendar: c, locale: us) == "Today")
        #expect(Days.label(at(c, 2026, 12, 16, 23, 59), now: now, calendar: c, locale: us) == "Yesterday")
        #expect(Days.label(at(c, 2026, 12, 15, 12), now: now, calendar: c, locale: us) == "Tuesday, December 15")
    }

    @Test func midnightSplitsTwoMinutesApartAndADayOfTwentyThreeHoursStillCountsAsOne() {
        let c = cal("America/New_York")
        let now = at(c, 2026, 3, 9, 0, 30)      // after the clocks went forward in the night of the 8th
        // The 8th at 00:10 is 23 h 20 min before: still yesterday by the calendar.
        #expect(Days.label(at(c, 2026, 3, 8, 0, 10), now: now, calendar: c, locale: us) == "Yesterday")
        let late = at(c, 2026, 12, 16, 23, 59), early = at(c, 2026, 12, 17, 0, 1)
        let g = Days.groups([early, late, late - 60], at: { $0 }, now: early + 3600, calendar: c, locale: us)
        #expect(g.map(\.label) == ["Today", "Yesterday"]); #expect(g.map(\.items.count) == [1, 2])
    }

    @Test func aDayOfTwentyFiveHoursIsOneDayToo() {
        let c = cal("America/New_York")
        // The clocks went back in the night of 2026-11-01: that day has 25 hours.
        let now = at(c, 2026, 11, 2, 0, 20), story = at(c, 2026, 11, 1, 0, 30)
        #expect(Days.label(story, now: now, calendar: c, locale: us) == "Yesterday")
        let same = Days.groups([at(c, 2026, 11, 1, 23, 50), at(c, 2026, 11, 1, 0, 10)], at: { $0 }, now: now, calendar: c, locale: us)
        #expect(same.count == 1)
    }

    @Test func theLineUnderACardNamesTheFirstFollowedFanOrCountsBuyers() {
        func item(_ kinds: String, _ fans: String, _ supporters: Int) -> FeedItem { var i = feedItem("a1", 100, supporters: supporters, kinds: kinds); i.fans = fans; return i }
        let names: [Int64: String] = [5: "Mina", 6: "Ola"]
        #expect(FeedModel.story(item("nr", "", 4), [5], names: names) == "New release")
        #expect(FeedModel.story(item("fp", "9,5,6", 3), [5, 6], names: names) == "Mina and 1 you follow")
        #expect(FeedModel.story(item("fp", "9,6", 2), [6], names: names) == "Ola")
        #expect(FeedModel.story(item("fp", "9,7", 2), [7], names: names) == "1 you follow")
        #expect(FeedModel.story(item("fp", "9,7,8", 3), [7, 8], names: [:]) == "2 you follow")
        #expect(FeedModel.story(item("fp", "9,7", 2), [], names: names) == "2 buyers")
        #expect(FeedModel.story(item("fp", "9", 1), [], names: names) == "1 buyer")
        #expect(FeedModel.story(item("fp", "", 0), [], names: names) == "")
    }

    @Test func aCollectionIsInRunsOfAMonthInTheOrderGiven() {
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "America/New_York")!
        let us = Locale(identifier: "en_US"), d = at(c, 2026, 12, 1, 0, 10), n = at(c, 2026, 11, 30, 23, 50), y = at(c, 2025, 11, 3, 9, 0)
        let g = Days.months([d, n, n - 86_400, y], at: { $0 }, calendar: c, locale: us)
        #expect(g.map(\.label) == ["December 2026", "November 2026", "November 2025"])
        #expect(g.map(\.items.count) == [1, 2, 1])
    }
}
