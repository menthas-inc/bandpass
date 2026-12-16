package dev.bandpass.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.data.FeedItem
import dev.bandpass.data.FeedRun
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Order
import dev.bandpass.feed.Range
import dev.bandpass.feed.Selection
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.performSemanticsAction

private fun item(key: String, date: Long, fans: String = "", thumbs: String = "", kinds: String = "fp", supporters: Int = 0, storyFans: String = "") = FeedItem(
    key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, title = "T$key", artist = "A", artId = 0,
    featuredTrackId = 0, price = 0.0, currency = "", purchasable = true, preorder = false, supporters = supporters, streamableTracks = 1,
    newestStoryDate = date, kinds = kinds, fans = fans, thumbs = thumbs, storyFans = storyFans,
)

@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE) // real text measurement, so sizes are true
class ScreensTest {
    @get:Rule val compose = createComposeRule()

    @Test fun storyLinePutsFollowedFansFirstAndCounts() {
        val line = FeedModel.line(item("a1", 1, fans = "5,6,7,8,9,10,11", thumbs = "5:50,6:60,7:70", supporters = 7), following = setOf(6, 7, 9))
        assertEquals("7 supporters\n3 you follow", line.text)
        assertTrue(line.avatars.first().contains("0000000060"))
        assertEquals("New release", FeedModel.line(item("a2", 1, kinds = "nr"), emptySet()).text)
    }

    @Test fun unheardOnlyHidesAnItemWithAHeardTrackAndAlbumsOnlyHidesTracks() {
        val items = listOf(item("a1", 30), item("t2", 20), item("a3", 10))
        assertEquals(2, FeedModel.view(items, emptyList(), Selection(unheardOnly = true), Facts(0, heard = setOf("a1"))).shown)
        assertEquals(2, FeedModel.view(items, emptyList(), Selection(albumsOnly = true), Facts(0)).shown)
        assertEquals(2, FeedModel.view(items, emptyList(), Selection(), Facts(0, heard = setOf("a1"))).counts.unheard)
    }

