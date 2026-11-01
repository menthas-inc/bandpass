package dev.bandpass.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.data.FeedItem
import dev.bandpass.data.FeedRun
import dev.bandpass.data.Prefs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private fun item(key: String, date: Long, fans: String = "", thumbs: String = "", kinds: String = "fp", supporters: Int = 0) = FeedItem(
    key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, title = "T$key", artist = "A", artId = 0,
    featuredTrackId = 0, price = 0.0, currency = "", purchasable = true, preorder = false, supporters = supporters, streamableTracks = 1,
    newestStoryDate = date, kinds = kinds, fans = fans, thumbs = thumbs,
)

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE) // real text measurement, so sizes are true
class ScreensTest {
    @get:Rule val compose = createComposeRule()

    @Test fun storyLinePutsFollowedFansFirstAndCounts() {
        val line = FeedModel.line(item("a1", 1, fans = "5,6,7,8,9,10,11", thumbs = "5:50,6:60,7:70", supporters = 7), following = setOf(6, 7, 9))
        assertEquals("7 supporters · 3 you follow", line.text)
        assertTrue(line.avatars.first().contains("0000000060"))
        assertEquals("New release", FeedModel.line(item("a2", 1, kinds = "nr"), emptySet()).text)
    }

    @Test fun unheardOnlyHidesAnItemWithAHeardTrackAndAlbumsOnlyHidesTracks() {
        val items = listOf(item("a1", 30), item("t2", 20), item("a3", 10))
        assertEquals(2, FeedModel.view(items, emptyList(), heard = setOf("a1"), emptySet(), Prefs(unheardOnly = true)).shown)
        assertEquals(2, FeedModel.view(items, emptyList(), emptySet(), emptySet(), Prefs(albumsOnly = true)).shown)
        assertEquals(2, FeedModel.view(items, emptyList(), heard = setOf("a1"), emptySet(), Prefs()).unheardCount)
    }

    @Test fun theGapLineSitsBetweenRunsAndLoadsTheOneAbove() {
        val top = FeedRun(1, newest = 40, oldest = 25); val old = FeedRun(2, newest = 12, oldest = 5)
        val view = FeedModel.view(listOf(item("a1", 30), item("a2", 10)), listOf(top, old), emptySet(), emptySet(), Prefs())
        assertEquals(listOf("Row", "Gap", "Row"), view.entries.map { it::class.simpleName })
        var loaded: FeedRun? = null
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, false, false), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onUnheard = {}, onAlbums = {}, onOpen = {}, onPlay = {}, onLoad = { loaded = it })
        }
        compose.onNodeWithText("Older stories not loaded · Load").performClick()
        assertEquals(top, loaded)
    }

    @Test fun theAgeLineSaysRefreshingWhileARunIsGoing() {
        // The first fill takes hours; "Not updated yet" read as stuck (live pass, 2026-10-31).
        assertEquals("Refreshing…", FeedModel.age(0, 1_000, refreshing = true))
        assertEquals("Not updated yet", FeedModel.age(0, 1_000))
    }

    @Test fun homeShowsCountsAndTheGearOpensSettings() {
        var admin = false
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 14, emptyList(), owned = 1646, wished = 214), {}, {}, { admin = true }) }
        compose.onNodeWithText("1,646").assertIsDisplayed()
        compose.onNodeWithContentDescription("Settings").performClick()
        assertTrue(admin)
    }

    @Test fun adminResetsAndLogsOutAndSaysWhenPaused() {
        var reset = false; var out = false
        compose.setContent { AdminScreen(AdminState(12, 340, pausedUntil = 2_000_000, background = true, version = "0.1.0"), now = 1_000_000, {}, { reset = true }, {}, { out = true }) }
        compose.onNodeWithText("Reset pacing").performClick()
        compose.onNodeWithText("Log out of Bandcamp").performClick()
        assertTrue(reset && out)
        compose.onNodeWithText("until", substring = true).assertIsDisplayed()
    }

    @Test fun anUnstreamableTrackSaysWhyAndDoesNotPlay() {
        val played = mutableListOf<Long>()
        val r = Release("a1", "a", 1, 1, 7, "Colourgrade", "Tirzah", "Domino", 0, 0, 0,
            listOf(ReleaseTrack(1, "Open", 60.0, 1, true), ReleaseTrack(2, "Sleeping", 0.0, 2, false)), 1, 0, null, null, true, preorder = true)
        compose.setContent { AlbumScreen(AlbumState(r, Status.Ready, highlight = 1, null, null, emptyMap()), {}, { _, _ -> }, {}, {}, { played += it }, {}) }
        compose.onNodeWithText("Preorder").assertIsDisplayed()
        compose.onNodeWithText("Sleeping").performClick()
        compose.onNodeWithText("Open").performClick()
        assertEquals(listOf(1L), played)
    }
}
