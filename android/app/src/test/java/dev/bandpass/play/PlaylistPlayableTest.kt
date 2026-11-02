package dev.bandpass.play

import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.data.PlaylistTrack
import org.junit.Assert.assertEquals
import org.junit.Test

/** Feature spec item 15 "Over time": a track whose release becomes unplayable stays in the playlist, dimmed, and is not queued. */
class PlaylistPlayableTest {
    private fun track(id: Long, release: Long = 100) = PlaylistTrack("p", id, 7, "a", release, "Song $id", "Artist", "Album", 0, id.toInt(), 0)
    private fun release(id: Long, limit: Int, vararg tracks: Pair<Long, Boolean>) = Release("a$id", "a", id, id, 7, "Album", "Artist", "", 0, 0, 0,
        tracks.map { (t, ok) -> ReleaseTrack(t, "Song $t", 60.0, 1, ok) }, 0, limit, null, null, true, false)

    @Test fun aTrackThatIsNoLongerStreamableOrGoneSaysSoAndOneAtItsLimitToo() {
        val releases = mapOf("a100" to release(100, 3, 1L to true, 2L to false, 4L to true))
        val why = Tracks.unplayable(listOf(track(1), track(2), track(3), track(4), track(5, release = 200)), releases, plays = mapOf(4L to 3))
        assertEquals(mapOf(2L to "Unavailable", 3L to "Unavailable", 4L to "Play limit reached"), why)
    }
}
