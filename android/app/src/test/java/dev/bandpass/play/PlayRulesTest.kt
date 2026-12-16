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

    /** Spec 037 AC-4: a guest's track writes nothing while the session is not In; a fan's track does, a lapse in the middle included. */
    @Test fun aGuestsTrackIsRecordedOnlyOnceTheSessionIsIn() {
        val guest = ref.copy(guest = true)
        assertFalse(PlayRules.records(guest, signedIn = false))
        assertTrue(PlayRules.records(guest, signedIn = true))
        assertTrue(PlayRules.records(ref, signedIn = false))
        assertTrue(PlayRules.records(ref, signedIn = true))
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
        assertEquals(PlayRules.OnError.Hold, PlayRules.onError(listOf(RuntimeException("source"), CallsPaused(0, dev.bandpass.bandcamp.Pause.Limit)), retried = false))
        // 021, the host-page review: a list whose tracks keep failing stops after three in a row, where each next one would ask Bandcamp again.
        assertEquals(PlayRules.OnError.Skip, PlayRules.onError(listOf(java.io.IOException("x")), retried = true, skipped = 2))
        assertEquals(PlayRules.OnError.Stop, PlayRules.onError(listOf(java.io.IOException("x")), retried = true, skipped = 3))
        assertEquals(PlayRules.OnError.Retry, PlayRules.onError(listOf(java.io.IOException("x")), retried = false, skipped = 3))
        assertEquals(PlayRules.OnError.Skip, PlayRules.onError(listOf(PlayLimitReached()), retried = false, skipped = 9))   // a used-up track asks nothing
    }

    /** The subway, 2026-12-13: with no connection every next track fails the same way, so the queue waits for the network. */
    @Test fun noConnectionWaitsInsteadOfSkipping() {
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(RuntimeException("source"), Offline()), retried = true, skipped = 3))
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(java.io.IOException("x"), java.net.UnknownHostException()), retried = false))
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(java.net.SocketTimeoutException()), retried = false))
        assertEquals(PlayRules.OnError.Hold, PlayRules.onError(listOf(CallsPaused(0, dev.bandpass.bandcamp.Pause.Limit), Offline()), retried = false))
        // The audit, 2026-12-14: a drop mid-track (a reset socket, a broken TLS read, the player's own network codes) waits too.
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(java.io.IOException("x"), java.net.SocketException("reset")), retried = true, skipped = 2))
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(javax.net.ssl.SSLException("read")), retried = true))
        assertEquals(PlayRules.OnError.Wait, PlayRules.onError(listOf(java.io.IOException("x")), retried = true, network = true))
    }

    @Test fun theLimitCountsAtStartAndOnlyWhenThereIsOne() {
        assertTrue(PlayRules.mayPlay(limit = 0, plays = 99))
        assertTrue(PlayRules.mayPlay(limit = 3, plays = 2))
        assertFalse(PlayRules.mayPlay(limit = 3, plays = 3))
    }

    /** 006 AC-30: a play is logged only once it crossed the heard mark, with how it ended; ids and numbers only. */
    @Test fun aPlayIsLoggedOnceHeard() {
        val ref = TrackRef(7, "a", 100, 5, "Song", "Artist")
        assertEquals(null, PlayRules.listen(ref, heard = false, seconds = 2, ended = false, at = 9))
        assertEquals(dev.bandpass.data.Listen("t5", 9, 42, "ended", album = "a100"), PlayRules.listen(ref, heard = true, seconds = 42, ended = true, at = 9))
        assertEquals(dev.bandpass.data.Listen("t5", 9, 86_400, "skipped", album = "a100"), PlayRules.listen(ref, heard = true, seconds = 100_000, ended = false, at = 9))
        // 021: a play started from a list carries the list's code; every other play has none.
        assertEquals(dev.bandpass.data.Listen("t5", 9, 42, "ended", "local@1", album = "a100"), PlayRules.listen(ref.copy(origin = Origins.FOR_YOU), heard = true, seconds = 42, ended = true, at = 9))
        assertEquals(null, PlayRules.listen(ref, heard = true, seconds = 42, ended = true, at = 9)!!.origin)
    }

    /** The shared contract: a play names its album (the release itself, or a track's album) and the track's length in whole seconds, or null when not known. */
    @Test fun aPlayNamesItsAlbumAndTheTracksLength() {
        val ref = TrackRef(7, "a", 100, 5, "Song", "Artist")
        assertEquals(dev.bandpass.data.Listen("t5", 9, 42, "ended", album = "a100", duration = 215), PlayRules.listen(ref, heard = true, seconds = 42, ended = true, at = 9, duration = 215))
        assertEquals("a80", PlayRules.listen(TrackRef(7, "t", 5, 5, albumId = 80), heard = true, seconds = 42, ended = true, at = 9)!!.album)
        assertEquals(null, PlayRules.listen(TrackRef(7, "t", 5, 5), heard = true, seconds = 42, ended = true, at = 9)!!.album)
        assertEquals(null, PlayRules.listen(ref, heard = true, seconds = 42, ended = true, at = 9)!!.duration)
        assertEquals(null, PlayRules.listen(ref, heard = true, seconds = 42, ended = true, at = 9, duration = 86_401)!!.duration)
    }
}
