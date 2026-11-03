package dev.bandpass.play

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Heard at three seconds (the desktop's rule), with its release; the free-play limit as src/worker/player.ts has it. */
class PlayRulesTest {
    private val ref = TrackRef(bandId = 7, type = "a", tralbumId = 3, trackId = 5)

    @Test fun heardAtThreeSecondsNotBefore() {
        assertFalse(PlayRules.heard(2_999))
        assertTrue(PlayRules.heard(3_000))
    }

    @Test fun heardMarksTheTrackAndItsRelease() {
        assertEquals(setOf("t5", "a3"), PlayRules.heardKeys(ref))
        assertEquals(setOf("t5"), PlayRules.heardKeys(ref.copy(type = "t", tralbumId = 5)))
    }

    // S3, 2026-11-03: paused, the queue ran through every track, retrying and skipping each.
    @Test fun aFailedTrackIsRetriedOnceThenSkippedButAPauseHoldsTheQueue() {
        assertEquals(PlayRules.OnError.Retry, PlayRules.onError(listOf(java.io.IOException("x")), retried = false))
        assertEquals(PlayRules.OnError.Skip, PlayRules.onError(listOf(java.io.IOException("x")), retried = true))
        assertEquals(PlayRules.OnError.Skip, PlayRules.onError(listOf(PlayLimitReached()), retried = false))
        assertEquals(PlayRules.OnError.Hold, PlayRules.onError(listOf(RuntimeException("source"), CallsPaused()), retried = false))
    }

    @Test fun theLimitCountsAtStartAndOnlyWhenThereIsOne() {
        assertTrue(PlayRules.mayPlay(limit = 0, plays = 99))
        assertTrue(PlayRules.mayPlay(limit = 3, plays = 2))
        assertFalse(PlayRules.mayPlay(limit = 3, plays = 3))
    }
}
