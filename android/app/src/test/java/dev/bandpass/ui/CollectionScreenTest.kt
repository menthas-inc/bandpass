package dev.bandpass.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.data.CollectionRow
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** My collection (frames 07, 08; feature spec item 10; AC-16, AC-17). */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CollectionScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test fun aRowSaysWhatKindItIs() {
        assertEquals("Subscription · 9 tracks · $9", wishLine(row("a1", "x").copy(kind = "Subscription")))
        assertEquals("Package · 9 tracks · $9", wishLine(row("a1", "x").copy(kind = "Package")))
        // A row read before kinds were kept falls back on its type.
        assertEquals("Track · $9", wishLine(row("t1", "x")))
        assertEquals("Album", kindOf(row("a1", "x")))
        assertEquals("Subscription", kindOf(row("a1", "x").copy(kind = "Subscription")))
    }

    private fun row(key: String, title: String, tracks: Int = 9, price: Double = 9.0, preorder: Boolean = false, supporters: Int = 3) = CollectionRow(
        list = "wishlist", key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, artId = 0, featuredTrackId = 11,
        title = title, artist = "Kalia Vandever", supporters = supporters, purchasable = true, preorder = preorder, trackCount = tracks,
        price = price, currency = "USD", added = 0, position = 0, fetchedAt = 0,
    )
    private val rows = listOf(row("a1", "Regrowth"), row("t2", "Grafts", tracks = 1, price = 1.0, supporters = 8), row("a3", "Ghosts", preorder = true))

    private fun screen(tab: CollectionTab, start: ListSelection = ListSelection(), reading: Reading? = null, slow: Reading? = null, more: Int = 0,
                       rows: List<CollectionRow> = this.rows, held: Int = rows.size, events: MutableList<String> = mutableListOf(), whole: Boolean = false): () -> ListSelection {
        var current = start
        compose.setContent {
            var sel by remember { mutableStateOf(start) }
            val r = ListRanking.rank(rows, sel, Known())
            CollectionScreen(
                CollectionState(tab, r.items, held = held, total = 1_646, counts = r.counts, selection = sel, status = Status.Ready, reading = reading, slow = slow, moreToRead = more, whole = whole),
                heart = { item -> Heart(dev.bandpass.play.Hearts.State.On, item.title, { events += "heart ${item.key}" }) },
                playing = null, starting = null, onBack = {}, onTab = { events += "tab $it" },
                onSelect = { f -> sel = f(sel); current = sel }, onStop = { events += "stop" }, onReadNext = { events += "next" }, onRetry = {},
                onOpen = { events += "open ${it.key}" }, onPlay = { events += "play ${it.key}" },
            )
        }
        return { current }
    }

    @Test fun wishlistRowsSayTypeTracksAndPriceAndAPreorderCannotPlay() {
        val events = mutableListOf<String>()
        screen(CollectionTab.Wishlist, events = events)
        compose.onNodeWithText("Album · 9 tracks · $9").assertIsDisplayed()
        compose.onNodeWithText("Track · $1").assertIsDisplayed()
        compose.onNodeWithText("Album · preorder").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play Ghosts").assertIsNotEnabled()
        compose.onNodeWithContentDescription("Wishlist Regrowth, on your wishlist").performClick()
        assertEquals(listOf("heart a1"), events)
    }

    @Test fun ownedIsAGridThatPlaysFromTheCover() {
        val events = mutableListOf<String>()
        screen(CollectionTab.Owned, events = events)
        compose.onNodeWithText("Regrowth").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play Grafts").performClick()
        assertEquals(listOf("play t2"), events)
    }

    @Test fun theOrderMenuChoosesAndTheChosenPressedAgainReverses() {
        val sel = screen(CollectionTab.Wishlist)
        compose.onNodeWithContentDescription("Order: Date added. Change the order").performClick()
        compose.onNodeWithText("Supporters").performClick()
        assertEquals(ListOrder.Supporters, sel().order)
        compose.onNodeWithContentDescription("Order: Supporters, most first. Change the order").performClick()
        compose.onNodeWithText("Supporters").performClick()
        assertTrue(sel().reversed)
    }

    @Test fun theFirstReadShowsProgressWithStop() {
        val events = mutableListOf<String>()
        screen(CollectionTab.Owned, reading = Reading(300, 1_646), events = events)
        compose.onNodeWithText("Reading 300 of 1,646").assertIsDisplayed()
        compose.onNodeWithText("Stop").performClick()
        assertEquals(listOf("stop"), events)
        // One line while it reads: no second count beside the progress (Nima, 2026-12-14).
        compose.onNodeWithText("items read", substring = true).assertDoesNotExist()
    }

    @Test fun aWholeReadSaysWhatItListsAndAPartOneSaysItIsAPart() {
        // Live pass 2026-12-03: Owned read whole said "1,680 of 1,714 items read"; the summary counts what the pages never list.
        screen(CollectionTab.Owned, whole = true)
        compose.onNodeWithText("3 items").assertIsDisplayed()
        compose.onNodeWithText("of 1,646", substring = true).assertDoesNotExist()
    }

    @Test fun aStoppedReadStillSaysHowMuchWasRead() {
        screen(CollectionTab.Owned, whole = false)
        compose.onNodeWithText("3 of 1,646 items read").assertIsDisplayed()
    }

    @Test fun aSlowOrderPastItsCapOffersTheNext800() {
        val events = mutableListOf<String>()
        screen(CollectionTab.Owned, start = ListSelection(ListOrder.Following), more = 42, events = events)
        compose.onNodeWithText("Read the next 800").performClick()
        assertEquals(listOf("next"), events)
    }

    @Test fun anEmptyWishlistSaysSoAndAFilteredOneOffersClearFilters() {
        screen(CollectionTab.Wishlist, rows = emptyList())
        compose.onNodeWithText("Your wishlist is empty").assertIsDisplayed()
    }

    @Test fun aFilterThatKeepsNothingOffersClearFilters() {
        val sel = screen(CollectionTab.Wishlist, start = ListSelection(albumsOnly = true), rows = listOf(row("t2", "Grafts")))
        compose.onNodeWithText("Clear filters").performClick()
        assertEquals(false, sel().albumsOnly)
    }
}
