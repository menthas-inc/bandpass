package dev.bandpass.play

import androidx.media3.common.MediaItem
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** A controller can only queue bandpass:// tracks: anything else would be an arbitrary fetch (security review, slice A). */
@RunWith(RobolectricTestRunner::class)
class MediaItemsTest {
    @Test fun aLeadTrackStaysALeadTrackThroughTheQueue() {
        val r = TrackRef(7, "a", 3, 5, "t", "x", lead = true)
        assertEquals(true, PlaybackService.refOf(PlaybackService.itemOf(r))!!.lead)
        assertEquals(true, PlaybackService.refOf(PlaybackService.itemOf(r.copy(queued = true)))!!.queued)
        assertEquals(9L, PlaybackService.refOf(PlaybackService.itemOf(r.copy(albumId = 9)))!!.albumId)
        assertEquals(false, PlaybackService.refOf(PlaybackService.itemOf(r.copy(lead = false)))!!.lead)
        // 021: the list a play was started from rides with the ref; without one it is empty.
        assertEquals(Origins.FOR_YOU, PlaybackService.refOf(PlaybackService.itemOf(r.copy(origin = Origins.FOR_YOU)))!!.origin)
        assertEquals("", PlaybackService.refOf(PlaybackService.itemOf(r))!!.origin)
    }

    @Test fun onlyTrackRefsAreAccepted() {
        val ok = MediaItem.Builder().setMediaId(TrackRef(7, "a", 3, 5).uri).build()
        val bad = MediaItem.Builder().setMediaId("https://example.org/x.mp3").build()
        assertEquals(listOf(ok.mediaId), PlaybackService.accept(listOf(ok, bad)).map { it.localConfiguration!!.uri.toString() })
    }
}
