package dev.bandpass.ui

import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Home's week stats and History's groups: calendar weeks in the phone's zone, starting on the locale's first day. */
@RunWith(RobolectricTestRunner::class) // Android's own best pattern for a short date
class WeeksTest {
    private val zone = ZoneId.of("Europe/Amsterdam")
    private fun ms(y: Int, mo: Int, d: Int, h: Int = 0, mi: Int = 0) = LocalDateTime.of(y, mo, d, h, mi).atZone(zone).toInstant().toEpochMilli()
    private val now = ms(2026, 12, 5, 23, 14) // a Saturday

    @Test fun fourteenWeeksEndOnThisWeeksMondayAtMidnightAcrossTheClockChange() {
        val starts = Weeks.starts(now, zone = zone, locale = Locale.UK)
        assertEquals(14, starts.size)
        assertEquals(ms(2026, 11, 30), starts.last())
        assertEquals(ms(2026, 8, 31), starts.first())
        // Summer time ended on 25 October: every start is still a local midnight.
        starts.forEach { assertEquals(0, java.time.Instant.ofEpochMilli(it).atZone(zone).toLocalTime().toSecondOfDay()) }
    }

    @Test fun aSundayFirstLocaleStartsTheWeekOnSunday() {
        assertEquals(ms(2026, 11, 29), Weeks.starts(now, zone = zone, locale = Locale.US).last())
    }

    @Test fun eachTimeCountsInItsOwnWeekAndOlderTimesAreLeftOut() {
        val starts = Weeks.starts(now, zone = zone, locale = Locale.UK)
        val counts = Weeks.counts(listOf(starts[0] - 1, starts[0], starts[13] - 1, starts[13], now), starts)
        assertEquals(listOf(1) + List(11) { 0 } + listOf(1, 2), counts)
    }

    @Test fun aMonthIsMarkedOnTheWeekThatHoldsItsFirstDay() {
        val starts = Weeks.starts(now, zone = zone, locale = Locale.UK)
        assertEquals(listOf(0 to "Sep", 4 to "Oct", 8 to "Nov", 13 to "Dec"), Weeks.months(starts, zone, Locale.US))
    }

    /** History's row date: the weekday this week, the short weekday and "last week" last week, else the date (with its year from another year). */
    @Test fun aDayIsNamedByHowOldItIs() {
        fun day(at: Long) = Weeks.day(at, now, zone, Locale.US) // the week starts on Sunday 29 November
        assertEquals("Monday", day(ms(2026, 11, 30, 10)))
        assertEquals("Saturday", day(ms(2026, 12, 5, 1)))
        assertEquals("Thu last week", day(ms(2026, 11, 26, 22)))
        assertEquals("Sun last week", day(ms(2026, 11, 22)))
        assertEquals("Nov 21", day(ms(2026, 11, 21, 23, 59)))
        assertEquals("Oct 12", day(ms(2026, 10, 12, 9)))
        assertEquals("Dec 12, 2025", day(ms(2025, 12, 12, 9)))
    }

    @Test fun weeksAreNamedFromThisWeekBack() {
        val starts = Weeks.starts(now, zone = zone, locale = Locale.UK)
        assertEquals("This week", Weeks.name(starts[13], starts[13], zone, Locale.US))
        assertEquals("Last week", Weeks.name(starts[12], starts[13], zone, Locale.US))
        assertEquals("Week of Nov 16", Weeks.name(starts[11], starts[13], zone, Locale.US))
    }
}
