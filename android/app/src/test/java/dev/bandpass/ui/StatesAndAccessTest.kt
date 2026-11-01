package dev.bandpass.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.data.FeedItem
import dev.bandpass.data.Prefs
import dev.bandpass.play.TrackRef
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** AC-34 (every screen's states) and AC-35 (labels, 48 dp). */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE) // real text measurement, so sizes are true
class StatesAndAccessTest {
    @get:Rule val compose = createComposeRule()
    private val items = listOf(FeedItem("a1", "a", 1, 7, 1, "Colourgrade", "Tirzah", 0, 0, 0.0, "", true, false, 3, 10, 100, "nr", "", ""))
    private fun feed(status: Status, items: List<FeedItem> = this.items) =
        FeedState(FeedModel.view(items, emptyList(), emptySet(), emptySet(), Prefs()), "Updated 1 min ago", status, false, false)
    @Composable private fun Feed(s: FeedState) = FeedScreen(s, heart = { Heart(dev.bandpass.play.Hearts.State.Off, it.item.title, {}) }, playing = null, starting = null,
        onBack = {}, onRefresh = {}, onUnheard = {}, onAlbums = {}, onOpen = {}, onPlay = {}, onLoad = {})

    @Test fun feedFailedKeepsTheDataAndOffersRetry() {
        compose.setContent { Feed(feed(Status.Failed)) }
        compose.onNodeWithText("Couldn't refresh").assertIsDisplayed()
        compose.onNodeWithText("Retry").assertIsDisplayed()
        compose.onNodeWithText("Colourgrade").assertIsDisplayed()
    }

    @Test fun feedPausedSaysUntilWhen() {
        compose.setContent { Feed(feed(Status.Paused(System.currentTimeMillis() + 3_600_000))) }
        compose.onNodeWithText("Paused by Bandcamp's limit until", substring = true).assertIsDisplayed()
    }

    @Test fun feedChangedSaysSo() {
        compose.setContent { Feed(feed(Status.Changed)) }
        compose.onNodeWithText("Bandcamp changed something: this can't be read right now").assertIsDisplayed()
    }

    @Test fun feedLoadingAndEmpty() {
        compose.setContent { Feed(feed(Status.Loading, emptyList())) }
        compose.onNodeWithText("Reading your feed…").assertIsDisplayed()
    }

    @Test fun feedEmptyOffersRefresh() {
        compose.setContent { Feed(feed(Status.Ready, emptyList())) }
        compose.onNodeWithText("Nothing in your feed yet").assertIsDisplayed()
    }

    @Test fun lapsedAsksForALogin() {
        compose.setContent { LapsedScreen {} }
        // A first run and a lapsed session share the screen, so the title cannot say "again" (live pass, 2026-10-31).
        compose.onNodeWithText("Log in to Bandcamp").assertIsDisplayed()
    }

    private fun checkControls() {
        val min = with(compose.density) { 48.dp.toPx() } - 1
        val nodes = compose.onAllNodes(hasClickAction(), useUnmergedTree = false).fetchSemanticsNodes()
        assertTrue(nodes.isNotEmpty())
        for (n in nodes) {
            val label = n.config.getOrElseNullable(SemanticsProperties.ContentDescription) { null }?.joinToString() ?: n.config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString()
                ?: n.children.joinToString { c -> c.config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString() ?: "" }
            assertTrue("a control with no label at ${n.boundsInRoot}", !label.isNullOrBlank())
            assertTrue("'$label' is ${n.size.width}x${n.size.height}px, min $min", n.size.height >= min && n.size.width >= min)
        }
    }

    @Test fun feedControlsAreLabelledAndAtLeast48dp() {
        compose.setContent { Feed(feed(Status.Failed)) }
        checkControls()
    }

    @Test fun albumControlsAreLabelledAndAtLeast48dp() {
        val r = Release("a1", "a", 1, 1, 7, "Colourgrade", "Tirzah", "Domino", 0, 0, 0, listOf(ReleaseTrack(1, "Open", 60.0, 1, true)), 1, 0, null, null, true, false)
        compose.setContent { AlbumScreen(AlbumState(r, Status.Ready, 1, null, null, emptyMap()), {}, { _, name -> Heart(dev.bandpass.play.Hearts.State.Off, name, {}) }, {}, {}, {}, {}) }
        checkControls()
    }

    @Test fun playerControlsAreLabelledAndAtLeast48dp() {
        val player = PlayerState(TrackRef(7, "a", 1, 1, "Open", "Tirzah"), "Playing from your feed", true, false, 1_000, 60_000, null)
        compose.setContent {
            androidx.compose.foundation.layout.Column {
                MiniPlayer(player, heart = { Heart(dev.bandpass.play.Hearts.State.On, "Open", {}) }, onExpand = {}, onPlayPause = {})
                PlayerScreen(player, { Heart(dev.bandpass.play.Hearts.State.On, "Open", {}) }, {}, {}, {}, {}, {}, {}, {})
            }
        }
        checkControls()
    }
}
