package dev.bandpass.ui

import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import dev.bandpass.feed.SceneHit
import dev.bandpass.feed.Scenes
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 032 AC-2, AC-5, AC-7, AC-9: the Radio screen. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RadioScreenTest {
    @get:Rule val compose = createComposeRule()
    private val hits = listOf(SceneHit(3, "Detroit techno", "Machine grooves", true, 40), SceneHit(2, "Groove house", "", false))

    private fun show(s: RadioState, events: MutableList<String>) = compose.setContent {
        RadioScreen(s, onBack = {}, onType = { events += "type $it" }, onRetry = { events += "retry" }, onOpen = { events += "open ${it.id}" }, onPlay = { events += "play ${it.id}" })
    }

    @Test fun ownScenesSayTheirCountAndEveryRowOpensAndPlays() {
        val events = ArrayList<String>()
        show(RadioState("", hits, null, failed = false, enabled = true), events)
        compose.onNode(hasContentDescription("Detroit techno, Machine grooves, your scene, 40 of your albums") and hasClickAction()).assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Groove house").performClick()
        compose.onNodeWithContentDescription("Play Detroit techno").performClick()
        compose.onNodeWithContentDescription("Play Groove house").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNode(hasSetTextAction()).performTextInput("detr")
        assertEquals(listOf("open 3", "open 2", "play 3", "play 2", "type detr"), events)
    }

    @Test fun eachStateSaysItsLine() {
        val events = ArrayList<String>()
        show(RadioState("", emptyList(), Scenes.LOADING, failed = true, enabled = false), events)
        // The audit, 2026-12-14: a failed ask is said once; "Finding scenes…" is not drawn under it.
        compose.onNodeWithText(Scenes.AWAY).assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText(Scenes.LOADING).fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription("Search scenes").assertIsNotEnabled()
        compose.onNodeWithText("Retry").performClick()
        assertEquals(listOf("retry"), events)
    }

    @Test fun nothingMatchingOffersToClearTheSearch() {
        val events = ArrayList<String>()
        show(RadioState("dub techn", emptyList(), null, failed = false, enabled = true, nothing = true), events)
        compose.onNodeWithText("No scene matches “dub techn”").assertIsDisplayed()
        compose.onNodeWithText("Clear the search").performClick()
        assertEquals(listOf("type "), events)
    }

    @Test fun theSceneThatPlaysSaysPause() {
        show(RadioState("", hits, null, failed = false, enabled = true, playing = 2, sounding = true), ArrayList())
        compose.onNodeWithContentDescription("Pause Groove house").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play Detroit techno").assertIsDisplayed()
    }
}
