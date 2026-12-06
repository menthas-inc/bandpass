package dev.bandpass.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.data.CollectionRow
import dev.bandpass.feed.ListCounts
import dev.bandpass.feed.ListSelection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 030 AC-8: a fan's page in Bandpass, opened from Fans to follow: who they are, their purchases as a feed with the feed's controls, and the way to follow them on Bandcamp. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FanPageScreenTest {
    @get:Rule val compose = createComposeRule()
    private val day = 86_400_000L
    private val now = 100 * day
    private fun row(i: Long) = CollectionRow("fan", "a$i", "a", i, 7, i, 0, 9, "Record $i", "Band", 3, true, false, 8, 0.0, "", (now - 3 * day) / 1000, i, 0, "Album")

    @Test fun whoTheyAreTheirPurchasesAndTheControls() {
        var followed = 0; var more = 0; var all = 0; val opened = ArrayList<String>(); val played = ArrayList<String>(); val liked = ArrayList<String>()
        var sel = ListSelection()
        compose.setContent {
            FanPageScreen(FanPageState("Ann B", "ann-1", 3920, listOf(row(1), row(2)), Status.Ready, more = true, held = 2, counts = ListCounts(2, 2, 2, 2)),
                playing = null, starting = null, now = now, onBack = {}, onFollow = { followed++ }, onOpen = { opened += it.key }, onPlay = { played += it.key }, onMore = { more++ },
                onSelect = { f -> sel = f(sel) }, onPlayAll = { all++ }, onLike = { liked += it.key })
        }
        compose.onNodeWithText("Ann B").assertIsDisplayed(); compose.onNodeWithText("@ann-1").assertIsDisplayed()
        compose.onNodeWithText("Follow on Bandcamp").performClick(); assertEquals(1, followed)
        compose.onNodeWithText("Play all").performClick(); assertEquals(1, all)
        compose.onNodeWithText("Record 2").performClick(); assertEquals(listOf("a2"), opened)
        compose.onNodeWithContentDescription("Play Record 1").performClick(); assertEquals(listOf("a1"), played)
        compose.onNodeWithContentDescription("More like this, Record 1").performClick(); assertEquals(listOf("a1"), liked)
        assertEquals(2, compose.onAllNodesWithText("Album · Bought 3 d ago", useUnmergedTree = true).fetchSemanticsNodes().size)
        compose.onNodeWithText("Unheard", substring = true).performClick(); assertTrue(sel.unheardOnly)
        compose.onNodeWithText("2 bought so far").assertIsDisplayed()
        compose.onNodeWithText("Read all").performClick(); assertEquals(1, more)
    }

    @Test fun readingAllSaysHowFarWithStop() {
        var stopped = 0
        compose.setContent { FanPageScreen(FanPageState("Ann B", "ann-1", 0, listOf(row(1)), Status.Ready, more = true, reading = 300), playing = null, starting = null, now = now,
            onBack = {}, onFollow = {}, onOpen = {}, onPlay = {}, onMore = {}, onStop = { stopped++ }) }
        compose.onNodeWithText("Reading 300 so far").assertIsDisplayed()
        compose.onNodeWithText("Read all").assertDoesNotExist()
        compose.onNodeWithText("Stop").performClick(); assertEquals(1, stopped)
    }

    /** The sort survives going into an album and back: the selection is saved with the screen's state. */
    @Test fun theSortIsSaveable() {
        val sel = ListSelection(dev.bandpass.feed.ListOrder.Random, reversed = true, albumsOnly = true, unheardOnly = true, seed = 42)
        val scope = object : androidx.compose.runtime.saveable.SaverScope { override fun canBeSaved(value: Any) = true }
        val saved = with(ListSelectionSaver) { scope.save(sel) }!!
        assertEquals(sel, ListSelectionSaver.restore(saved))
    }

    @Test fun readingAndTheEnd() {
        compose.setContent { FanPageScreen(FanPageState("Ann B", "ann-1", 0, emptyList(), Status.Loading, more = false), playing = null, starting = null, now = now,
            onBack = {}, onFollow = {}, onOpen = {}, onPlay = {}, onMore = {}) }
        compose.onNodeWithText("Reading their purchases…").assertIsDisplayed()
        compose.onNodeWithText("Read all").assertDoesNotExist()
    }
}
