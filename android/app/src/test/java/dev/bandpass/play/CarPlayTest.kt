package dev.bandpass.play

import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What a play request from a controller turns into (AC-3, AC-31; code review, slice C). */
@RunWith(RobolectricTestRunner::class)
class CarPlayTest {
    private val ref = TrackRef(7, "a", 100, 5, "Open", "Tirzah")
    private fun search(q: String) = MediaItem.Builder().setRequestMetadata(MediaItem.RequestMetadata.Builder().setSearchQuery(q).build()).build()
    private val treePress = MediaItem.Builder().setMediaId("${ref.uri}?in=owned").build()
    private val fromTheApp = PlaybackService.itemOf(ref)

    @Test fun aLapsedSessionRefusesEveryNewPlay() {
        assertEquals(CarPlay.Refuse, CarPlay.decide(lapsed = true, mayBrowse = true, listOf(fromTheApp)))
        assertEquals(CarPlay.Refuse, CarPlay.decide(lapsed = true, mayBrowse = true, listOf(search("four tet"))))
    }

    /** Spec 037 AC-2: a guest's radio plays with nobody logged in; one fan's item among them and nothing starts, as before. */
    @Test fun aGuestsRadioPlaysWithNobodyLoggedIn() {
        val guests = PlaybackService.itemOf(ref.copy(guest = true))
        assertEquals(CarPlay.AsGiven, CarPlay.decide(lapsed = true, mayBrowse = true, listOf(guests, guests)))
        assertEquals(CarPlay.Refuse, CarPlay.decide(lapsed = true, mayBrowse = true, listOf(guests, fromTheApp)))
        assertEquals(CarPlay.Refuse, CarPlay.decide(lapsed = true, mayBrowse = true, emptyList()))
    }

    @Test fun aVoiceAskSearchesAndAnEmptyOneResumes() {
        assertEquals(CarPlay.Search("four tet"), CarPlay.decide(false, true, listOf(search("four tet"))))
        assertEquals(CarPlay.Resume, CarPlay.decide(false, true, listOf(search(""))))
    }

    @Test fun aPressInTheTreeExpandsAndTheAppsOwnItemsPlayAsGiven() {
        assertEquals(CarPlay.Expand(treePress.mediaId), CarPlay.decide(false, true, listOf(treePress)))
        assertEquals(CarPlay.AsGiven, CarPlay.decide(false, true, listOf(fromTheApp)))
        assertEquals(CarPlay.AsGiven, CarPlay.decide(false, true, listOf(fromTheApp, treePress)))
        // A titled item from the tree is still one of ours to play as given.
        assertEquals(CarPlay.AsGiven, CarPlay.decide(false, true, listOf(treePress.buildUpon().setMediaMetadata(MediaMetadata.Builder().setTitle("x").build()).build())))
    }

    @Test fun aControllerThatMayNotBrowseNeverMakesUsSearchOrRead() {
        // A trusted third party (any notification listener) must not drive Bandcamp calls on the person's session (host-page review).
        assertEquals(CarPlay.AsGiven, CarPlay.decide(false, mayBrowse = false, listOf(search("four tet"))))
        assertEquals(CarPlay.AsGiven, CarPlay.decide(false, mayBrowse = false, listOf(treePress)))
    }
}
