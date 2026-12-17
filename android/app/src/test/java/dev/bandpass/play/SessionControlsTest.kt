package dev.bandpass.play

import androidx.media3.common.Player
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** 038 C3: each named press makes the calls `MainActivity` made on its controller before the controls were taken out of it (no change of behaviour). */
@RunWith(RobolectricTestRunner::class)
class SessionControlsTest {
    private fun ref(id: Long, release: Long = id) = TrackRef(1, "a", release, id, "t$id", "x")
    private fun rig(vararg ids: Long, at: Int = 0, source: String = "S") = FakePlayer(ids.map { PlaybackService.itemOf(ref(it)) }, at).also { it.title = source }
    private val Long.uri get() = ref(this).uri.substringAfterLast('/')

    @Test fun aStartNamesItsListSetsTheQueueFromTheStartAndPlays() {
        val f = rig(); SessionControls(f.player).play(listOf(ref(1), ref(2)), "Playing from X")
        assertEquals(listOf("title(Playing from X)", "setMediaItems([1, 2],0,0)", "prepare", "play"), f.calls)
    }

    @Test fun playPausesWhatWaitsOrSoundsAndLoadsAFailedTrackAgain() {
        val f = rig(1); val c = SessionControls(f.player)
        f.playWhenReady = true; f.state = Player.STATE_READY; c.toggle()
        f.playWhenReady = true; f.state = Player.STATE_BUFFERING; c.toggle()                          // a wait is paused too
        f.playWhenReady = false; f.state = Player.STATE_READY; c.toggle()
        f.playWhenReady = false; f.state = Player.STATE_IDLE; Playing.note.value = "Couldn't play this track"; c.toggle()
        assertEquals(listOf("pause", "pause", "play", "prepare", "play"), f.calls)
        assertNull(Playing.note.value)
        f.calls.clear(); Playing.note.value = "x"; c.retry()
        assertEquals(listOf("prepare", "play"), f.calls); assertNull(Playing.note.value)
    }

    @Test fun anAlbumGoesAfterThePlayingItemAndTheListCarriesOn() {
        val f = rig(1, 2, 3, at = 1); SessionControls(f.player).insertAlbum(listOf(ref(7, 7), ref(8, 7)), "Playing X")
        assertEquals(listOf("setMediaItems([1, 2, 7, 8, 3],2,0)", "prepare", "play"), f.calls)
    }

    @Test fun anAddGoesBehindEarlierAddsAndAnAppendAtTheEnd() {
        val f = rig(1, 2, 3, at = 0); val c = SessionControls(f.player)
        c.add(listOf(ref(7))); c.append(listOf(ref(8), ref(9)))
        assertEquals(listOf("addMediaItems(1,[7])", "addMediaItem(8)", "addMediaItem(9)"), f.calls)
    }

    @Test fun clearKeepsThePlayingTrackAndTheTransportIsTheControllers() {
        val f = rig(1, 2, 3, 4, at = 2); val c = SessionControls(f.player)
        c.clear(); c.remove(1); c.move(0, 3); c.next(); c.previous(); c.seek(9_000); c.pause(); c.jump(1)
        assertEquals(listOf("removeMediaItems(3,4)", "removeMediaItems(0,2)", "removeMediaItem(1)", "moveMediaItem(0,3)", "seekToNext", "seekToPrevious", "seekTo(9000)", "pause", "seekTo(1,0)", "play"), f.calls)
        val first = rig(1, 2, at = 0); SessionControls(first.player).clear()
        assertEquals(listOf("removeMediaItems(1,2)"), first.calls)
    }

    @Test fun albumStepsJumpToTheNextAlbumsFirstTrackOrTheStartOfThePreviousOne() {
        val f = FakePlayer(listOf(ref(1, 10), ref(2, 10), ref(3, 20), ref(4, 20)).map(PlaybackService::itemOf), 3); val c = SessionControls(f.player)
        c.albumStep(-1); f.index = 0; c.albumStep(1); c.albumStep(-1)
        assertEquals(listOf("seekTo(0,0)", "seekTo(2,0)"), f.calls)
    }

    @Test fun whatTheScreensReadComesFromThePlayer() {
        val f = rig(5, 6, at = 1, source = "Playing from your feed"); val c = SessionControls(f.player)
        f.position = 4_000; f.duration = 90_000; f.playWhenReady = true; f.state = Player.STATE_BUFFERING
        assertEquals(listOf(1, "Playing from your feed", true, false, true, 4_000L, 90_000L, listOf(5L, 6L), 6L), listOf(c.index, c.source, c.wantsToPlay, c.playing, c.starting, c.positionMs, c.durationMs, c.queue.map { it.trackId }, c.current?.trackId))
    }
}
