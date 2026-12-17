package dev.bandpass.ui

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import dev.bandpass.play.TrackRef
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 038 AC-20 to AC-23: the strip's words and button in the mini player and the player, the room it takes, and nothing at all with no player elsewhere. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RemoteStripTest {
    @get:Rule val compose = createComposeRule()
    private val ref = TrackRef(7, "a", 3, 5, "Night Swimmer", "Tirzah", 0, "Colourgrade")
    private val s = PlayerState(ref, "Playing from your feed", playing = true, starting = false, positionMs = 60_000, durationMs = 240_000, note = null)
    private fun strip(words: String = "Playing on Pixel 9", button: String = "Switch here", busy: Boolean = false, quiet: Boolean = false, press: () -> Unit = {}) = StripUi(words, "Pixel 9", button, busy, quiet, {}, press)

    @Test fun theMiniPlayerCarriesTheWordsAndOneButtonAndTheControlSaysWhereItPlays() {
        var pressed = 0
        compose.setContent { MiniPlayer(s, {}, {}, {}, strip = strip(press = { pressed++ })) }
        compose.onNodeWithContentDescription("Playing on Pixel 9")
        compose.onNodeWithContentDescription("Switch here").performClick(); assertEquals(1, pressed)
        compose.onNodeWithContentDescription("Pause Night Swimmer on Pixel 9").assertExists()
    }

    @Test fun eachRolesWordsAndButton() {
        var w by mutableStateOf("Paused on Pixel 9"); var b by mutableStateOf("Switch here")
        compose.setContent { MiniPlayer(s, {}, {}, {}, strip = strip(w, b)) }
        for ((x, y) in listOf("Paused on Pixel 9" to "Switch here", "Pixel 9 isn't answering" to "Carry on here", "Was playing on Pixel 9" to "Carry on here")) {
            w = x; b = y
            compose.onNodeWithContentDescription(x).assertExists(); compose.onNodeWithContentDescription(y).assertExists()
        }
    }

    @Test fun whileMovingTheButtonSaysWorkingAndIsNotPressable() {
        var pressed = 0
        compose.setContent { MiniPlayer(s, {}, {}, {}, strip = strip(busy = true, press = { pressed++ })) }
        compose.onNodeWithContentDescription("Switch here").performClick(); assertEquals(0, pressed)
        assertEquals("Working", compose.onNodeWithContentDescription("Switch here").fetchSemanticsNode().config[SemanticsProperties.StateDescription])
    }

    /** AC-17: while the other does not answer only Play works, and it plays here. */
    @Test fun whileTheOtherIsQuietOnlyPlayIsOnAndItDoesNotNameTheOther() {
        var full by mutableStateOf(false); val did = mutableListOf<String>()
        val q = strip("Pixel 9 isn't answering", "Carry on here", quiet = true); val still = s.copy(playing = false)
        compose.setContent {
            if (full) PlayerScreen(still, {}, {}, {}, { did += "previous" }, { did += "play" }, { did += "next" }, { did += "seek" }, {}, onPreviousAlbum = { did += "album" }, onNextAlbum = { did += "album" }, strip = q)
            else MiniPlayer(still, {}, {}, { did += "play" }, onPrevious = { did += "previous" }, onNext = { did += "next" }, onSeek = { did += "seek" }, strip = q)
        }
        for (f in listOf(false, true)) {
            full = f; did.clear()
            for (c in listOf("Previous", "Next") + if (f) listOf("Previous album", "Next album") else emptyList()) compose.onNodeWithContentDescription(c).assertIsNotEnabled()
            compose.onNodeWithContentDescription("Position").assertIsNotEnabled().performTouchInput { click() }
            compose.onNodeWithContentDescription("Play Night Swimmer").performClick()
            assertEquals(listOf("play"), did)
        }
    }

    @Test fun theQueueOfAQuietPlayerCanBeReadAndNotChanged() {
        compose.setContent { QueueSheet("x", listOf(ref, ref.copy(trackId = 6, title = "Beating")), 0, { _, _ -> }, {}, {}, {}, enabled = false) }
        compose.onNodeWithText("Clear").assertIsNotEnabled(); compose.onNodeWithContentDescription("Remove Beating").assertIsNotEnabled()
        assertTrue(SemanticsActions.CustomActions !in compose.onNodeWithContentDescription("Reorder Beating").fetchSemanticsNode().config)
    }

    @Test fun withNoPlayerElsewhereNothingIsDrawnAndTheControlKeepsItsOwnName() {
        compose.setContent { MiniPlayer(s, {}, {}, {}) }
        assertTrue(compose.onAllNodesWithContentDescription("Switch here").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithContentDescription("Pause Night Swimmer").assertExists()
    }

    @Test fun thePlayerCarriesItUnderItsTopBar() {
        compose.setContent { PlayerScreen(s, {}, {}, {}, {}, {}, {}, {}, {}, strip = strip()) }
        val top = compose.onNodeWithContentDescription("Queue").getBoundsInRoot().bottom
        val bar = compose.onNodeWithContentDescription("Playing on Pixel 9").getBoundsInRoot()
        assertTrue("under the top bar", bar.top >= top - 1.dp)
        compose.onNodeWithContentDescription("Pause Night Swimmer on Pixel 9").assertExists()
    }

    @Config(fontScale = 1.5f)
    @Test fun atTheLargerTextSizesTheButtonGoesUnderTheWords() {
        compose.setContent { MiniPlayer(s, {}, {}, {}, strip = strip()) }
        val words = compose.onNodeWithContentDescription("Playing on Pixel 9").getBoundsInRoot(); val button = compose.onNodeWithContentDescription("Switch here").getBoundsInRoot()
        assertTrue("button ${button.top} under words ${words.bottom}", button.top >= words.bottom - 1.dp)
    }

    @Test fun atTheNormalTextSizeTheyShareARow() {
        compose.setContent { MiniPlayer(s, {}, {}, {}, strip = strip()) }
        val words = compose.onNodeWithContentDescription("Playing on Pixel 9").getBoundsInRoot(); val button = compose.onNodeWithContentDescription("Switch here").getBoundsInRoot()
        assertTrue(button.top < words.bottom)
    }

    @Test fun theRoomPagesLeaveGrowsByTheStripAndIsTheSameWithout() {
        var room = 0.dp; var none = 0.dp
        compose.setContent {
            CompositionLocalProvider(LocalPlayerShown provides true, LocalStripRoom provides 56.dp) { room = playerRoomNow() }
            CompositionLocalProvider(LocalPlayerShown provides true) { none = playerRoomNow() }
        }
        assertEquals(playerRoom() + 56.dp, room); assertEquals(playerRoom(), none)
    }
}
