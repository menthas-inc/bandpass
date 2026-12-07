package dev.bandpass.ui

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.data.CollectionRow
import dev.bandpass.data.FeedItem
import dev.bandpass.data.RecRow
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.Recs
import dev.bandpass.feed.SceneGroup
import dev.bandpass.feed.SceneRow
import dev.bandpass.feed.Selection
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Spec 033 P3 (AC-15): Your scenes in the chip rows of Owned, Wishlist, a band's list and another fan's page, and as a section
 * of the feed's and the lists' sheets; a press reaches the screen. Each surface is also saved as a picture for the person
 * (`app/build/033-shots/`).
 */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SceneScreensTest {
    @get:Rule val compose = createComposeRule()
    private val pressed = ArrayList<String>()
    private val group = SceneGroup(listOf(
        SceneRow("s100", "Hypnotic dub techno", 18, true), SceneRow("s101", "Ambient drone", 11, false), SceneRow("s102", "Leftfield house", 7, false),
        SceneRow("none", "Not in your scenes", 4, false)), more = 3)
    private val scenes = SceneUi(group, press = { pressed += it }, none = { pressed += "clear" }, expand = { pressed += "more" })

    private fun shot(name: String) {
        val dir = File("build/033-shots").apply { mkdirs() }
        val roots = compose.onAllNodes(isRoot()).fetchSemanticsNodes().size
        val bmp = compose.onAllNodes(isRoot())[roots - 1].captureToImage().asAndroidBitmap()
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    /** The chip row scrolls sideways: the group brought into view, pressed, and drawn. */
    private fun chips(name: String) {
        compose.onNodeWithText("Your scenes").performScrollTo()
        compose.onNodeWithText("Ambient drone", substring = true).performScrollTo().performClick()
        compose.onNodeWithText("None").performClick()
        compose.onNodeWithText("More (3)").performScrollTo().performClick()
        assertEquals(listOf("s101", "clear", "more"), pressed)
        compose.onNodeWithText("Your scenes").performScrollTo()
        shot(name)
    }

    private fun wish(key: String, title: String) = CollectionRow(list = "wishlist", key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, artId = 0, featuredTrackId = 11,
        title = title, artist = "Kalia Vandever", supporters = 3, purchasable = true, preorder = false, trackCount = 9, price = 9.0, currency = "USD", added = 0, position = 0, fetchedAt = 0)

    private fun collection(tab: CollectionTab) {
        compose.setContent {
            val r = ListRanking.rank(listOf(wish("a1", "Regrowth"), wish("a2", "Grafts")), ListSelection(), Known())
            CollectionScreen(CollectionState(tab, r.items, held = 2, total = 2, counts = r.counts, selection = ListSelection(), status = Status.Ready, scenes = scenes),
                heart = {}, playing = null, starting = null, onBack = {}, onTab = {}, onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {})
        }
        chips("owned-${tab.name.lowercase()}")
    }
    @Test fun ownedDrawsYourScenesInItsChipRow() = collection(CollectionTab.Owned)
    @Test fun theWishlistDrawsYourScenesInItsChipRow() = collection(CollectionTab.Wishlist)

    @Test fun aBandsListDrawsYourScenesInItsChipRow() {
        val b = Band(7, "Tirzah", "London", 0, Bands.Kind.Artist, emptyList(), listOf(BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, 1_790_000_000), BandRelease("a2", "a", 2, "Devotion", "Tirzah", 0, 7, 1_750_000_000)))
        compose.setContent {
            val items = b.releases.map(::BandItem)
            val r = ListRanking.rank(items, ListSelection(), Known())
            BandScreen(BandState(b, null, Status.Ready, r.items, items.size, r.counts, ListSelection(), emptySet(), scenes = scenes), heart = {}, playing = null, starting = null, onBack = {}, onPlayAll = {},
                onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onArtist = {})
        }
        chips("band")
    }

    @Test fun anotherFansPageDrawsYourScenesInItsChipRow() {
        compose.setContent {
            val r = ListRanking.rank(listOf(wish("a1", "Regrowth"), wish("a2", "Grafts")), ListSelection(), Known())
            FanPageScreen(FanPageState("Ana", "ana", 0, r.items, Status.Ready, more = false, counts = r.counts, scenes = scenes), playing = null, starting = null, now = 0,
                onBack = {}, onFollow = {}, onOpen = {}, onPlay = {}, onMore = {})
        }
        chips("fan-page")
    }

    @Test fun theFeedsSheetHasAYourScenesSection() {
        val item = FeedItem(key = "a1", type = "a", itemId = 1, bandId = 7, albumId = 0, title = "Colourgrade", artist = "Tirzah", artId = 0, featuredTrackId = 0, price = 0.0, currency = "", purchasable = true,
            preorder = false, supporters = 0, streamableTracks = 1, newestStoryDate = 30, kinds = "fp", fans = "", thumbs = "", storyFans = "")
        compose.setContent {
            FeedScreen(FeedState(FeedModel.view(listOf(item), emptyList(), Selection(), Facts(0)), "Updated 3 min ago", Status.Ready, Selection(), scenes = scenes), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
        }
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        sheet("feed-sheet")
    }

    @Test fun aListsSheetHasAYourScenesSection() {
        val rows = listOf(RecRow(1, 101, 1, "Album 1", "Artist 1", 0, 5, "why", false))
        compose.setContent {
            RecList(RecsState("For you", RecStanding(null, list = true), Recs.view(rows, RecSelection(), RecFacts()), RecSelection(), 0, scenes = scenes), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        compose.onNodeWithContentDescription("Filters").performClick()
        sheet("for-you-sheet")
    }

    private fun sheet(name: String) {
        compose.onNodeWithText("Your scenes").performScrollTo()
        compose.onNodeWithText("Ambient drone").performScrollTo().performClick()
        compose.onNodeWithText("More scenes (3)").performScrollTo().performClick()
        assertEquals(listOf("s101", "more"), pressed)
        assertTrue(compose.onAllNodesWithText("Not in your scenes").fetchSemanticsNodes().isNotEmpty())
        compose.onNodeWithText("Your scenes").performScrollTo()
        shot(name)
    }

    // The person, 2026-12-07: Reset in a sheet left the scenes on; and with nothing playing, Rebuild feed still kept clear of a player that was not there.
    private val playerShown = androidx.compose.runtime.mutableStateOf(false)
    private fun feedSheet() {
        val item = FeedItem(key = "a1", type = "a", itemId = 1, bandId = 7, albumId = 0, title = "Colourgrade", artist = "Tirzah", artId = 0, featuredTrackId = 0, price = 0.0, currency = "", purchasable = true,
            preorder = false, supporters = 0, streamableTracks = 1, newestStoryDate = 30, kinds = "fp", fans = "", thumbs = "", storyFans = "")
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalPlayerShown provides playerShown.value) {
                FeedScreen(FeedState(FeedModel.view(listOf(item), emptyList(), Selection(), Facts(0)), "Updated 3 min ago", Status.Ready, Selection(), scenes = scenes), heart = {}, playing = null, starting = null,
                    onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
            }
        }
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
    }
    private fun gapUnderRebuild(): Float {
        compose.waitForIdle()
        val roots = compose.onAllNodes(isRoot()).fetchSemanticsNodes()
        val button = compose.onNodeWithText("Rebuild feed").fetchSemanticsNode().boundsInRoot
        return (roots.last().boundsInRoot.bottom - button.bottom) / compose.density.density
    }

    @Test fun rebuildFeedSitsAtTheBottomWithNoPlayerAndClearsOneThatIsThere() {
        feedSheet()
        val none = gapUnderRebuild()
        assertTrue("no player: $none dp under Rebuild feed", none < 30f)
        playerShown.value = true
        val shown = gapUnderRebuild()
        assertTrue("a player: $shown dp under Rebuild feed", shown >= playerRoom().value)
    }

    @Test fun resetInTheFeedSheetTurnsTheScenesOffToo() {
        feedSheet()
        compose.onNodeWithText("Reset").performClick()
        assertTrue(pressed.toString(), "clear" in pressed)
    }

    @Test fun resetInAListSheetTurnsTheScenesOffToo() {
        val rows = listOf(RecRow(1, 10, 1, "Regrowth", "Kalia Vandever", 0, 1, "", false))
        compose.setContent {
            RecList(RecsState("For you", RecStanding(null, list = true), Recs.view(rows, RecSelection(), RecFacts()), RecSelection(), 0, scenes = scenes), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNodeWithText("Reset").performClick()
        assertTrue(pressed.toString(), "clear" in pressed)
    }
}
