package dev.bandpass.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.bandcamp.RosterBand
import dev.bandpass.data.FollowOrder
import dev.bandpass.data.FollowedBandRow
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Artist, label and Following (frames 12, 13; feature spec items 7 and 8; AC-13, AC-14). */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BandScreenTest {
    @get:Rule val compose = createComposeRule()
    private val sept2026 = 1_788_480_000L
    private val releases = listOf(
        BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, sept2026),
        BandRelease("t2", "t", 2, "Sink", "Tirzah", 0, 7, sept2026 - 400 * 86_400L),
    )
    private fun band(kind: Bands.Kind, roster: List<RosterBand> = emptyList()) = Band(7, "Tirzah", "London", 0, kind, roster, releases)

    private fun show(b: Band, label: String? = null, owned: Set<String> = emptySet(), events: MutableList<String>) {
        compose.setContent {
            val items = b.releases.map(::BandItem)
            val r = ListRanking.rank(items, ListSelection(), Known(owned = owned))
            BandScreen(
                BandState(b, label, Status.Ready, r.items, items.size, r.counts, ListSelection(), owned),
                heart = {}, playing = null, starting = null, onBack = {}, onPlayAll = { events += "all" }, onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {},
                onOpen = { events += "open ${it.key}" }, onPlay = { events += "play ${it.key}" }, onArtist = { events += "artist ${it.bandId}" },
            )
        }
    }

    @Test fun anArtistShowsWhereAndTheLabelOfItsNewestReleaseAndEachReleasesYearAndOwnedMark() {
        val events = mutableListOf<String>()
        show(band(Bands.Kind.Artist), label = "Domino", owned = setOf("a1"), events = events)
        compose.onNodeWithText("London · on Domino").assertIsDisplayed()
        compose.onNodeWithText("2026 · owned").assertIsDisplayed()
        compose.onNodeWithText("2025").assertIsDisplayed()
        compose.onNodeWithText("Play all").performClick()
        compose.onNodeWithContentDescription("Play Sink").performClick()
        assertEquals(listOf("all", "play t2"), events)
    }

    @Test fun aLabelShowsItsArtistsAndItsReleasesAsAList() {
        val events = mutableListOf<String>()
        show(band(Bands.Kind.Label, roster = listOf(RosterBand(11, "Jessica Pratt"))), events = events)
        compose.onNodeWithText("Label · 2 releases").assertIsDisplayed()
        compose.onNodeWithText("Album · 2026").assertIsDisplayed()
        compose.onNodeWithText("Jessica Pratt").performClick()
        assertEquals(listOf("artist 11"), events)
    }

    @Test fun followingListsTheBandsAndOpensOne() {
        val events = mutableListOf<String>()
        compose.setContent {
            FollowingScreen(
                FollowingState(listOf(FollowedBandRow(5, "Jessica Pratt", 0, 0, 0), FollowedBandRow(6, "Domino", 0, 0, 1)), FollowOrder.Followed, false, Status.Ready),
                onBack = {}, onOrder = { events += "order ${it.name}" }, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = { events += "open ${it.bandId}" },
            )
        }
        compose.onNodeWithText("2 artists and labels").assertIsDisplayed()
        compose.onNodeWithText("Domino").performClick()
        compose.onNodeWithContentDescription("Order: Followed most recently. Change the order").performClick()
        compose.onNodeWithText("Name").performClick()
        assertEquals(listOf("open 6", "order Name"), events)
    }
}
