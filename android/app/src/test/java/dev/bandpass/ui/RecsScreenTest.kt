package dev.bandpass.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import dev.bandpass.data.RecRow
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.Recs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import androidx.compose.ui.test.onAllNodesWithContentDescription

/** Spec 021 (AC-2, AC-6, AC-9, AC-13; item 15): a list of recommendations as a screen, its sheet, and a row taken out. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RecsScreenTest {
    @get:Rule val compose = createComposeRule()
    // No art id: a row with one asks Bandcamp's image host for its cover, and a test must not (it also aborts the test JVM's decoder).
    private fun row(rank: Int, new: Boolean = false) = RecRow(rank, 100L + rank, rank.toLong(), "Album $rank", "Artist $rank", 0, 5, "bought by fans who buy what you buy", new)
    private val rows = listOf(row(1), row(2, new = true), row(3))
    private fun state(sel: RecSelection = RecSelection(), facts: RecFacts = RecFacts(), hidden: Int = 0, standing: RecStanding = RecStanding(null, list = true), of: List<RecRow> = rows) =
        RecsState("For you", standing, Recs.view(of, sel, facts), sel, hidden)

    private class Seen { var opened: RecRow? = null; var played: RecRow? = null; var queued: RecRow? = null; var heard: RecRow? = null; val hid = ArrayList<RecRow>(); var cleared = 0; var retried = 0; var back = 0 }
    private fun show(s: RecsState, seen: Seen = Seen(), hide: Boolean = true): Seen {
        compose.setContent {
            var st by remember { mutableStateOf(s) }
            RecList(st, heart = {}, playing = null, starting = null, onBack = { seen.back++ }, onRetry = { seen.retried++ },
                onSelect = { f -> val next = f(st.selection); st = st.copy(selection = next, view = Recs.view(rows, next, RecFacts())) },
                onOpen = { seen.opened = it }, onPlay = { seen.played = it }, onQueue = { seen.queued = it }, onMarkHeard = { seen.heard = it },
                onHide = if (hide) { r -> seen.hid.add(r) } else null, onClearHidden = { seen.cleared++ })
        }
        return seen
    }
    private val actions = SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions)
    private fun rowNode(title: String) = compose.onNode(actions and hasAnyDescendant(hasText(title)), useUnmergedTree = true)
    private fun labels(title: String) = rowNode(title).fetchSemanticsNode().config.getOrNull(SemanticsActions.CustomActions).orEmpty().map { it.label }

    @Test fun theListDrawsItsHeadingNoteResultLineAndARowWithItsReason() {
        val seen = show(state(standing = RecStanding("Last built 12 Nov", list = true)))
        compose.onNodeWithText("For you").assertIsDisplayed()
        compose.onNodeWithText("Last built 12 Nov").assertIsDisplayed()
        compose.onNodeWithText("3 of 3 albums").assertIsDisplayed()
        compose.onNodeWithText("Artist 1").assertIsDisplayed()
        assertEquals(3, compose.onAllNodesWithText("bought by fans who buy what you buy").fetchSemanticsNodes().size)
        compose.onNodeWithText("Album 2").performClick()
        assertEquals(rows[1], seen.opened)                              // the row's own press opens the album
        assertEquals(0, compose.onAllNodesWithContentDescription("Add Album 1 to the queue").fetchSemanticsNodes().size)   // 2026-12-05: no queue icon; by name it stays
        compose.onNodeWithContentDescription("Mark Album 3 as heard").performClick(); assertEquals(rows[2], seen.heard)
        compose.onNodeWithContentDescription("Back").performClick(); assertEquals(1, seen.back)
    }

    @Test fun aRowOffersItsActionsByNameAndNotForMeOnlyWhereARowCanBeHidden() {
        val seen = show(state())
        assertEquals(listOf("Add to the queue", "Mark as heard", "Not for me"), labels("Album 1"))   // the one that takes the row away comes last
        rowNode("Album 1").fetchSemanticsNode().config[SemanticsActions.CustomActions].first { it.label == "Not for me" }.action()
        assertEquals(listOf(rows[0]), seen.hid)
    }

    @Test fun aSecondSourcesListHasNoNotForMe() {
        show(state(), hide = false)
        assertEquals(listOf("Add to the queue", "Mark as heard"), labels("Album 1"))
    }

    @Test fun aSwipeToTheLeftPastHalfTheRowHidesItAndOneToTheRightDoesNot() {
        val seen = show(state())
        rowNode("Album 2").performTouchInput { swipeRight() }
        compose.waitForIdle(); assertEquals(emptyList<RecRow>(), seen.hid)
        rowNode("Album 2").performTouchInput { swipeLeft() }
        compose.waitForIdle(); assertEquals(listOf(rows[1]), seen.hid)
    }

    @Test fun theSheetHoldsTheThreeFiltersWithCountsAndTheHiddenLineAndClearAsksFirst() {
        val seen = show(state(hidden = 12))
        compose.onNodeWithContentDescription("Filters").performClick()
        for (name in listOf("Unheard only", "New to me", "New releases only")) compose.onNodeWithText(name).assertIsDisplayed()
        compose.onNodeWithText("New releases only").performClick()
        compose.onNodeWithText("Hidden 12").assertIsDisplayed()
        compose.onNodeWithText("Clear").performClick()
        compose.onNodeWithText("Clear all 12 hidden releases and fans?").assertIsDisplayed(); compose.onNodeWithText("This clears them on every device.").assertIsDisplayed()
        assertEquals(0, seen.cleared)
        compose.onNodeWithText("Cancel").performClick(); assertEquals(0, seen.cleared)
        compose.onNodeWithText("Clear").performClick()
        compose.onAllNodesWithText("Clear").onLast().performClick()
        assertEquals(1, seen.cleared)
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onNodeWithText("1 of 3 albums").assertIsDisplayed()       // New releases only was switched on in the sheet
    }

    /** The live pass, 2026-11-19: with one entry the question read "Clear all 1 hidden releases and fans?". */
    @Test fun withOneEntryHiddenTheQuestionIsInTheSingular() {
        show(state(hidden = 1))
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNodeWithText("Hidden 1").assertIsDisplayed()
        compose.onNodeWithText("Clear").performClick()
        compose.onNodeWithText("Clear the one hidden release or fan?").assertIsDisplayed()
    }

    @Test fun withNothingHiddenThereIsNoHiddenLine() {
        show(state())
        compose.onNodeWithContentDescription("Filters").performClick()
        assertTrue(compose.onAllNodesWithText("Clear").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithText("Hidden 0").fetchSemanticsNodes().isEmpty())
    }

    @Test fun eachStateDrawsItsLine() {
        var seen = show(state(standing = RecStanding("The server did not answer", list = false, retry = true), of = emptyList()))
        compose.onNodeWithText("The server did not answer").assertIsDisplayed()
        compose.onNodeWithText("Retry").performClick(); assertEquals(1, seen.retried)
        assertFalse(seen.hid.isNotEmpty())
    }

    @Test fun noListNothingLeftAndFiltersThatKeepNothing() {
        compose.setContent {
            androidx.compose.foundation.layout.Column {
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.weight(1f)) { RecList(state(standing = RecStanding("No list yet.", list = false), of = emptyList()), {}, null, null, {}, {}, {}, {}, {}, {}, {}, null, {}) }
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.weight(1f)) { RecList(state(facts = RecFacts(hidden = setOf("a101", "a102", "a103"))), {}, null, null, {}, {}, {}, {}, {}, {}, {}, null, {}) }
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.weight(1f)) { RecList(state(sel = RecSelection(newOnly = true), of = listOf(row(1))), {}, null, null, {}, {}, {}, {}, {}, {}, {}, null, {}) }
                androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.weight(1f)) { RecList(state(standing = RecStanding(null, list = false, loading = true), of = emptyList()), {}, null, null, {}, {}, {}, {}, {}, {}, {}, null, {}) }
            }
        }
        compose.onNodeWithText("No list yet.").assertIsDisplayed()
        compose.onNodeWithText("Nothing left in this list. It is rebuilt every night.").assertIsDisplayed()
        compose.onNodeWithText("Nothing left under these filters").assertIsDisplayed()
        compose.onNodeWithText("Clear filters").assertIsDisplayed()
        compose.onNodeWithText("Loading…").assertIsDisplayed()
    }
}
