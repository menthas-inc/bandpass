package dev.bandpass.bandcamp

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The person's pacing (feature spec item 21, AC-32): one at a time, 2 s / 1 s, 2,000 an hour, 5,000 a day, 3 h on a 429. */
class PacerTest {
    private var now = 1_000_000_000_000L
    private val starts = mutableListOf<Long>()
    private var next: (Request) -> Reply = { Reply(0, 200, "application/json", body = "{}") }
    private var reloads = 0
    private val store = object : PacingStore {
        var state = PacingState()
        override suspend fun load() = state
        override suspend fun save(state: PacingState) { this.state = state }
    }
    private val pacer = Pacer(
        caller = { r -> starts += now; next(r) },
        store = store,
        clock = { now },
        sleep = { now += it },
        reload = { reloads++ },
    )
    private val req = Request(path = "/x")

    @Test fun backgroundIsTwoSecondsApartAndAPressOne() = runTest {
        pacer.call(req, Pace.Background); pacer.call(req, Pace.Background); pacer.call(req, Pace.Press)
        assertEquals(listOf(0L, 2_000L, 3_000L), starts.map { it - starts[0] })
    }

    @Test fun theHourlyCapRefusesUntilTheNextHour() = runTest {
        store.state = PacingState(hourKey = now / HOUR, hourCount = 2_000, dayKey = now / DAY, dayCount = 2_000)
        val r = pacer.call(req, Pace.Press)
        assertTrue(r is Got.Fail && r.failure is Failure.Paused)
        assertEquals(0, starts.size)
        now = (now / HOUR + 1) * HOUR
        assertTrue(pacer.call(req, Pace.Press) is Got.Ok)
    }

    @Test fun theDailyCapHolds() = runTest {
        store.state = PacingState(hourKey = now / HOUR, hourCount = 0, dayKey = now / DAY, dayCount = 5_000)
        assertTrue((pacer.call(req, Pace.Press) as Got.Fail).failure is Failure.Paused)
    }

    @Test fun a429PausesEverythingForThreeHours() = runTest {
        next = { Reply(0, 429) }
        assertEquals(Failure.RateLimited, (pacer.call(req, Pace.Background) as Got.Fail).failure)
        next = { Reply(0, 200, body = "{}") }
        val paused = (pacer.call(req, Pace.Press) as Got.Fail).failure as Failure.Paused
        assertEquals(3 * HOUR, paused.until - starts[0])
        assertEquals(1, starts.size)
    }

    @Test fun theDebugHookPausesLikeA429() = runTest {
        pacer.pretend429() // S3's test hook, debug builds only (docs/usability/018-android-app.md)
        val paused = (pacer.call(req, Pace.Press) as Got.Fail).failure as Failure.Paused
        assertEquals(now + 3 * HOUR, paused.until)
        assertEquals(0, starts.size)
    }

    @Test fun retryAfterLongerThanThreeHoursWins() = runTest {
        next = { Reply(0, 429, retryAfter = "14400") }
        pacer.call(req, Pace.Background)
        assertEquals(4 * HOUR, store.state.pausedUntil - starts[0])
    }

    @Test fun aChallengeReloadsOnceAndFailsTheCall() = runTest {
        next = { Reply(0, 200, "text/html; charset=utf-8", body = "<html>Client Challenge</html>") }
        assertEquals(Failure.Challenge, (pacer.call(req, Pace.Background) as Got.Fail).failure)
        now = store.state.pausedUntil
        assertEquals(Failure.Challenge, (pacer.call(req, Pace.Background) as Got.Fail).failure)
        assertEquals(1, reloads)
    }

    @Test fun resetClearsThePauseAndTheCounters() = runTest {
        store.state = PacingState(hourKey = now / HOUR, hourCount = 2_000, dayKey = now / DAY, dayCount = 5_000, pausedUntil = now + HOUR)
        pacer.reset()
        assertTrue(pacer.call(req, Pace.Press) is Got.Ok)
        assertEquals(1, store.state.dayCount)
    }

    @Test fun theLastSliceOfEachWindowIsThePersons() = runTest {
        store.state = PacingState(hourKey = now / HOUR, hourCount = 1_800, dayKey = now / DAY, dayCount = 1_800)
        assertTrue((pacer.call(req, Pace.Background) as Got.Fail).failure is Failure.Paused)
        assertTrue(pacer.call(req, Pace.Press) is Got.Ok)
        store.state = PacingState(hourKey = now / HOUR, hourCount = 0, dayKey = now / DAY, dayCount = 4_500)
        assertTrue((pacer.call(req, Pace.Background) as Got.Fail).failure is Failure.Paused)
        assertTrue(pacer.call(req, Pace.Press) is Got.Ok)
    }

    @Test fun serverErrorsAndLostNetworkBackOffAndASuccessClearsIt() = runTest {
        next = { Reply(0, 503) }
        pacer.call(req, Pace.Background)
        assertTrue((pacer.call(req, Pace.Background) as Got.Fail).failure is Failure.Paused)
        now += 30_000
        next = { Reply(0, 0) }
        pacer.call(req, Pace.Background)
        val second = (pacer.call(req, Pace.Background) as Got.Fail).failure as Failure.Paused
        assertEquals(60_000L, second.until - starts.last())
        now = second.until
        next = { Reply(0, 200, body = "{}") }
        assertTrue(pacer.call(req, Pace.Press) is Got.Ok)
        next = { Reply(0, 503) }
        pacer.call(req, Pace.Background)
        assertEquals(30_000L, store.state.pausedUntil - starts.last())
    }

    private companion object { const val HOUR = 3_600_000L; const val DAY = 86_400_000L }
}
