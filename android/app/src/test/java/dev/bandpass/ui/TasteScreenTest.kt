package dev.bandpass.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.data.CollectionRow
import dev.bandpass.data.FeedItem
import dev.bandpass.data.RecRow
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import dev.bandpass.feed.Order
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecOrder
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.Recs
import dev.bandpass.feed.Selection
import dev.bandpass.feed.TasteNote
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 026 slice D (AC-9, AC-3, AC-4, the States): the order Your taste on the phone's lists, and the line that says where it stands. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TasteScreenTest {
    @get:Rule val compose = createComposeRule()
    private val polite = SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite)
    private val heading = SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    private fun none(text: String) = assertTrue(text, compose.onAllNodesWithText(text).fetchSemanticsNodes().isEmpty())

    // ---- the feed ----
    private val item = FeedItem(key = "a1", type = "a", itemId = 1, bandId = 7, albumId = 0, title = "Colourgrade", artist = "Tirzah", artId = 0, featuredTrackId = 0, price = 0.0, currency = "", purchasable = true,
        preorder = false, supporters = 0, streamableTracks = 1, newestStoryDate = 30, kinds = "fp", fans = "", thumbs = "", storyFans = "")

    @Test fun theFeedsSheetOffersYourTasteAndTheLineSaysWhereItStandsThereAndOverTheList() {
        val view = FeedModel.view(listOf(item), emptyList(), Selection(), Facts(0))
        var note by mutableStateOf(TasteNote("Your taste: the server did not answer", retry = true))
        var retried = 0; var chosen: Selection? = null
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection(), taste = note), heart = {}, playing = null, starting = null, onBack = {}, onRefresh = {},
                onSelect = { chosen = it(Selection()) }, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {}, onTasteRetry = { retried++ })
        }
        compose.onNode(polite and hasText("Your taste: the server did not answer")).assertIsDisplayed()
        compose.onNodeWithText("Try again").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, retried)
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        compose.onNodeWithText("Your taste").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(Order.Taste, chosen?.order)
        compose.onNodeWithText("Your taste: the server did not answer").assertIsDisplayed()      // in the sheet too, where the order was pressed
        compose.onNodeWithText("Try again").performClick(); assertEquals(2, retried)
        note = TasteNote("Sorting by your taste…", asking = true)
        compose.onNodeWithText("Sorting by your taste…").assertIsDisplayed(); none("Try again")
        note = TasteNote()
        none("Sorting by your taste…")
    }

    @Test fun theFeedInTasteOrderNamesItsDirection() {
        val view = FeedModel.view(listOf(item), emptyList(), Selection(order = Order.Taste, reversed = true), Facts(0))
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection(order = Order.Taste, reversed = true), taste = TasteNote("Sorted by your taste, 1 of 1 scored", scored = 1)), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
        }
        compose.onNodeWithContentDescription("Order: Furthest from your taste first. Sort and filter").assertIsDisplayed()
        compose.onNodeWithText("Sorted by your taste, 1 of 1 scored").assertIsDisplayed()
    }

    // ---- Owned, Wishlist, a band's list ----
    private fun wish(key: String, title: String) = CollectionRow(list = "wishlist", key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, artId = 0, featuredTrackId = 11,
        title = title, artist = "Kalia Vandever", supporters = 3, purchasable = true, preorder = false, trackCount = 9, price = 9.0, currency = "USD", added = 0, position = 0, fetchedAt = 0)

    private fun collection(tab: CollectionTab, position: String) {
        var chosen: ListSelection? = null; var retried = 0
        compose.setContent {
            val r = ListRanking.rank(listOf(wish("a1", "Regrowth"), wish("t2", "Grafts")), ListSelection(), Known())
            CollectionScreen(CollectionState(tab, r.items, held = 2, total = 2, counts = r.counts, selection = ListSelection(), status = Status.Ready, taste = TasteNote("Your taste: the server did not answer", retry = true)),
                heart = {}, playing = null, starting = null, onBack = {}, onTab = {}, onSelect = { chosen = it(ListSelection()) }, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onTasteRetry = { retried++ })
        }
        compose.onNode(polite and hasText("Your taste: the server did not answer")).assertIsDisplayed()
        compose.onNodeWithText("Try again").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, retried)
        compose.onNodeWithContentDescription("Order: $position. Change the order").performClick()
        compose.onNodeWithText("Your taste").performClick()
        assertEquals(ListSelection(ListOrder.Taste), chosen)
    }

    @Test fun ownedOffersYourTasteWithItsLine() = collection(CollectionTab.Owned, "Purchase order")
    @Test fun theWishlistOffersYourTasteWithItsLine() = collection(CollectionTab.Wishlist, "Date added")

    @Test fun aBandsListOffersYourTasteWithItsLineAndTheOrderNamesItsDirection() {
        var sel by mutableStateOf(ListSelection())
        val b = Band(7, "Tirzah", "London", 0, Bands.Kind.Artist, emptyList(), listOf(BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, 1_790_000_000), BandRelease("t2", "t", 2, "Sink", "Tirzah", 0, 7, 1_750_000_000)))
        compose.setContent {
            val items = b.releases.map(::BandItem)
            val r = ListRanking.rank(items, sel, Known())
            BandScreen(BandState(b, null, Status.Ready, r.items, items.size, r.counts, sel, emptySet(), taste = TasteNote("Your taste needs the Bandpass server.")), heart = {}, playing = null, starting = null, onBack = {}, onPlayAll = {},
                onSelect = { sel = it(sel) }, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onArtist = {})
        }
        compose.onNode(polite and hasText("Your taste needs the Bandpass server.")).assertIsDisplayed(); none("Try again")
        compose.onNodeWithContentDescription("Order: Newest first. Change the order").performClick()
        compose.onNodeWithText("Your taste").performClick()
        compose.onNodeWithContentDescription("Order: Closest to your taste first. Change the order").performClick()
        compose.onNodeWithText("Your taste").performClick()                                       // again: the other way, as every order
        compose.onNodeWithContentDescription("Order: Furthest from your taste first. Change the order").assertIsDisplayed()
    }

    // ---- a Like this list has an Order head; For you, which shares the screen, has none (AC-5, AC-9) ----
    private val rows = listOf(RecRow(1, 101, 1, "Album 1", "Artist 1", 0, 5, "why", false), RecRow(2, 102, 2, "Album 2", "Artist 2", 0, 6, "why", false))
    private fun list(heading: String, order: () -> RecOrder?, taste: TasteNote = TasteNote(), onOrder: (Boolean) -> Unit = {}, onTasteRetry: () -> Unit = {}) = compose.setContent {
        RecList(RecsState(heading, RecStanding(null, list = true), Recs.view(rows, RecSelection(), RecFacts()), RecSelection(), 0, order = order(), taste = taste), heart = {}, playing = null, starting = null,
            onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {}, onOrder = onOrder, onTasteRetry = onTasteRetry)
    }

    @Test fun aLikeThisListsSheetHasAnOrderHeadWithTheListsOwnOrderAndYourTaste() {
        var order by mutableStateOf(RecOrder()); val pressed = ArrayList<Boolean>(); var retried = 0
        list("Like Colourgrade by Tirzah", { order }, TasteNote("Your taste: the server did not answer", retry = true), { pressed += it }, { retried++ })
        compose.onNode(polite and hasText("Your taste: the server did not answer")).assertIsDisplayed()
        compose.onNodeWithText("Try again").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, retried)
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNode(hasText("Order") and heading).assertIsDisplayed()
        compose.onNodeWithContentDescription("List order, chosen").assertHeightIsAtLeast(48.dp)
        compose.onNodeWithText("Your taste").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Your taste: the server did not answer").assertIsDisplayed()      // the mark has not moved: the line says why
        compose.onNodeWithContentDescription("List order, chosen").performClick()
        assertEquals(listOf(true, false), pressed)
        order = RecOrder(taste = true)
        compose.onNodeWithContentDescription("Closest to your taste first, chosen").assertIsDisplayed()
        order = RecOrder(taste = true, reversed = true)
        compose.onNodeWithContentDescription("Furthest from your taste first, chosen").performClick()
        assertEquals(listOf(true, false, true), pressed)
    }

    @Test fun forYouOffersNoOrder() {
        list("For you", { null })
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNode(hasText("Filters") and heading).assertIsDisplayed()
        assertTrue(compose.onAllNodes(hasText("Order") and heading).fetchSemanticsNodes().isEmpty()); none("Your taste"); none("List order")
    }

    @Test fun eachListNamesTheOrdersTwoWays() {
        assertEquals("Closest to your taste first", ListSelection(ListOrder.Taste).orderLabel("Purchase order"))
        assertEquals("Furthest from your taste first", ListSelection(ListOrder.Taste, reversed = true).orderLabel("Purchase order"))
        assertEquals(listOf("List order", "Closest to your taste first", "Furthest from your taste first"), listOf(RecOrder(), RecOrder(true), RecOrder(true, true)).map { it.label })
    }
}