    // The person, 2026-11-03: the playing row stands out in a list, by colour and for TalkBack.
    @Test fun aFeedRowSaysAlbumOrTrack() {
        val view = FeedModel.view(listOf(item("a1", 30), item("t2", 20)), emptyList(), Selection(), Facts(0))
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
        }
        compose.onNodeWithText("Album ·", substring = true).assertExists()
        compose.onNodeWithText("Track ·", substring = true).assertExists()
    }

    @Test fun thePlayingRowIsMarked() {
        val view = FeedModel.view(listOf(item("a1", 30), item("a2", 20)), emptyList(), Selection(), Facts(0))
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = "a1", starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
        }
        val marked = compose.onAllNodes(androidx.compose.ui.test.SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.StateDescription, "Playing")).fetchSemanticsNodes()
        assertEquals(1, marked.size)
    }

    /** On the Pixel, 2026-12-14: a track held for the connection kept Pause on its row while the player said Play. */
    @Test fun aHeldRowSaysPlayAsThePlayerDoes() {
        val view = FeedModel.view(listOf(item("a1", 30)), emptyList(), Selection(), Facts(0))
        val title = view.entries.filterIsInstance<FeedEntry.Row>().single().item.title
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalSounding provides false) {
                FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = "a1", starting = null,
                    onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
            }
        }
        compose.onNodeWithContentDescription("Play $title").assertExists()
        assertEquals(0, compose.onAllNodesWithContentDescription("Pause $title").fetchSemanticsNodes().size)
    }

    // The person, 2026-11-04: a press anywhere on a feed row opens the album, the artist's name included.
    @Test fun aPressAnywhereOnAFeedRowOpensTheAlbum() {
        val view = FeedModel.view(listOf(item("a1", 30)), emptyList(), Selection(), Facts(0))
        var opened = 0
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = { opened++ }, onPlay = {}, onLoad = {})
        }
        val row = view.entries.filterIsInstance<FeedEntry.Row>().single().item
        compose.onNodeWithText(row.artist).performClick()
        compose.onNodeWithText(row.title).performClick()
        assertEquals(2, opened)
    }

    // The person, 2026-12-05: an album row and a track row carry the same controls, no queue; share is on the long press.
    @Test fun anAlbumRowAndATrackRowCarryTheSameControlsAndShareIsOnTheLongPress() {
        val view = FeedModel.view(listOf(item("a1", 30), item("t2", 20)), emptyList(), Selection(), Facts(0))
        val shared = mutableListOf<String>(); val played = mutableListOf<String>()
        var opened = 0
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = { opened++ }, onPlay = { played += it.item.key }, onLoad = {}, onShare = { shared += it.item.key })
        }
        assertEquals(0, compose.onAllNodesWithContentDescription("to the queue", substring = true).fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription("Play Ta1").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithContentDescription("Play Tt2").performClick()
        assertEquals(listOf("a1", "t2"), played)
        compose.onNodeWithText("Tt2").performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.OnLongClick)
        compose.onNodeWithContentDescription("Share Tt2").performClick()
        assertEquals(listOf("t2"), shared)
        assertEquals(0, opened)
    }

    // The person, 2026-11-17: every row says whether it was heard; an unheard one is marked heard by a press, to correct the record.
    @Test fun anUnheardRowIsMarkedHeardByAPressAndAHeardRowSaysSo() {
        val view = FeedModel.view(listOf(item("a1", 30), item("a2", 20)), emptyList(), Selection(), Facts(0, heard = setOf("a1")))
        val marked = mutableListOf<String>()
        var opened = 0
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = { opened++ }, onPlay = {}, onLoad = {}, onMarkHeard = { marked += it.item.key })
        }
        compose.onNodeWithContentDescription("Ta1, heard").assertExists()
        compose.onNodeWithContentDescription("Mark Ta1 as heard").assertDoesNotExist()
        compose.onNodeWithContentDescription("Mark Ta2 as heard").performClick()
        assertEquals(listOf("a2"), marked)
        assertEquals(0, opened)
    }

    @Test fun aTrackOnAnAlbumOpensTheAlbumWithTheTrackHighlighted() {
        assertEquals("album/a/9/7?track=5", FeedModel.albumRoute(item("t5", 30).copy(albumId = 9)))
        assertEquals("album/t/5/7?track=0", FeedModel.albumRoute(item("t5", 30)))
        assertEquals("album/a/1/7?track=0", FeedModel.albumRoute(item("a1", 30).copy(albumId = 1)))
    }

    @Test fun theGapLineSitsBetweenRunsAndLoadsTheOneAbove() {
        val top = FeedRun(1, newest = 40, oldest = 25); val old = FeedRun(2, newest = 12, oldest = 5)
        val view = FeedModel.view(listOf(item("a1", 30), item("a2", 10)), listOf(top, old), Selection(), Facts(0))
        assertEquals(listOf("Row", "Gap", "Row"), view.entries.map { it::class.simpleName })
        // Another order has no place for a gap: the rows are no longer in story order.
        assertEquals(listOf("Row", "Row"), FeedModel.view(listOf(item("a1", 30), item("a2", 10)), listOf(top, old), Selection(order = Order.Supporters), Facts(0)).entries.map { it::class.simpleName })
        var loaded: FeedRun? = null
        compose.setContent {
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null,
                onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = { loaded = it })
        }
        compose.onNodeWithText("Older stories not loaded · Load").performClick()
        assertEquals(top, loaded)
    }

    // ---- Slice B: the feed's controls and sheet (frames 05, 06; AC-9 to AC-11) ----

    private val feedItems = listOf(
        item("t1", 300, storyFans = "5", supporters = 2), item("a2", 200, kinds = "nr", supporters = 9), item("a3", 100, storyFans = "5,6", supporters = 4),
    )
    private fun feedScreen(start: Selection = Selection(), walk: Walk? = null, onRebuild: () -> Unit = {}, onStop: () -> Unit = {}): () -> Selection {
        var current = start
        compose.setContent {
            var sel by remember { mutableStateOf(start) }
            val view = FeedModel.view(feedItems, emptyList(), sel, Facts(0, owned = setOf("a2")))
            FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, sel, fanNames = mapOf(5L to "Mina Park", 6L to "Ola Berg"), walk = walk),
                heart = {}, playing = null, starting = null, onBack = {}, onRefresh = {},
                onSelect = { f -> sel = f(sel); current = sel }, onRebuild = onRebuild, onStop = onStop, onOpen = {}, onPlay = {}, onLoad = {})
        }
        return { current }
    }

    @Test fun theChipsToggleFiltersInPlaceWithWhatEachAloneKeeps() {
        val sel = feedScreen()
        compose.onNodeWithText("3 of 3 stories").assertIsDisplayed()
        compose.onNodeWithText("Not owned 2").performClick()
        assertTrue(sel().notOwned)
        compose.onNodeWithText("2 of 3 stories").assertIsDisplayed()
        compose.onNodeWithText("Albums only 2").performScrollTo().performClick()
        compose.onNodeWithText("1 of 3 stories").assertIsDisplayed()
    }

    @Test fun theOrderButtonOpensTheSheetAndTheChosenOrderPressedAgainReverses() {
        val sel = feedScreen()
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        compose.onNodeWithText("Supporters").performClick()
        assertEquals(Order.Supporters, sel().order)
        compose.onNodeWithText("Supporters").performClick()
        assertTrue(sel().reversed)
        compose.onNodeWithContentDescription("Supporters, fewest first, chosen").assertIsDisplayed()
    }

    @Test fun randomPressedAgainReshufflesAndNeverReverses() {
        val sel = feedScreen()
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        compose.onNodeWithText("Random").performScrollTo().performClick()
        assertEquals(Order.Random, sel().order)
        val seed = sel().seed
        compose.onNodeWithContentDescription("Random, chosen").performScrollTo().performClick()
        assertEquals(Order.Random, sel().order)
        assertFalse(sel().reversed)
        assertTrue(sel().seed != seed)
    }

    @Test fun whoBoughtNamesTheFansWithCountsAndNoneTurnsThemAllOff() {
        val sel = feedScreen()
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        compose.onNodeWithText("Mina Park").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Ola Berg").performScrollTo().performClick()
        assertEquals(setOf(6L), sel().fansOff)
        compose.onNodeWithContentDescription("Hide every fan").performScrollTo().performClick()
        assertEquals(setOf(5L, 6L), sel().fansOff)
        compose.onNodeWithContentDescription("Show every fan").performScrollTo().performClick()
        assertTrue(sel().fansOff.isEmpty())
    }

    @Test fun theRangeChangesInPlaceAndAWalkShowsProgressWithStop() {
        var stopped = false
        val sel = feedScreen(walk = Walk(done = 3, of = 45), onStop = { stopped = true })
        compose.onNodeWithText("7d").performClick()
        assertEquals(Range.Week, sel().range)
        compose.onNodeWithText("Reading back · 3 of 45 days").assertIsDisplayed()
        compose.onNodeWithText("Stop").performClick()
        assertTrue(stopped)
    }

    @Test fun theSheetsRebuildSitsClearOfTheMiniPlayer() {
        // The person, 2026-11-19: with a track playing, Rebuild feed sat under the player (it grew a scrubber on 2026-11-03 and
        // the sheet still left room for the old height). Drawn as MainActivity draws them: the player floats over the page, and says it is shown.
        val playing = PlayerState(dev.bandpass.play.TrackRef(7, "a", 1, 1, "Open", "Tirzah"), "Playing from your feed", true, false, 1_000, 60_000, null)
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalPlayerShown provides true) { androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize()) {
                val view = FeedModel.view(feedItems, emptyList(), Selection(), Facts(0, owned = setOf("a2")))
                FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null, onBack = {}, onRefresh = {},
                    onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {})
                MiniPlayer(playing, heart = {}, onExpand = {}, onPlayPause = {}, modifier = androidx.compose.ui.Modifier.align(androidx.compose.ui.Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 8.dp))
            } }
        }
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        val button = compose.onNodeWithText("Rebuild feed").fetchSemanticsNode().boundsInRoot
        val bar = compose.onNodeWithContentDescription("Open the player, Open by Tirzah").fetchSemanticsNode().boundsInRoot
        assertTrue("Rebuild feed ends at ${button.bottom}, the player's row starts at ${bar.top}", button.bottom <= bar.top)
    }

    @Test fun rebuildIsInTheSheet() {
        var rebuilt = false
        feedScreen(onRebuild = { rebuilt = true })
        compose.onNodeWithContentDescription("Order: Newest first. Sort and filter").performClick()
        compose.onNodeWithText("Rebuild feed").performClick()
        assertTrue(rebuilt)
    }

    @Test fun theAgeLineSaysRefreshingWhileARunIsGoing() {
        // The first fill takes hours; "Not updated yet" read as stuck (live pass, 2026-10-31).
        assertEquals("Refreshing…", FeedModel.age(0, 1_000, refreshing = true))
        assertEquals("Not updated yet", FeedModel.age(0, 1_000))
    }

    @Test fun aRefreshThatLandsLaterSupersedesWhatTheScreenLastSaid() {
        // Live pass 2026-12-03: "Updated just now" beside "Couldn't refresh": the background job landed after the screen's own refresh failed.
        listOf(Status.Failed, Status.Changed, Status.Lapsed, Status.Paused(5_000)).forEach { assertEquals(Status.Ready, FeedModel.landed(it)) }
        // The screen's own run is still going: its own answer decides.
        assertEquals(Status.Loading, FeedModel.landed(Status.Loading))
        assertEquals(Status.Ready, FeedModel.landed(Status.Ready))
    }

    @Test fun homeShowsCountsAndTheGearOpensSettings() {
        var admin = false
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 14, emptyList(), owned = 1646, wished = 214), {}, {}, { admin = true }) }
        compose.onNodeWithText("1,646").assertIsDisplayed()
        compose.onNodeWithContentDescription("Settings").performClick()
        assertTrue(admin)
    }

    /** S6 live pass 2026-11-19: counts past 999 read with their separator, as the web writes them ("1466 unheard" before). */
    @Test fun theFeedCardsCountHasItsSeparator() {
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 1466, emptyList(), owned = 1, wished = 2), {}, {}, {}) }
        compose.onNodeWithText("1,466 unheard").assertIsDisplayed()
    }

    /** 027 AC-11: Home's row to the links, under Following; absent with no link (and the app hands it none without a token). */
    @Test fun homeOffersRecentListsUnderFollowingOnlyWhenThereIsOne() {
        var recent by mutableStateOf(3)
        var opened = 0
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 14, emptyList(), owned = 1, wished = 2, following = 7, recent = recent), {}, {}, {}, onRecent = { opened++ }) }
        val row = compose.onNode(androidx.compose.ui.test.hasText("Recent lists") and androidx.compose.ui.test.hasClickAction())
        row.assertIsDisplayed().assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, opened)
        compose.onNodeWithText("3").assertIsDisplayed()
        assertTrue(row.fetchSemanticsNode().boundsInRoot.top >= compose.onNode(androidx.compose.ui.test.hasText("Following") and androidx.compose.ui.test.hasClickAction()).fetchSemanticsNode().boundsInRoot.bottom)
        recent = 0
        assertTrue(compose.onAllNodesWithText("Recent lists").fetchSemanticsNodes().isEmpty())
    }

    /** 021 AC-1: the For you card under the Feed card: the note, the count line, Play For you; the note alone with no list; nothing when not connected. */
    @Test fun homeShowsTheForYouCardOnlyWhileConnectedAndItsButtonOnlyWithAList() {
        var card by mutableStateOf<ForYouCard?>(ForYouCard("Last built 12 Nov", "12 unheard", listOf(null, null, null), canPlay = true))
        var opened = 0; var played = 0
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 14, emptyList(), owned = 1, wished = 2, forYou = card), {}, {}, {}, onForYou = { opened++ }, onPlayForYou = { played++ }) }
        compose.onNodeWithText("For you").assertIsDisplayed(); compose.onNodeWithText("Last built 12 Nov").assertIsDisplayed(); compose.onNodeWithText("12 unheard").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play For you").performClick(); assertEquals(1, played)
        compose.onNodeWithText("For you").performClick(); assertEquals(1, opened)
        card = ForYouCard("47 of 200 albums", null, listOf(null), canPlay = true)
        compose.onNodeWithText("47 of 200 albums").assertIsDisplayed()
        card = ForYouCard("No list yet.", null, emptyList(), canPlay = false)
        compose.onNodeWithText("No list yet.").assertIsDisplayed()
        assertTrue(compose.onAllNodesWithContentDescription("Play For you").fetchSemanticsNodes().isEmpty())
        card = null
        compose.waitForIdle()
        assertTrue(compose.onAllNodesWithText("For you").fetchSemanticsNodes().isEmpty())
        compose.onNodeWithContentDescription("Play the feed").assertIsDisplayed()
    }

    /** Home, direction C (design/decisions.md 2026-12-05): the week on top, the two lists with Play on their covers, Radio to come, the shelf, then History, Following and Recent lists. */
    /** Spec 030 AC-6: Fans to follow beside Radio, saying how many are left or why there are none; Radio still has nothing to press. */
    @Test fun homeHasFansToFollowBesideRadio() {
        var opened = ""
        compose.setContent {
            HomeState("Updated 12 min ago", 3, listOf(null, null, null), owned = 1, wished = 1, forYou = ForYouCard(null, "4 unheard", listOf(null, null, null), true), fans = FansCard("12 to go", listOf("https://f4.bcbits.com/img/0000003920_9.jpg", null, null)))
                .let { HomeScreen(it, onFeed = {}, onPlayFeed = {}, onAdmin = {}, onFans = { opened = "fans" }) }
        }
        compose.onNodeWithText("Fans to follow").assertIsDisplayed()
        compose.onNode(androidx.compose.ui.test.hasContentDescription("Fans to follow, 12 to go") and androidx.compose.ui.test.hasClickAction()).assertHeightIsAtLeast(48.dp).performClick()
        assertEquals("fans", opened)
        // Spec 032 AC-1: not connected, Radio says so and has nothing to press.
        compose.onNode(androidx.compose.ui.test.hasText("Radio") and androidx.compose.ui.test.hasClickAction()).assertDoesNotExist()
        val fans = compose.onNodeWithContentDescription("Fans to follow, 12 to go").fetchSemanticsNode().boundsInRoot
        val radio = compose.onNodeWithContentDescription("Radio, not connected").fetchSemanticsNode().boundsInRoot
        val feed = compose.onNodeWithContentDescription("Feed, 3 unheard, Updated 12 min ago").fetchSemanticsNode().boundsInRoot
        assertTrue("Radio sits beside the card", radio.left > fans.right && radio.top < fans.bottom)
        // The person, 2026-12-05: the pair is drawn as the lists above it are, previews and all.
        assertEquals(feed.width, fans.width, 1f); assertEquals(feed.height, fans.height, 1f)
        assertEquals(fans.width, radio.width, 1f); assertEquals(fans.height, radio.height, 1f)
    }

    /** Spec 032 AC-1: connected, Radio opens the Radio screen. */
    @Test fun connectedRadioOpensRadio() {
        var opened = ""
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 3, listOf(null, null, null), owned = 1, wished = 1, radio = true), onFeed = {}, onPlayFeed = {}, onAdmin = {}, onRadio = { opened = "radio" }) }
        compose.onNode(androidx.compose.ui.test.hasContentDescription("Radio, play a radio") and androidx.compose.ui.test.hasClickAction()).assertHeightIsAtLeast(48.dp).performClick()
        assertEquals("radio", opened)
    }

    /** Spec 034 AC-8: Home's Radio says a radio is playing, the top of the way down to it. */
    @Test fun homesRadioSaysOneIsPlaying() {
        var on by mutableStateOf(true)
        compose.setContent { HomeScreen(HomeState("Updated 12 min ago", 3, listOf(null, null, null), owned = 1, wished = 1, radio = true, radioOn = on), onFeed = {}, onPlayFeed = {}, onAdmin = {}) }
        val tile = compose.onNode(androidx.compose.ui.test.hasContentDescription("Radio, play a radio"))
        fun said() = tile.fetchSemanticsNode().config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.StateDescription) { null }
        assertEquals("Playing", said())
        on = false; compose.waitForIdle(); assertEquals(null, said())
    }

    @Test fun homeGroupsTheWeekTheListsTheShelfAndTheLog() {
        val week = WeekStats(hearted = 7, bought = 3, perWeek = List(13) { it } + 41, months = listOf(0 to "Sep", 13 to "Dec"))
        var opened = ""
        compose.setContent {
            HomeScreen(HomeState("Updated 12 min ago", 312, listOf(null, null, null), owned = 1204, wished = 318, following = 87, playlists = 12, recent = 6, week = week, heardTotal = 1482),
                onFeed = { opened = "feed" }, onPlayFeed = { opened = "play feed" }, onAdmin = {}, onPlaylists = { opened = "playlists" }, onHistory = { opened = "history" })
        }
        compose.onNodeWithText("This week").assertIsDisplayed()
        compose.onNodeWithText("41").assertIsDisplayed(); compose.onNodeWithText("7").assertIsDisplayed(); compose.onNodeWithText("3").assertIsDisplayed()
        compose.onNodeWithText("Sep").assertIsDisplayed(); compose.onNodeWithText("Dec").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play the feed").assertHeightIsAtLeast(48.dp).performClick(); assertEquals("play feed", opened)
        compose.onNodeWithText("312 unheard").performClick(); assertEquals("feed", opened)
        // The person, 2026-12-05: the feed's age is not on Home, so the two cards match; the covers span the card, Play on the front one's corner.
        assertTrue(compose.onAllNodesWithText("12 min ago").fetchSemanticsNodes().isEmpty())
        val tile = compose.onNode(androidx.compose.ui.test.hasContentDescription("Feed, ", substring = true) and androidx.compose.ui.test.hasClickAction()).fetchSemanticsNode().boundsInRoot
        val play = compose.onNodeWithContentDescription("Play the feed").fetchSemanticsNode().boundsInRoot
        with(compose.density) { assertTrue("play ends ${tile.right - play.right} px short of the card", tile.right - play.right <= 13.dp.toPx()) }
        // Not connected: Radio is drawn, and nothing to press (spec 032 AC-1).
        compose.onNode(androidx.compose.ui.test.hasText("Radio") and androidx.compose.ui.test.hasClickAction()).assertDoesNotExist()
        val shelf = compose.onNode(androidx.compose.ui.test.hasText("Playlists") and androidx.compose.ui.test.hasClickAction())
        shelf.performScrollTo().assertHeightIsAtLeast(48.dp).performClick(); assertEquals("playlists", opened)
        compose.onNodeWithText("1,204").assertIsDisplayed()
        // The person, 2026-12-05: the shelf has no title; its icons say what it is.
        assertTrue(compose.onAllNodesWithText("On your shelf").fetchSemanticsNodes().isEmpty())
        // The shelf's three are spread across its row: Wishlist sits on the middle, Owned and Playlists the same distance either side.
        val mid = compose.onRoot().fetchSemanticsNode().boundsInRoot.center.x
        fun centre(name: String) = compose.onNode(androidx.compose.ui.test.hasText(name) and androidx.compose.ui.test.hasClickAction()).fetchSemanticsNode().boundsInRoot.center.x
        assertEquals(mid, centre("Wishlist"), 2f)
        assertEquals(mid - centre("Owned"), centre("Playlists") - mid, 2f)
        val history = compose.onNode(androidx.compose.ui.test.hasText("History") and androidx.compose.ui.test.hasClickAction())
        history.performScrollTo().assertHeightIsAtLeast(48.dp).performClick(); assertEquals("history", opened)
        compose.onNodeWithText("1,482").assertIsDisplayed()
        assertTrue(history.fetchSemanticsNode().boundsInRoot.top >= shelf.fetchSemanticsNode().boundsInRoot.bottom)
    }

    /** History: heard albums newest first in weeks, each week with its whole count; one the phone cannot name is counted, not listed. */
    @Test fun historyListsHeardAlbumsByWeekAndOpensOne() {
        // Mid-week, so an hour back is this week and seven days back is last week in any zone the test runs in.
        val now = Weeks.starts(System.currentTimeMillis()).last() + 2 * 86_400_000L + 12 * 3_600_000L
        val rows = listOf(
            dev.bandpass.data.HistoryRow("a1", now - 3_600_000, "Glass fields", "Ouro Blanco", 5, 70),
            dev.bandpass.data.HistoryRow("a2", now - 3_700_000, null, null, null, null),
            dev.bandpass.data.HistoryRow("a3", now - 7 * 86_400_000L, "Older", "Band", 6, 80),
        )
        var opened: dev.bandpass.data.HistoryRow? = null
        compose.setContent { HistoryScreen(rows, now, onBack = {}, onOpen = { opened = it }) }
        compose.onNodeWithText("This week").assertIsDisplayed(); compose.onNodeWithText("2 heard").assertIsDisplayed()
        compose.onNodeWithText("Last week").assertIsDisplayed()
        compose.onNodeWithText("Glass fields").performClick(); assertEquals("a1", opened?.key)
        compose.onNodeWithText("Older").assertIsDisplayed()
        // Each row says its day: seven days back is the same weekday, last week.
        compose.onNodeWithText("last week", substring = true).assertIsDisplayed()
    }

    @Test fun adminResetsAndLogsOutAndSaysWhenPaused() {
        var reset = false; var out = false
        compose.setContent { AdminScreen(AdminState(12, 340, pausedUntil = 2_000_000, background = true, version = "0.1.0"), now = 1_000_000, {}, { reset = true }, {}, { out = true }) }
        compose.onNodeWithText("Reset pacing").performClick()
        compose.onNodeWithText("Log out of Bandcamp").performClick()
        assertTrue(reset && out)
        compose.onNodeWithText("until", substring = true).assertIsDisplayed()
    }

    // Spec 006 AC-19: the Sync section, with the extension's words.
    @Test fun adminSyncSectionTakesATokenShowsItsLineAndDisconnects() {
        var pasted: String? = null; var off = false
        val state = AdminState(0, 0, 0, background = true, version = "0.1.0")
        compose.setContent { AdminScreen(state, now = 1, {}, {}, {}, {}, sync = SyncUi("Not connected", connected = false, asking = true), onConnect = { pasted = it }, onDisconnect = { off = true }) }
        compose.onNodeWithText("Sync").assertIsDisplayed()
        compose.onNodeWithContentDescription("Paste your token").performTextInput("  bp_token  ")
        compose.onNodeWithText("Connect").performClick()
        assertEquals("bp_token", pasted)
        compose.onNodeWithText("Not connected").assertIsDisplayed()
        compose.onNodeWithText("bp_token", substring = true).assertDoesNotExist()            // masked while typed, cleared once sent
        compose.onNodeWithText("Disconnect this device").assertDoesNotExist()
    }

    @Test fun adminSyncSectionConnectedHasNoFieldUntilTheTokenNeedsReplacing() {
        var off = false
        val state = AdminState(0, 0, 0, background = true, version = "0.1.0")
        val ui = androidx.compose.runtime.mutableStateOf(SyncUi("Synced just now", connected = true, asking = false))
        compose.setContent { AdminScreen(state, now = 1, {}, {}, {}, {}, sync = ui.value, onDisconnect = { off = true }) }
        compose.onNodeWithContentDescription("Paste your token").assertDoesNotExist()
        compose.onNodeWithText("Synced just now").assertIsDisplayed()
        compose.onNodeWithText("Disconnect this device").performClick()
        assertTrue(off)
        ui.value = SyncUi("Not connected. That token no longer works.", connected = true, asking = true)
        compose.onNodeWithContentDescription("Paste your token").assertIsDisplayed()
        compose.onNodeWithText("Disconnect this device").assertIsDisplayed()
        ui.value = SyncUi("", connected = false, asking = false, hasServer = false)
        compose.onNodeWithText("None in this build").assertIsDisplayed()
        compose.onNodeWithContentDescription("Paste your token").assertDoesNotExist()
    }

    // S4, 2026-11-03: "1 tracks", and a one-track album's two hearts spoke the same name.
    @Test fun aOneTrackAlbumSaysTrackAndItsTwoHeartsAreTold() {
        val names = mutableListOf<String>()
        val r = Release("a1", "a", 1, 1, 7, "Glizzy", "Ploy", "", 0, 0, 0, listOf(ReleaseTrack(1, "Glizzy", 430.0, 1, true)), 1, 0, null, null, true, false)
        compose.setContent { AlbumScreen(AlbumState(r, Status.Ready, highlight = 0, null, null, emptyMap()), {}, { _, name -> names += name }, {}, {}, {}, {}) }
        compose.onNodeWithText("1 track · 7 min", substring = true).assertIsDisplayed()
        assertEquals(listOf("Glizzy, track"), names.distinct())
    }

    @Test fun anUnstreamableTrackSaysWhyAndDoesNotPlay() {
        val played = mutableListOf<Long>()
        val r = Release("a1", "a", 1, 1, 7, "Colourgrade", "Tirzah", "Domino", 0, 0, 0,
            listOf(ReleaseTrack(1, "Open", 60.0, 1, true), ReleaseTrack(2, "Sleeping", 0.0, 2, false)), 1, 0, null, null, true, preorder = true)
        compose.setContent { AlbumScreen(AlbumState(r, Status.Ready, highlight = 1, null, null, emptyMap()), {}, { _, _ -> }, {}, {}, { played += it }, {}) }
        compose.onNodeWithText("Preorder").assertIsDisplayed()
        compose.onNodeWithText("Sleeping").performClick()
        compose.onNodeWithText("Open").performClick()
        assertEquals(listOf(1L), played)
    }
}
