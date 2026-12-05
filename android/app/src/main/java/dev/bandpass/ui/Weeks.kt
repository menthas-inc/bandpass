package dev.bandpass.ui

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.TemporalAdjusters
import java.time.temporal.WeekFields
import java.util.Locale

/** Calendar weeks in the phone's zone, starting on the locale's first day: Home's week line and History's groups. */
object Weeks {
    const val SHOWN = 14

    private fun day(ms: Long, zone: ZoneId) = Instant.ofEpochMilli(ms).atZone(zone).toLocalDate()
    private fun ms(d: LocalDate, zone: ZoneId) = d.atStartOfDay(zone).toInstant().toEpochMilli()
    private fun weekOf(d: LocalDate, locale: Locale) = d.with(TemporalAdjusters.previousOrSame(WeekFields.of(locale).firstDayOfWeek))

    fun startOf(at: Long, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault()): Long = ms(weekOf(day(at, zone), locale), zone)

    /** The start of each of the last [n] weeks, oldest first; the last is this week's. */
    fun starts(now: Long, n: Int = SHOWN, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault()): List<Long> {
        val thisWeek = weekOf(day(now, zone), locale)
        return (n - 1 downTo 0).map { ms(thisWeek.minusWeeks(it.toLong()), zone) }
    }

    /** How many [times] fall in each week of [starts]; a time before the first week is left out. */
    fun counts(times: Collection<Long>, starts: List<Long>): List<Int> {
        val out = IntArray(starts.size)
        times.forEach { t -> val i = starts.indexOfLast { it <= t }; if (i >= 0) out[i]++ }
        return out.toList()
    }

    /** Each week that holds the first day of a month, with the month's short name. */
    fun months(starts: List<Long>, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault()): List<Pair<Int, String>> {
        val name = DateTimeFormatter.ofPattern("LLL", locale)
        return starts.mapIndexedNotNull { i, s ->
            val first = day(s, zone); val last = first.plusDays(6)
            val firstOfMonth = if (first.dayOfMonth == 1) first else last.withDayOfMonth(1).takeIf { last.month != first.month }
            firstOfMonth?.let { i to name.format(it) }
        }
    }

    /** History's row date: "Monday" this week, "Thu last week" last week, else "Oct 12", with the year when it is not this year's. */
    fun day(at: Long, now: Long, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault()): String {
        val d = day(at, zone); val week = weekOf(day(now, zone), locale)
        fun f(p: String) = DateTimeFormatter.ofPattern(p, locale).format(d)
        return when {
            !d.isBefore(week) -> f("EEEE")
            !d.isBefore(week.minusWeeks(1)) -> f("EEE") + " last week"
            else -> f(android.text.format.DateFormat.getBestDateTimePattern(locale, if (d.year == day(now, zone).year) "MMMd" else "MMMdy"))
        }
    }

    /** "This week", "Last week", else "Week of" and the day in the locale's short form. */
    fun name(start: Long, thisWeek: Long, zone: ZoneId = ZoneId.systemDefault(), locale: Locale = Locale.getDefault()): String {
        val d = day(start, zone); val now = day(thisWeek, zone)
        return when (d) {
            now -> "This week"
            now.minusWeeks(1) -> "Last week"
            else -> "Week of " + DateTimeFormatter.ofPattern(android.text.format.DateFormat.getBestDateTimePattern(locale, "MMMd"), locale).format(d)
        }
    }
}
