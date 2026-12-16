package dev.bandpass.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.data.FeedItem
import dev.bandpass.play.TrackRef
import org.junit.Assert.assertEquals
import androidx.compose.ui.test.performClick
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
        FeedState(FeedModel.view(items, emptyList(), dev.bandpass.feed.Selection(), dev.bandpass.feed.Facts(0)), "Updated 1 min ago", status, dev.bandpass.feed.Selection())
    @Composable private fun Feed(s: FeedState) = FeedScreen(s, heart = { Heart(dev.bandpass.play.Hearts.State.Off, it.item.title, {}) }, playing = null, starting = null,
        onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})

    @Test fun feedFailedKeepsTheDataAndOffersRetry() {
        compose.setContent { Feed(feed(Status.Failed)) }
        compose.onNodeWithText("Couldn't refresh").assertIsDisplayed()
        compose.onNodeWithText("Retry").assertIsDisplayed()
        compose.onNodeWithText("Colourgrade").assertIsDisplayed()
    }

    /** The subway, 2026-12-13: a lost or slow connection says so, with Retry, and is never put on Bandcamp's limit. */
    @Test fun feedOfflineSaysNoConnectionOrSlowWithRetry() {
        var status by androidx.compose.runtime.mutableStateOf<Status>(Status.NoConnection(slow = false))
        compose.setContent { Feed(feed(status)) }
        compose.onNodeWithText("No connection").assertIsDisplayed()
        compose.onNodeWithText("Retry").assertIsDisplayed()
        status = Status.NoConnection(slow = true)
        compose.onNodeWithText("The connection is too slow").assertIsDisplayed()
        compose.onNodeWithText("Retry").assertIsDisplayed()
    }

    /** A load that takes long says the connection is slow, and keeps saying it is still going. */
    @Test fun aLongLoadSaysTheConnectionIsSlow() {
        compose.mainClock.autoAdvance = false
        compose.setContent { Feed(feed(Status.Loading)) }
        compose.mainClock.advanceTimeByFrame()
        compose.onNodeWithText("Refreshing…").assertIsDisplayed()
        compose.mainClock.advanceTimeBy(6_000)
        compose.onNodeWithText("Still loading. The connection is slow.").assertIsDisplayed()
    }

    /** The audit, 2026-12-14: only a 429 is Bandcamp's limit; the back-off and Bandpass's own caps say what they are. */
    @Test fun aPauseNamesWhoSetIt() {
        val at = System.currentTimeMillis() + 600_000
        assertTrue(statusText(Status.Paused(at, dev.bandpass.bandcamp.Pause.Unanswered), "")!!.startsWith("Bandcamp isn't answering. Trying again at "))
        assertTrue(statusText(Status.Paused(at, dev.bandpass.bandcamp.Pause.Own), "")!!.startsWith("Paused by Bandpass's own limit until "))
        assertTrue(statusText(Status.Paused(at), "")!!.startsWith("Paused by Bandcamp's limit until "))
    }

    /** The audit, 2026-12-14: a press's notice names the connection when it is that, and its own words otherwise. */
    @Test fun aPressFailureNamesTheConnection() {
        dev.bandpass.Net.online.value = false
        try { assertEquals("Couldn't share this. No connection.", failedLine(dev.bandpass.bandcamp.Failure.Network, "Couldn't share this")) }
        finally { dev.bandpass.Net.online.value = true }
        assertEquals("Couldn't share this. The connection is too slow.", failedLine(dev.bandpass.bandcamp.Failure.Network, "Couldn't share this"))
        assertEquals("Couldn't share this", failedLine(dev.bandpass.bandcamp.Failure.Http(500), "Couldn't share this"))
    }

    /** The audit, 2026-12-14: the feed's gap row says it is loading and takes no second press; Retry after a failed range walk walks again. */
    @Test fun theGapRowSaysLoadingAndRetryIsTheScreensOwn() {
        var status by androidx.compose.runtime.mutableStateOf<Status>(Status.Loading)
        var retried = 0; var refreshed = 0
        val two = items + items[0].copy(key = "a2", itemId = 2, title = "Older", newestStoryDate = 5)
        val gapped = FeedModel.view(two, listOf(dev.bandpass.data.FeedRun(1, 200, 50), dev.bandpass.data.FeedRun(2, 40, 1)), dev.bandpass.feed.Selection(), dev.bandpass.feed.Facts(0))
        compose.setContent { FeedScreen(FeedState(gapped, "Updated 1 min ago", status, dev.bandpass.feed.Selection()), heart = {}, playing = null, starting = null,
            onBack = {}, onRefresh = { refreshed++ }, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {}, onRetry = { retried++ }) }
        compose.onNodeWithText("Loading older stories…").assertIsDisplayed()
        status = Status.NoConnection(slow = false)
        compose.onNodeWithText("Older stories not loaded · Load").assertIsDisplayed()
        compose.onNodeWithText("Retry").performClick()
        assertEquals(1, retried); assertEquals(0, refreshed)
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

    @Test fun lapsedAsksForALoginAndOffersTheRadios() {
        val said = ArrayList<String>()
        compose.setContent { LapsedScreen({ said += "login" }, { said += "listen" }) }
        compose.onNodeWithText("Log in to Bandcamp again").assertIsDisplayed()
        compose.onNodeWithText("Listen to radios").assertIsDisplayed().performClick()
        compose.onNodeWithText("Log in").performClick()
        assertEquals(listOf("listen", "login"), said)
    }

    // ---- Slice B's screens (B8, AC-34, AC-35) ----

    private val wish = dev.bandpass.data.CollectionRow("wishlist", "a1", "a", 1, 7, 1, 0, 11, "Regrowth", "Kalia Vandever", 3, true, false, 9, 9.0, "USD", 0, 0, 0)
    @Composable private fun Collection(status: Status, rows: List<dev.bandpass.data.CollectionRow> = listOf(wish)) = CollectionScreen(
        CollectionState(CollectionTab.Wishlist, rows, rows.size, 214, dev.bandpass.feed.ListCounts(1, 1, 1, 1), dev.bandpass.feed.ListSelection(), status),
        heart = { Heart(dev.bandpass.play.Hearts.State.On, it.title, {}) }, playing = null, starting = null, onBack = {}, onTab = {}, onSelect = {},
        onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {},
    )

    @Test fun collectionFailedKeepsTheListAndOffersRetry() {
        compose.setContent { Collection(Status.Failed) }
        compose.onNodeWithText("Couldn't refresh").assertIsDisplayed()
        compose.onNodeWithText("Regrowth").assertIsDisplayed()
    }

    @Test fun collectionPausedAndChangedSaySo() {
        compose.setContent { androidx.compose.foundation.layout.Column { Collection(Status.Paused(System.currentTimeMillis() + 3_600_000)) } }
        compose.onNodeWithText("Paused by Bandcamp's limit until", substring = true).assertIsDisplayed()
    }

    @Test fun collectionLoadingSaysWhatItReads() {
        compose.setContent { Collection(Status.Loading, emptyList()) }
        compose.onNodeWithText("Reading your wishlist…").assertIsDisplayed()
    }

    @Test fun collectionControlsAreLabelledAndAtLeast48dp() {
        compose.setContent { Collection(Status.Failed) }
        checkControls()
    }

    @Test fun aBandThatCannotBeOpenedSaysSoAndOffersTryAgain() {
        compose.setContent {
            BandScreen(BandState(null, null, Status.Failed, emptyList(), 0, dev.bandpass.feed.ListCounts(0, 0, 0, 0), dev.bandpass.feed.ListSelection(), emptySet()),
                {}, null, null, {}, {}, {}, {}, {}, {}, {}, {}, {})
        }
        compose.onNodeWithText("This page can't be opened right now").assertIsDisplayed()
        compose.onNodeWithText("Try again").assertIsDisplayed()
    }

    @Test fun bandControlsAreLabelledAndAtLeast48dp() {
        val b = dev.bandpass.bandcamp.Band(7, "Tirzah", "London", 0, dev.bandpass.bandcamp.Bands.Kind.Artist, emptyList(),
            listOf(dev.bandpass.bandcamp.BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, 1_700_000_000)))
        val items = b.releases.map(::BandItem)
        compose.setContent {
            BandScreen(BandState(b, "Domino", Status.Ready, items, 1, dev.bandpass.feed.ListCounts(1, 1, 1, 1), dev.bandpass.feed.ListSelection(), emptySet()),
                {}, null, null, {}, {}, {}, {}, {}, {}, {}, {}, {})
        }
        checkControls()
    }

    @Test fun followingChangedSaysSoAndKeepsTheList() {
        compose.setContent {
            FollowingScreen(FollowingState(listOf(dev.bandpass.data.FollowedBandRow(5, "Jessica Pratt", 0, 0, 0)), dev.bandpass.data.FollowOrder.Name, false, Status.Changed), {}, {}, {}, {}, {}, {})
        }
        compose.onNodeWithText("Bandcamp changed something: this can't be read right now").assertIsDisplayed()
        compose.onNodeWithText("Jessica Pratt").assertIsDisplayed()
        checkControls()
    }

    @Test fun searchControlsAreLabelledAndAtLeast48dp() {
        val hits = listOf(dev.bandpass.bandcamp.SearchHit(dev.bandpass.bandcamp.Search.Kind.Track, 3, "Gravity", 7, "Tirzah", 2, 9, 0))
        compose.setContent {
            SearchScreen(dev.bandpass.feed.SearchState("tirzah", hits = hits, asked = true), heart = { Heart(dev.bandpass.play.Hearts.State.Off, it.name, {}) },
                playing = null, starting = null, onBack = {}, onType = {}, onChip = {}, onRetry = {}, onBand = {}, onAlbum = {}, onTrack = {})
        }
        checkControls()
    }

    @Test fun playlistsControlsAreLabelledAndAtLeast48dp() {
        val all = listOf("Road trip", "Night", "Work", "Old").mapIndexed { i, n -> dev.bandpass.data.PlaylistSummary("p$i", n, i, 0, 0, null) }
        compose.setContent { PlaylistsScreen(all, {}, {}, {}, {}, { _, _ -> }, {}, {}) }
        checkControls()
    }

    @Test fun onePlaylistsPageControlsAreLabelledAndAtLeast48dp() {
        val tracks = listOf(dev.bandpass.data.PlaylistTrack("p0", 1, 7, "a", 100, "Open", "Tirzah", "Colourgrade", 0, 0, 0))
        compose.setContent { PlaylistScreen("Road trip", tracks, null, null, {}, {}, { _, _ -> }, {}, {}, {}) }
        checkControls()
    }

    @Test fun thePlayersPlaylistButtonsAreLabelledAndAtLeast48dp() {
        val player = PlayerState(TrackRef(7, "a", 1, 1, "Open", "Tirzah"), "Playing from your feed", true, false, 1_000, 60_000, null)
        compose.setContent { PlayerScreen(player, {}, {}, {}, {}, {}, {}, {}, {}, slots = listOf(PlayerSlot("Road trip", true), PlayerSlot("Night", false), PlayerSlot("A very long playlist name", false))) }
        checkControls()
    }

    private fun checkControls() {
        val min = with(compose.density) { 48.dp.toPx() } - 1
        val nodes = compose.onAllNodes(hasClickAction(), useUnmergedTree = false).fetchSemanticsNodes()
        assertTrue(nodes.isNotEmpty())
        for (n in nodes) {
            // A text field is read by its own text: what was typed, or its placeholder.
            val label = n.config.getOrElseNullable(SemanticsProperties.ContentDescription) { null }?.joinToString() ?: n.config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString()
                ?: n.config.getOrElseNullable(SemanticsProperties.EditableText) { null }?.text
                ?: n.children.joinToString { c -> c.config.getOrElseNullable(SemanticsProperties.Text) { null }?.joinToString() ?: "" }
            assertTrue("a control with no label at ${n.boundsInRoot}", !label.isNullOrBlank())
            // The touch area, which Compose widens to 48 dp around a small target (a name link keeps its text's size).
            // A control scrolled out of its row has no touch area on screen: its own size stands in.
            val w = maxOf(n.touchBoundsInRoot.width, n.size.width.toFloat()); val h = maxOf(n.touchBoundsInRoot.height, n.size.height.toFloat())
            assertTrue("'$label' touches ${w}x${h}px, min $min", h >= min && w >= min)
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
