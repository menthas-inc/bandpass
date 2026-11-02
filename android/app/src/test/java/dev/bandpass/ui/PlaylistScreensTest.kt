package dev.bandpass.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import dev.bandpass.data.PlaylistSummary
import dev.bandpass.data.PlaylistTrack
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Frames 02 to 04 and 09; AC-27, AC-28. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PlaylistScreensTest {
    @get:Rule val compose = createComposeRule()
    private val four = listOf("A", "B", "C", "D").mapIndexed { i, n -> PlaylistSummary("p$i", n, i, 0, 0, null) }
    private fun action(node: String, label: String) = compose.runOnIdle {
        compose.onNodeWithContentDescription(node).fetchSemanticsNode().config[SemanticsActions.CustomActions].first { it.label == label }.action()
    }

    @Test fun movingOneOfTheTopThreePinsTheNewOrder() {
        val pinned = mutableListOf<List<String>>()
        compose.setContent { PlaylistsScreen(four, {}, {}, {}, {}, { _, _ -> }, {}, onPin = { pinned += it }) }
        compose.onNodeWithText("On the player and in the car").assertExists()
        action("Reorder B", "Move down")
        assertEquals(listOf(listOf("p0", "p2", "p1")), pinned)
    }

    @Test fun aPlaylistBelowTheThreeCanBePutOnThePlayer() {
        val pinned = mutableListOf<List<String>>()
        compose.setContent { PlaylistsScreen(four, {}, {}, {}, {}, { _, _ -> }, {}, onPin = { pinned += it }) }
        val row = compose.onNodeWithText("D", useUnmergedTree = false).fetchSemanticsNode()
        compose.runOnIdle { row.config[SemanticsActions.CustomActions].first { it.label == "Put on the player" }.action() }
        assertEquals(listOf(listOf("p0", "p1", "p3")), pinned)
    }

    @Test fun deleteAsksFirst() {
        val deleted = mutableListOf<String>()
        compose.setContent { PlaylistsScreen(four, {}, {}, {}, {}, { _, _ -> }, { deleted += it.name }, {}) }
        val row = compose.onNodeWithText("A").fetchSemanticsNode()
        compose.runOnIdle { row.config[SemanticsActions.CustomActions].first { it.label == "Delete" }.action() }
        assertEquals(emptyList<String>(), deleted)
        compose.onNodeWithText("Delete A?").assertExists()
        compose.onNodeWithText("Delete").performClick()
        assertEquals(listOf("A"), deleted)
    }

    @Test fun aNewPlaylistNeedsAName() {
        val created = mutableListOf<String>()
        compose.setContent { PlaylistsScreen(emptyList(), {}, {}, { created += it }, {}, { _, _ -> }, {}, {}) }
        compose.onNodeWithText("No playlists yet", substring = true).assertExists()
        compose.onNodeWithText("Create").assertIsNotEnabled()
        compose.onNodeWithContentDescription("New playlist name").performTextInput("Road trip")
        compose.onNodeWithText("Create").assertIsEnabled().performClick()
        assertEquals(listOf("Road trip"), created)
    }

    @Test fun thePlayersTopThreeSayWhetherTheTrackIsInThem() {
        val pressed = mutableListOf<Int>()
        compose.setContent { PlayerPlaylists(listOf(PlayerSlot("Road trip", true), PlayerSlot("Night", false)), { pressed += it }, {}) }
        // The visible name is the label (Voice Access reads it); the state says whether the track is in it (UX review).
        val road = compose.onNodeWithText("Road trip").fetchSemanticsNode()
        assertEquals("In this playlist", road.config.getOrElseNullable(SemanticsProperties.StateDescription) { null })
        compose.onNodeWithText("Road trip").performClick()
        compose.onNodeWithText("Night").performClick()
        compose.onNodeWithContentDescription("More playlists").assertExists()
        assertEquals(listOf(0, 1), pressed)
    }

    @Test fun withNoPlaylistThePlayerOffersAddToPlaylist() {
        var more = 0
        compose.setContent { PlayerPlaylists(emptyList(), {}, { more++ }) }
        compose.onNodeWithText("Add to playlist").performClick()
        assertEquals(1, more)
    }

    @Test fun aPlaylistReordersAndRemovesWithoutDragging() {
        val moved = mutableListOf<Pair<Int, Int>>(); val removed = mutableListOf<Long>()
        val tracks = listOf(1L, 2L).map { PlaylistTrack("p0", it, 7, "a", 100, "Song $it", "Artist", "Album", 0, it.toInt(), 0) }
        compose.setContent { PlaylistScreen("Road trip", tracks, null, null, {}, {}, { a, b -> moved += a to b }, { removed += it.trackId }, {}, {}) }
        action("Reorder Song 1", "Move down")
        compose.onNodeWithContentDescription("Remove Song 2 from Road trip").performClick()
        assertEquals(listOf(0 to 1), moved)
        assertEquals(listOf(2L), removed)
        compose.onNodeWithText("2 tracks").assertExists()
    }

    @Test fun aTrackThatCanNoLongerPlayStaysDimmedAndCannotBePressed() {
        val played = mutableListOf<Int>()
        val tracks = listOf(1L, 2L).map { PlaylistTrack("p0", it, 7, "a", 100, "Song $it", "Artist", "Album", 0, it.toInt(), 0) }
        compose.setContent { PlaylistScreen("Road trip", tracks, null, null, {}, { played += it }, { _, _ -> }, {}, {}, {}, unplayable = mapOf(2L to "Unavailable")) }
        compose.onNodeWithText("Unavailable").assertExists()
        compose.onNodeWithText("Song 2").performClick()
        compose.onNodeWithText("Song 1").performClick()
        assertEquals(listOf(0), played)
    }

    @Test fun theSheetMarksWhereTheTrackAlreadyIs() {
        val toggled = mutableListOf<String>()
        compose.setContent { PlaylistSheet("Open", four, mapOf("p0" to 1), 1, { toggled += it.name }, {}, {}) }
        val a = compose.onNodeWithText("A").fetchSemanticsNode()
        assertEquals("In this playlist", a.config.getOrElseNullable(SemanticsProperties.StateDescription) { null })
        compose.onNodeWithText("B").performClick()
        assertEquals(listOf("B"), toggled)
    }

    @Test fun aPartlyAddedAlbumSaysHowMuchIsAlreadyThere() {
        compose.setContent { PlaylistSheet("Colourgrade", four, mapOf("p0" to 3), 12, {}, {}, {}) }
        compose.onNodeWithText("3 of 12 already in it", substring = true).assertExists()
    }
}
