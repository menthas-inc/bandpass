package dev.bandpass.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import dev.bandpass.play.TrackRef
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.swipe
import androidx.compose.ui.test.click

/** AC-18 to AC-23: the ring on a press only, the scrubber seeks for touch and TalkBack, the failure line, the queue. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE) // real text measurement, so sizes are true
class PlayerScreenTest {
    @get:Rule val compose = createComposeRule()
    private val ref = TrackRef(7, "a", 3, 5, "Night Swimmer", "Tirzah", 0, "Colourgrade")
    private fun state(starting: Boolean = false, note: String? = null) = PlayerState(ref, "Playing from your feed", playing = true, starting = starting, positionMs = 60_000, durationMs = 240_000, note = note)

    /** 034 AC-7: on a radio's track only, beside More like this or without it. */
    @Test fun aRadiosTrackCanBeSaidNotToBelong() {
        var r by mutableStateOf(ref); var like by mutableStateOf<(() -> Unit)?>(null); var said = 0
        compose.setContent { PlayerScreen(state().copy(ref = r), {}, {}, {}, {}, {}, {}, {}, {}, onLike = like, onMisfit = { said++ }) }
        assertTrue(compose.onAllNodesWithContentDescription("More for Night Swimmer").fetchSemanticsNodes().isEmpty())
        r = ref.copy(scene = 0, sceneName = "UK bass")
        compose.onNodeWithContentDescription("More for Night Swimmer").performClick()
        assertTrue(compose.onAllNodesWithText("More like this album").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Doesn't belong").performClick(); assertEquals(1, said)
        r = ref.copy(scene = 0, sceneName = "UK bass", queued = true)
        compose.onNodeWithContentDescription("More for Night Swimmer").performClick()
        compose.onNodeWithText("Doesn't belong").performClick(); assertEquals(2, said)
        r = ref; like = {}
        compose.onNodeWithContentDescription("More for Night Swimmer").performClick()
        compose.onNodeWithText("More like this album").assertIsDisplayed()
        assertTrue(compose.onAllNodesWithText("Doesn't belong").fetchSemanticsNodes().isEmpty())
    }

    /** Spec 037 AC-3: the guest's player keeps Queue, Share and the transport, and loses the heart's company: playlists, the menu, the links, the turn. */
    @Test fun aGuestsPlayerHasNoPlaylistsMenuLinksOrTurn() {
        val said = mutableListOf<String>()
        compose.setContent { PlayerScreen(state(), {}, {}, { said += "queue" }, {}, {}, {}, {}, {}, onArtist = { said += "artist" }, onAlbum = { said += "album" }, onShare = { said += "share" }, onTracks = { said += "turn" }, guest = true) }
        compose.onNodeWithText("Night Swimmer").performClick()
        compose.onNodeWithText("Tirzah").performClick()
        compose.onNodeWithText("Colourgrade").performClick()
        compose.onNodeWithContentDescription("Cover of Colourgrade").performClick()
        assertEquals(emptyList<String>(), said)
        assertTrue(compose.onAllNodesWithText("Add to playlist").fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodesWithContentDescription("More for Night Swimmer").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithContentDescription("Queue").performClick()
        compose.onNodeWithContentDescription("Share Night Swimmer").performClick()
        assertEquals(listOf("queue", "share"), said)
        compose.onNodeWithContentDescription("Position").assertIsDisplayed()
    }

    // The person, 2026-11-03: the names are links (feature spec item 12: artist and album as links).
    @Test fun theTitleAndAlbumOpenTheAlbumAndTheArtistTheirPage() {
        val opened = mutableListOf<String>()
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, {}, {}, onArtist = { opened += "artist" }, onAlbum = { opened += "album" }) }
        compose.onNodeWithText("Night Swimmer").performClick()
        compose.onNodeWithText("Tirzah").performClick()
        compose.onNodeWithText("Colourgrade").performClick()
        assertEquals(listOf("album", "artist", "album"), opened)
    }

    // The person, 2026-11-03: a feed's album plays its featured track, which is not the same as a single bought track.
    @Test fun thePlayerSaysWhetherItIsASingleTrackOrFromAnAlbum() {
        var r by mutableStateOf(ref.copy(lead = true))
        compose.setContent { PlayerScreen(state().copy(ref = r), {}, {}, {}, {}, {}, {}, {}, {}) }
        compose.onNodeWithText("Featured track · from an album").assertIsDisplayed()
        // The word of the pick says how the track was chosen.
        for ((how, label) in listOf("first" to "First track", "taste" to "Your taste", "fit" to "Best fit", "bought" to "Popular track", "close" to "Closest to the radio", "featured" to "Featured track")) {
            r = ref.copy(lead = true, how = how)
            compose.onNodeWithText("$label · from an album").assertIsDisplayed()
        }
        r = ref
        compose.onNodeWithText("From the album").assertIsDisplayed()
        r = ref.copy(type = "t", tralbumId = 5, album = "")
        compose.onNodeWithText("Single track").assertIsDisplayed()
        // A track bought from an album is not a single.
        r = ref.copy(type = "t", tralbumId = 5, album = "", albumId = 9)
        compose.onNodeWithText("From the album").assertIsDisplayed()
    }

    // The person, 2026-11-03: skip from the lists themselves.
    // The person, 2026-11-03: scrub without opening the player.
    @Test fun theMiniPlayerSeeksAndShowsItsTimes() {
        val sought = mutableListOf<Long>()
        compose.setContent { MiniPlayer(state(), heart = {}, onExpand = {}, onPlayPause = {}, onSeek = { sought += it }) }
        compose.onNodeWithText("1:00").assertIsDisplayed()
        compose.onNodeWithText("4:00").assertIsDisplayed()
        compose.onNodeWithContentDescription("Position").performSemanticsAction(SemanticsActions.SetProgress) { it(0.5f) }
        assertEquals(listOf(120_000L), sought)
    }

    @Test fun theMiniPlayerSkipsBothWays() {
        val pressed = mutableListOf<String>()
        compose.setContent { MiniPlayer(state(), heart = {}, onExpand = {}, onPlayPause = {}, onPrevious = { pressed += "previous" }, onNext = { pressed += "next" }) }
        compose.onNodeWithContentDescription("Next").performClick()
        compose.onNodeWithContentDescription("Previous").performClick()
        assertEquals(listOf("next", "previous"), pressed)
    }

    // The person, 2026-11-03: as large as the screen allows, with a small margin.
    @Test fun theCoverFillsTheWidthBarASmallMargin() {
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, {}, {}) }
        val cover = compose.onNodeWithTag("cover", useUnmergedTree = true).getBoundsInRoot()
        assertEquals(12f, cover.left.value, 1f)
        assertEquals(387f, (cover.right - cover.left).value, 1f) // 411 less 12 on each side
    }

    // The person, 2026-11-03: share everywhere the heart is.
    @Test fun aHeartCarriesItsShareButton() {
        var shared = 0
        compose.setContent { WithShare("Night Swimmer", { shared++ }) { Heart(dev.bandpass.play.Hearts.State.Off, "Night Swimmer", {}) } }
        compose.onNodeWithContentDescription("Share Night Swimmer").performClick()
        assertEquals(1, shared)
    }

    // The person, 2026-11-19: the cover turns over to the album's tracks; a tap plays one, the switch at its top right turns it back.
    @Test fun theCoverTurnsToItsTracksAndItsSwitchTurnsItBack() {
        val rel = dev.bandpass.bandcamp.Release("a3", "a", 3, 0, 5, "Colourgrade", "Tirzah", "", 0, 0, 0,
            listOf(dev.bandpass.bandcamp.ReleaseTrack(5, "Night Swimmer", 200.0, 1, true), dev.bandpass.bandcamp.ReleaseTrack(6, "Tectonic", 180.0, 2, true)),
            7, 0, null, null, false, false)
        var asked = 0; val played = mutableListOf<Long>(); var nexts = 0
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, { nexts++ }, {}, {}, back = CoverBack(rel), onTracks = { asked++ }, onPlayTrack = { played += it }) }
        assertEquals(0, compose.onAllNodesWithText("Tectonic").fetchSemanticsNodes().size)
        compose.onNodeWithTag("cover", useUnmergedTree = true).performClick()
        compose.onNodeWithText("Tectonic").performClick()
        assertEquals(listOf(6L), played)
        assertEquals(1, asked)
        // The controls outside the card work as ever and leave the tracks showing (the person, 2026-11-19).
        compose.onNodeWithContentDescription("Next").performClick()
        assertEquals(1, nexts)
        compose.onNodeWithText("Tectonic").assertIsDisplayed()
        compose.onNodeWithContentDescription("Show the cover").performClick()
        assertEquals(0, compose.onAllNodesWithText("Tectonic").fetchSemanticsNodes().size)
    }

    // The person, 2026-12-05: with the tracks of a one-track album showing, a tap on the empty card turns it back, as the switch does.
    @Test fun aTapOnTheEmptyPartOfTheTracksTurnsTheCardBack() {
        val rel = dev.bandpass.bandcamp.Release("a3", "a", 3, 0, 5, "Colourgrade", "Tirzah", "", 0, 0, 0,
            listOf(dev.bandpass.bandcamp.ReleaseTrack(5, "Night Swimmer", 200.0, 1, true)), 7, 0, null, null, false, false)
        val played = mutableListOf<Long>()
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, {}, {}, back = CoverBack(rel), onPlayTrack = { played += it }) }
        compose.onNodeWithTag("cover", useUnmergedTree = true).performClick()
        compose.onNodeWithContentDescription("Show the cover").assertIsDisplayed()
        compose.onNodeWithTag("cover", useUnmergedTree = true).performTouchInput { click(bottomCenter - androidx.compose.ui.geometry.Offset(0f, 40f)) }
        assertEquals(0, compose.onAllNodesWithContentDescription("Show the cover").fetchSemanticsNodes().size)
        assertEquals(emptyList<Long>(), played)
    }

    // The person, 2026-12-05: a swipe across the cover is Next to the left and Previous to the right; a short one is neither.
    @Test fun aSwipeAcrossTheCoverSkipsInTheQueue() {
        var nexts = 0; var previous = 0
        compose.setContent { PlayerScreen(state(), {}, {}, {}, { previous++ }, {}, { nexts++ }, {}, {}) }
        val cover = compose.onNodeWithTag("cover", useUnmergedTree = true)
        // Inside the cover's edges: the cover is drawn 12 dp past the area that takes the gesture.
        cover.performTouchInput { swipeLeft(startX = width * 0.85f, endX = width * 0.15f) }
        assertEquals(1 to 0, nexts to previous)
        cover.performTouchInput { swipeRight(startX = width * 0.15f, endX = width * 0.85f) }
        assertEquals(1 to 1, nexts to previous)
        cover.performTouchInput { swipe(center, center + androidx.compose.ui.geometry.Offset(30f, 0f)) }
        assertEquals(1 to 1, nexts to previous)
    }

    // The person, 2026-11-19: a next track from the same album keeps the tracks; one from elsewhere shows its own cover.
    @Test fun theCoverComesBackWhenPlayLeavesTheAlbum() {
        val rel = dev.bandpass.bandcamp.Release("a3", "a", 3, 0, 5, "Colourgrade", "Tirzah", "", 0, 0, 0,
            listOf(dev.bandpass.bandcamp.ReleaseTrack(5, "Night Swimmer", 200.0, 1, true), dev.bandpass.bandcamp.ReleaseTrack(6, "Tectonic", 180.0, 2, true)),
            7, 0, null, null, false, false)
        var r by mutableStateOf(ref)
        compose.setContent { PlayerScreen(state().copy(ref = r), {}, {}, {}, {}, {}, {}, {}, {}, back = CoverBack(rel)) }
        compose.onNodeWithTag("cover", useUnmergedTree = true).performClick()
        r = ref.copy(trackId = 6, title = "Tectonic")
        compose.onNodeWithText("Night Swimmer").assertIsDisplayed()
        r = ref.copy(type = "a", tralbumId = 9, trackId = 99, title = "Elsewhere")
        assertEquals(0, compose.onAllNodesWithText("Night Swimmer").fetchSemanticsNodes().size)
    }

    // The person, 2026-11-19: the back's header carries the year and how many bought it.
    @Test fun theBackSaysTheYearAndTheBuyersOrThatItCouldNotOpen() {
        val rel = dev.bandpass.bandcamp.Release("a3", "a", 3, 0, 5, "Colourgrade", "Tirzah", "", 0, 0, 1_622_505_600,
            listOf(dev.bandpass.bandcamp.ReleaseTrack(5, "Night Swimmer", 200.0, 1, true)), 5, 0, null, null, false, false)
        var back by mutableStateOf<CoverBack?>(CoverBack(rel, dev.bandpass.bandcamp.Buyers(List(312) { it.toLong() }, complete = true)))
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, {}, {}, back = back) }
        compose.onNodeWithTag("cover", useUnmergedTree = true).performClick()
        compose.onNodeWithText("2021 · 312 buyers").assertIsDisplayed()
        back = CoverBack(rel, dev.bandpass.bandcamp.Buyers(List(1000) { it.toLong() }, complete = false))
        compose.onNodeWithText("2021 · 1,000+ buyers").assertIsDisplayed()
        back = CoverBack(null)
        compose.onNodeWithText("Couldn't open this album").assertIsDisplayed()
    }

    @Test fun theAlbumButtonsSitOutsideTheTrackButtons() {
        val pressed = mutableListOf<String>()
        compose.setContent { PlayerScreen(state(), {}, {}, {}, { pressed += "previous" }, {}, { pressed += "next" }, {}, {},
            onPreviousAlbum = { pressed += "previous album" }, onNextAlbum = { pressed += "next album" }) }
        listOf("Previous album", "Previous", "Next", "Next album").forEach { compose.onNodeWithContentDescription(it).performClick() }
        assertEquals(listOf("previous album", "previous", "next", "next album"), pressed)
        val x = listOf("Previous album", "Previous", "Next", "Next album").map { compose.onNodeWithContentDescription(it).getBoundsInRoot().left.value }
        assertEquals(x.sorted(), x)
    }

    @Test fun theShareButtonSitsByTheHeart() {
        var shared = 0
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, {}, {}, onShare = { shared++ }) }
        compose.onNodeWithContentDescription("Share Night Swimmer").performClick()
        assertEquals(1, shared)
    }

    @Test fun theRingShowsOnlyWhileAPressWaits() {
        var s by mutableStateOf(state(starting = true))
        compose.setContent { PlayerScreen(s, heart = {}, onCollapse = {}, onQueue = {}, onPrevious = {}, onPlayPause = {}, onNext = {}, onSeek = {}, onRetry = {}) }
        compose.onNodeWithContentDescription("Starting").assertIsDisplayed()
        s = state(starting = false)
        assertEquals(0, compose.onAllNodesWithContentDescription("Starting").fetchSemanticsNodes().size)
    }

    /**
     * The person, 2026-12-13: on a slow connection a press seemed stuck: the mini player showed Play, no ring and no word.
     * While it loads it shows the ring and Pause (a press stops the wait), and the player's line in place of the artist.
     */
    @Test fun theMiniPlayerSaysItIsLoadingAndItsPressStopsTheWait() {
        var pressed = 0
        val loading = PlayerState(ref, "Playing from your feed", playing = false, starting = true, positionMs = 0, durationMs = 0, note = "Slow connection. Loading…")
        compose.setContent { MiniPlayer(loading, heart = {}, onExpand = {}, onPlayPause = { pressed++ }) }
        compose.onNodeWithContentDescription("Starting").assertIsDisplayed()
        compose.onNodeWithText("Slow connection. Loading…").assertIsDisplayed()
        compose.onNodeWithContentDescription("Pause Night Swimmer").performClick()
        assertEquals(1, pressed)
    }

    @Test fun theScrubberSeeksBySetProgress() {
        var seek = -1L
        compose.setContent { PlayerScreen(state(), {}, {}, {}, {}, {}, {}, { seek = it }, {}) }
        compose.onNodeWithContentDescription("Position").performSemanticsAction(SemanticsActions.SetProgress) { it(0.5f) }
        assertEquals(120_000L, seek)
    }

    @Test fun aFailedTrackSaysSoWithRetry() {
        var retried = false
        compose.setContent { PlayerScreen(state(note = "Couldn't play this track"), {}, {}, {}, {}, {}, {}, {}, { retried = true }) }
        compose.onNodeWithText("Couldn't play this track").assertIsDisplayed()
        compose.onNodeWithText("Retry").performClick()
        assertTrue(retried)
    }

    @Test fun theMiniPlayerExpandsAndThePlayerCollapses() {
        var expanded = false; var collapsed = false
        compose.setContent {
            androidx.compose.foundation.layout.Column {
                MiniPlayer(state(), heart = {}, onExpand = { expanded = true }, onPlayPause = {})
                PlayerScreen(state(), {}, { collapsed = true }, {}, {}, {}, {}, {}, {})
            }
        }
        compose.onNodeWithContentDescription("Open the player, Night Swimmer by Tirzah").performClick()
        compose.onNodeWithContentDescription("Collapse the player").performClick()
        assertTrue(expanded && collapsed)
    }

    @Test fun theQueueRemovesAndMovesWithoutDragging() {
        val moved = mutableListOf<Pair<Int, Int>>(); val removed = mutableListOf<Int>()
        val items = listOf(ref, ref.copy(trackId = 6, title = "Tectonic"), ref.copy(trackId = 7, title = "Hive Mind"))
        compose.setContent { QueueSheet("Playing from your feed", items, index = 0, onMove = { a, b -> moved += a to b }, onRemove = { removed += it }, onClear = {}, onClose = {}) }
        compose.onNodeWithContentDescription("Remove Hive Mind").performClick()
        val actions = compose.onNodeWithContentDescription("Reorder Tectonic").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        compose.runOnIdle { actions.first { it.label == "Move down" }.action() }
        assertEquals(listOf(2), removed)
        assertEquals(listOf(1 to 2), moved)
    }
}
