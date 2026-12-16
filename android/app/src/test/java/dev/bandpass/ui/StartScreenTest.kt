package dev.bandpass.ui

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.data.RecRow
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import dev.bandpass.feed.PickList
import dev.bandpass.feed.PickNote
import dev.bandpass.feed.RadioStart
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecOrder
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.Recs
import dev.bandpass.feed.Selection
import dev.bandpass.feed.Start
import dev.bandpass.ui.theme.Tide
import dev.bandpass.ui.theme.TideTheme
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 036 AC-8, AC-10, AC-11 and decision 4: "Albums start on" on the lists, and "Radio albums start on" in Settings. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class StartScreenTest {
    @get:Rule val compose = createComposeRule()
    private val out = File(System.getProperty("user.dir"), "build/pick-shots").apply { mkdirs() }
    private fun shoot(name: String) = File(out, "$name.png").outputStream().use { compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    private val selected = SemanticsMatcher.expectValue(SemanticsProperties.Selected, true)
    private val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)

    private fun rows() = listOf(RecRow(1, 101, 1, "Album 1", "Artist 1", 0, 5, "bought by fans", false))
    private fun recs(start: StartUi?, order: RecOrder? = null) = RecsState("Like this", RecStanding(null, list = true), Recs.view(rows(), RecSelection(), RecFacts()), RecSelection(), order = order, start = start)
    private fun recList(s: RecsState, onSelect: () -> Unit = {}) = compose.setContent {
        TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) {
            RecList(s, heart = {}, playing = null, starting = null, onBack = {}, onRetry = {}, onSelect = { onSelect() }, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null)
        } }
    }

    @Test fun likeThisOffersFourAndMarksTheChoiceAsOneOfOne() {
        val picked = ArrayList<Start>()
        recList(recs(StartUi(PickList.Like, Start.Fit, connected = true) { picked += it }, RecOrder()))
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNodeWithText("Albums start on").assertIsDisplayed()
        assertEquals(listOf("First", "Featured", "Your taste", "Best fit"), listOf("First", "Featured", "Your taste", "Best fit").filter { compose.onAllNodesWithText(it).fetchSemanticsNodes().isNotEmpty() })
        assertEquals(1, compose.onAllNodes(radio and selected).fetchSemanticsNodes().size)
        compose.onNodeWithText("Best fit").assertIsDisplayed()
        compose.onNodeWithText("Featured").performClick()
        assertEquals(listOf(Start.Featured), picked)
        compose.onNodeWithText("Featured").assertHeightIsAtLeast(48.dp)                    // 44 dp targets at least
        shoot("1-like-sheet")
    }

    @Test fun forYouOffersBestFitOnceAsYourTasteAndAFilterResetLeavesTheChoice() {
        var selects = 0
        recList(recs(StartUi(PickList.ForYou, Start.Taste, connected = true)), onSelect = { selects++ })
        compose.onNodeWithContentDescription("Filters").performClick()
        assertEquals(0, compose.onAllNodesWithText("Best fit").fetchSemanticsNodes().size)
        assertEquals(1, compose.onAllNodesWithText("Your taste").fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription("Reset the filters").performClick()
        assertEquals(1, selects)                                                           // the filters were reset ...
        assertEquals(1, compose.onAllNodes(radio and selected).fetchSemanticsNodes().size) // ... and the choice stands
    }

    /** AC-11: Your taste and Best fit only on a connected device; a list with no picks says so. */
    @Test fun notConnectedOffersFirstAndFeaturedAndNoPicksYetSaysSo() {
        recList(recs(StartUi(PickList.Like, Start.Featured, connected = false, note = PickNote("No picks yet. Albums start on their featured track."))))
        compose.onNodeWithContentDescription("Filters").performClick()
        assertEquals(0, compose.onAllNodesWithText("Your taste").fetchSemanticsNodes().size + compose.onAllNodesWithText("Best fit").fetchSemanticsNodes().size)
        compose.onNodeWithText("No picks yet. Albums start on their featured track.").assertIsDisplayed()
        shoot("2-no-picks")
    }

    @Test fun aRadiosOwnSheetHasNoGroup() {
        recList(recs(null))
        compose.onNodeWithContentDescription("Filters").performClick()
        assertEquals(0, compose.onAllNodesWithText("Albums start on").fetchSemanticsNodes().size)
    }

    @Test fun theFeedSheetHasTheGroupApartFromTheFilters() {
        val view = FeedModel.view(emptyList(), emptyList(), Selection(), Facts(0))
        val picked = ArrayList<Start>()
        compose.setContent { TideTheme { FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection(), start = StartUi(PickList.Feed, Start.Featured, true) { picked += it }),
            heart = {}, playing = null, starting = null, onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {}) } }
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNodeWithText("Albums start on").assertIsDisplayed()
        compose.onNodeWithText("First").performClick()
        assertEquals(listOf(Start.First), picked)
        shoot("3-feed-sheet")
    }

    @Test fun anArtistPageHasAMenuBesideTheOrder() {
        val picked = ArrayList<Start>()
        val items = listOf(BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, 1_788_480_000L)).map(::BandItem)
        compose.setContent { TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) {
            val r = ListRanking.rank(items, ListSelection(), Known())
            BandScreen(BandState(Band(7, "Tirzah", "London", 0, Bands.Kind.Artist, emptyList(), items.map { it.release }), null, Status.Ready, r.items, 1, r.counts, ListSelection(), emptySet(),
                start = StartUi(PickList.Artist, Start.Featured, true, PickNote("No picks yet. Albums start on their featured track.")) { picked += it }),
                heart = {}, playing = null, starting = null, onBack = {}, onPlayAll = {}, onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onArtist = {})
        } } }
        compose.onNodeWithContentDescription("Order: Albums start on: Featured. Change the order").performClick()
        compose.onNodeWithText("First").performClick()
        assertEquals(listOf(Start.First), picked)
        compose.onNodeWithText("No picks yet. Albums start on their featured track.").assertIsDisplayed()
        shoot("4-artist")
    }

    @Test fun settingsHasOneRadioSettingOfThree() {
        val picked = ArrayList<RadioStart>()
        compose.setContent { TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) { AdminScreen(AdminState(0, 0, 0, background = true, version = "0.1.0", radio = RadioStart.Popular), now = 1, {}, {}, {}, {}, onRadioStart = { picked += it }) } } }
        compose.onNodeWithText("Radio albums start on").assertIsDisplayed()
        assertEquals(1, compose.onAllNodes(radio and selected).fetchSemanticsNodes().size)
        compose.onNodeWithText("Default").assertHeightIsAtLeast(48.dp)
        compose.onNodeWithText("Closest to the radio").performClick()
        assertEquals(listOf(RadioStart.Close), picked)
        compose.onNodeWithText("Popular track").assertIsDisplayed()
        shoot("5-settings")
    }
}
