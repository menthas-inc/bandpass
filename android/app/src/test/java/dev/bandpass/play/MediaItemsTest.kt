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
        // 034 AC-7: the radio a track plays from goes with the item, through the player and the kept queue; ids start at 0, and an older queue has none.
        val onRadio = r.copy(scene = 0, sceneName = "UK bass")
        assertEquals(onRadio, PlaybackService.refOf(PlaybackService.itemOf(onRadio)))
        assertEquals(listOf(onRadio.scene, null, null), listOf(onRadio.copy(queued = false), onRadio.copy(queued = true), onRadio.copy(scene = -1, queued = false)).map { it.radio })
        assertEquals(onRadio, SavedQueue.decode(SavedQueue("s", listOf(onRadio), 0, 0).encode())!!.items[0])
        // Spec 037: a guest's track stays one through the player and the kept queue; an older queue has none.
        assertEquals(true, PlaybackService.refOf(PlaybackService.itemOf(r.copy(guest = true)))!!.guest)
        assertEquals(false, PlaybackService.refOf(PlaybackService.itemOf(r))!!.guest)
        assertEquals(r.copy(guest = true), SavedQueue.decode(SavedQueue("s", listOf(r.copy(guest = true)), 0, 0).encode())!!.items[0])
        assertEquals(-1L, PlaybackService.refOf(PlaybackService.itemOf(r))!!.scene)
        assertEquals(-1L, SavedQueue.decode("""{"source":"s","items":[{"bandId":1,"type":"a","tralbumId":2,"trackId":3}],"index":0,"positionMs":0}""")!!.items[0].scene)
    }

    @Test fun onlyTrackRefsAreAccepted() {
        val ok = MediaItem.Builder().setMediaId(TrackRef(7, "a", 3, 5).uri).build()
        val bad = MediaItem.Builder().setMediaId("https://example.org/x.mp3").build()
        assertEquals(listOf(ok.mediaId), PlaybackService.accept(listOf(ok, bad)).map { it.localConfiguration!!.uri.toString() })
    }
}
