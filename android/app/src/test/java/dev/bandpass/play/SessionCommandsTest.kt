package dev.bandpass.play

import androidx.test.core.app.ApplicationProvider
import dev.bandpass.R
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-28, AC-30, AC-31: the heart, then the top three, the same on the lock screen and in the car. */
@RunWith(RobolectricTestRunner::class)
class SessionCommandsTest {
    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    @Test fun withNoPlaylistOnlyTheHeartIsThere() {
        val b = NowPlaying.buttons(context, heartOn = false, slots = emptyList())
        assertEquals(listOf(PlaybackService.HEART), b.map { it.sessionCommand!!.customAction })
    }

    @Test fun theTopThreeFollowTheHeartInOrderWithTheirNumberedIcons() {
        val b = NowPlaying.buttons(context, heartOn = true, slots = listOf(NowPlaying.Slot("p1", "Road trip", false), NowPlaying.Slot("p2", "Night", false)))
        assertEquals(listOf(PlaybackService.HEART, NowPlaying.PLAYLIST + 0, NowPlaying.PLAYLIST + 1), b.map { it.sessionCommand!!.customAction })
        assertEquals(listOf("Add to Road trip", "Add to Night"), b.drop(1).map { it.displayName.toString() })
        assertEquals(listOf(R.drawable.ic_playlist_slot_1, R.drawable.ic_playlist_slot_2), b.drop(1).map { it.iconResId })
    }

    @Test fun aPlaylistThatHoldsTheTrackReadsInItsNameWithACheck() {
        val b = NowPlaying.buttons(context, heartOn = false, slots = listOf(NowPlaying.Slot("p1", "Road trip", true)))
        assertEquals("In Road trip", b[1].displayName.toString())
        assertEquals(R.drawable.ic_check, b[1].iconResId)
    }

    /** Spec 037 AC-3: no heart and no playlists on the lock screen or in the car for a guest's track, until the session is In. */
    @Test fun aGuestsTrackHasNoButtons() {
        val slots = listOf(NowPlaying.Slot("p1", "Road trip", false))
        val fan = TrackRef(7, "a", 3, 5)
        assertEquals(emptyList<String>(), NowPlaying.buttonsFor(context, fan.copy(guest = true), signedIn = false, heartOn = false, slots = slots).map { it.sessionCommand!!.customAction })
        assertEquals(listOf(PlaybackService.HEART, NowPlaying.PLAYLIST + 0), NowPlaying.buttonsFor(context, fan.copy(guest = true), signedIn = true, heartOn = false, slots = slots).map { it.sessionCommand!!.customAction })
        assertEquals(listOf(PlaybackService.HEART, NowPlaying.PLAYLIST + 0), NowPlaying.buttonsFor(context, fan, signedIn = false, heartOn = false, slots = slots).map { it.sessionCommand!!.customAction })
        assertEquals(listOf(PlaybackService.HEART), NowPlaying.buttonsFor(context, null, signedIn = false, heartOn = false, slots = emptyList()).map { it.sessionCommand!!.customAction })
    }

    @Test fun onlyThreeSlotsEverShow() {
        val four = (1..4).map { NowPlaying.Slot("p$it", "P$it", false) }
        assertEquals(4, NowPlaying.buttons(context, false, four).size)
    }
}
