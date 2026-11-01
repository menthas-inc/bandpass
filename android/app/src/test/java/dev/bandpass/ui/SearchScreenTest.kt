package dev.bandpass.ui

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import dev.bandpass.bandcamp.Search
import dev.bandpass.bandcamp.SearchHit
import dev.bandpass.feed.SearchState
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Search (frame 10; feature spec item 9; AC-15). */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SearchScreenTest {
    @get:Rule val compose = createComposeRule()
    private val hits = listOf(
        SearchHit(Search.Kind.Label, 1, "Warp Records", 1, "Warp Records", 0, 0, 0),
        SearchHit(Search.Kind.Album, 2, "Colourgrade", 7, "Tirzah", 0, 9, 0),
        SearchHit(Search.Kind.Track, 3, "Gravity", 7, "Tirzah", 2, 9, 0),
    )

    private fun show(s: SearchState, events: MutableList<String>) = compose.setContent {
        SearchScreen(s, heart = {}, playing = null, starting = null, onBack = {}, onType = { events += "type $it" }, onChip = { events += "chip ${it.name}" },
            onRetry = {}, onBand = { events += "band ${it.bandId}" }, onAlbum = { events += "album ${it.id}" }, onTrack = { events += "track ${it.id}" })
    }

    @Test fun typingAsksAndEachResultOpensOrPlays() {
        val events = mutableListOf<String>()
        show(SearchState("tir", hits = hits, asked = true), events)
        compose.onNodeWithText("tir").performTextInput("z")
        compose.onNodeWithText("Warp Records").performClick()
        compose.onNodeWithText("Colourgrade").performClick()
        compose.onNodeWithContentDescription("Play Gravity").performClick()
        compose.onNode(hasText("Labels") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)).performClick() // the chip, not the section head
        // The test's caret sits at the start, so the typed letter lands first: what matters is that typing asks.
        assertEquals(listOf("type ztir", "band 1", "album 2", "track 3", "chip Labels"), events)
    }

    @Test fun inFlightIsQuietAndNothingFoundSaysSo() {
        show(SearchState("zzzz", busy = true), mutableListOf())
        compose.onNodeWithText("Searching…").assertIsDisplayed()
    }

    @Test fun noResultsSaysSo() {
        show(SearchState("zzzz", asked = true), mutableListOf())
        compose.onNodeWithText("No results for “zzzz”").assertIsDisplayed()
    }
}
