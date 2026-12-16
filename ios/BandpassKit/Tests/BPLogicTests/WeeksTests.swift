import Foundation
import Testing
import BPModel
@testable import BPLogic

/// WeeksTest.kt: Home's week stats and History's groups: calendar weeks in the phone's zone, starting on the locale's first day.
@Suite struct WeeksTests {
    let zone = TimeZone(identifier: "Europe/Amsterdam")!
    let uk = Locale(identifier: "en_GB"), us = Locale(identifier: "en_US")
    var cal: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = zone; return c }
    func ms(_ y: Int, _ mo: Int, _ d: Int, _ h: Int = 0, _ mi: Int = 0) -> Int64 {
        Int64(cal.date(from: DateComponents(year: y, month: mo, day: d, hour: h, minute: mi))!.timeIntervalSince1970 * 1000)
    }
    var now: Int64 { ms(2026, 12, 5, 23, 14) }                                              // a Saturday

    @Test func fourteenWeeksEndOnThisWeeksMondayAtMidnightAcrossTheClockChange() {
        let starts = Weeks.starts(now, zone: zone, locale: uk)
        #expect(starts.count == 14)
        #expect(starts.last == ms(2026, 11, 30))
        #expect(starts.first == ms(2026, 8, 31))
        // Summer time ended on 25 October: every start is still a local midnight.
        for s in starts { #expect(cal.dateComponents([.hour, .minute, .second], from: Date(timeIntervalSince1970: Double(s) / 1000)) == DateComponents(hour: 0, minute: 0, second: 0)) }
    }

    @Test func aSundayFirstLocaleStartsTheWeekOnSunday() {
        #expect(Weeks.starts(now, zone: zone, locale: us).last == ms(2026, 11, 29))
    }

    @Test func eachTimeCountsInItsOwnWeekAndOlderTimesAreLeftOut() {
        let starts = Weeks.starts(now, zone: zone, locale: uk)
        let counts = Weeks.counts([starts[0] - 1, starts[0], starts[13] - 1, starts[13], now], starts)
        #expect(counts == [1] + Array(repeating: 0, count: 11) + [1, 2])
    }

    @Test func aMonthIsMarkedOnTheWeekThatHoldsItsFirstDay() {
        let starts = Weeks.starts(now, zone: zone, locale: uk)
        #expect(Weeks.months(starts, zone: zone, locale: us).map { "\($0.0)=\($0.1)" } == ["0=Sep", "4=Oct", "8=Nov", "13=Dec"])
    }

    /// History's row date: the weekday this week, the short weekday and "last week" last week, else the date (with its year from another year).
    @Test func aDayIsNamedByHowOldItIs() {
        func day(_ at: Int64) -> String { Weeks.day(at, now, zone: zone, locale: us) }          // the week starts on Sunday 29 November
        #expect(day(ms(2026, 11, 30, 10)) == "Monday")
        #expect(day(ms(2026, 12, 5, 1)) == "Saturday")
        #expect(day(ms(2026, 11, 26, 22)) == "Thu last week")
        #expect(day(ms(2026, 11, 22)) == "Sun last week")
        #expect(day(ms(2026, 11, 21, 23, 59)) == "Nov 21")
        #expect(day(ms(2026, 10, 12, 9)) == "Oct 12")
        #expect(day(ms(2025, 12, 12, 9)) == "Dec 12, 2025")
    }

    @Test func weeksAreNamedFromThisWeekBack() {
        let starts = Weeks.starts(now, zone: zone, locale: uk)
        #expect(Weeks.name(starts[13], starts[13], zone: zone, locale: us) == "This week")
        #expect(Weeks.name(starts[12], starts[13], zone: zone, locale: us) == "Last week")
        #expect(Weeks.name(starts[11], starts[13], zone: zone, locale: us) == "Week of Nov 16")
    }
}
