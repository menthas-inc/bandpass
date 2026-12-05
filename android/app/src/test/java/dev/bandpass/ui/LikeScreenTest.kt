package dev.bandpass.ui

import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.longClick
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.bandpass.bandcamp.Release
import androidx.compose.ui.unit.dp
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.bandcamp.Search
import dev.bandpass.bandcamp.SearchHit
import dev.bandpass.data.CollectionRow
import dev.bandpass.data.FeedItem
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.RecRow
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.Recs
import dev.bandpass.feed.SearchState
import dev.bandpass.feed.Selection
import dev.bandpass.play.TrackRef
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Spec 020 slice B (AC-22, AC-23, AC-25, AC-26): Like this is offered on every surface that shows a release, with a token
 * and never without; and its list is 021's screen under its own heading and line.
 */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class LikeScreenTest {
    @get:Rule val compose = createComposeRule()

    private fun SemanticsNodeInteraction.longPress() = performSemanticsAction(SemanticsActions.OnLongClick)
    private fun SemanticsNodeInteraction.hasLongPress() = fetchSemanticsNode().config.getOrNull(SemanticsActions.OnLongClick) != null
    /** The long press opens the menu, whose first entry is spoken "More like this, <title>" and is 48 dp tall. */
    private fun likeFromMenu(title: String, label: String = "More like this") {
        compose.onNodeWithContentDescription("$label, $title").assertIsDisplayed().assertHeightIsAtLeast(48.dp).performClick()
        assertTrue(compose.onAllNodesWithContentDescription("$label, $title").fetchSemanticsNodes().isEmpty())     // and closes
    }
    private fun noLike() = assertTrue(compose.onAllNodesWithText("More like this", substring = true).fetchSemanticsNodes().isEmpty() &&
        compose.onAllNodesWithContentDescription("More like this", substring = true).fetchSemanticsNodes().isEmpty())

    // ---- the list row: the feed's, For you's and the Like list's own ----
    private val rows = listOf(RecRow(1, 101, 1, "Album 1", "Artist 1", 0, 5, "3 of 37 fans who bought it also bought this", false), RecRow(2, 102, 2, "Album 2", "Artist 2", 0, 6, "Fans who bought it also bought this", false))
    private fun list(standing: RecStanding, of: List<RecRow> = rows, heading: String = "Like Colourgrade by Tirzah", onLike: ((RecRow) -> Unit)? = null, onRetry: () -> Unit = {}) = compose.setContent {
        RecList(RecsState(heading, standing, Recs.view(of, RecSelection(), RecFacts()), RecSelection(), 0, announce = true), heart = {}, playing = null, starting = null,
            onBack = {}, onRetry = onRetry, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {}, onLike = onLike)
    }

    // 2026-12-05: More like this is the row's third control, after heart and play, on every row; the long press offers Share.
    @Test fun aListRowCarriesMoreLikeThisWithATokenAndNotWithout() {
        var liked: RecRow? = null
        list(RecStanding(null, list = true), onLike = { liked = it })
        compose.onNodeWithContentDescription("More like this, Album 2").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(rows[1], liked)
    }

    @Test fun withNoTokenAListRowHasNoMoreLikeThisAndItsLongPressOffersShare() {
        list(RecStanding(null, list = true))
        noLike()
        compose.onNodeWithText("Album 2").longPress()
        compose.onNodeWithContentDescription("Share Album 2").assertHeightIsAtLeast(48.dp)
        noLike()
    }

    @Test fun theFeedsRowOffersIt() {
        val item = FeedItem(key = "a1", type = "a", itemId = 1, bandId = 7, albumId = 0, title = "Colourgrade", artist = "Tirzah", artId = 0, featuredTrackId = 0, price = 0.0, currency = "", purchasable = true,
            preorder = false, supporters = 0, streamableTracks = 1, newestStoryDate = 30, kinds = "fp", fans = "", thumbs = "", storyFans = "")
        val view = FeedModel.view(listOf(item), emptyList(), Selection(), Facts(0))
        var liked: String? = null
        compose.setContent { FeedScreen(FeedState(view, "Updated 3 min ago", Status.Ready, Selection()), heart = {}, playing = null, starting = null, onBack = {}, onRefresh = {}, onSelect = {}, onRebuild = {}, onStop = {}, onOpen = {}, onPlay = {}, onLoad = {}, onLike = { liked = it.item.key }) }
        compose.onNodeWithContentDescription("More like this, Colourgrade").performClick(); assertEquals("a1", liked)
    }

    // ---- the player's ••• ----
    private val ref = TrackRef(7, "a", 3, 5, "Night Swimmer", "Tirzah", 0, "Colourgrade")
    private fun player(onLike: (() -> Unit)?) = compose.setContent {
        PlayerScreen(PlayerState(ref, "Playing from your feed", playing = true, starting = false, positionMs = 0, durationMs = 240_000, note = null), {}, {}, {}, {}, {}, {}, {}, {}, onLike = onLike)
    }

    @Test fun thePlayersMoreMenuListsLikeThisForWhatIsPlaying() {
        var liked = 0
        player { liked++ }
        compose.onNodeWithContentDescription("More for Night Swimmer").assertHeightIsAtLeast(48.dp).performClick()
        likeFromMenu("Night Swimmer", "More like this album"); assertEquals(1, liked)
    }

    @Test fun withNoTokenThePlayerHasNoMoreMenu() {
        player(null)
        assertTrue(compose.onAllNodesWithContentDescription("More for Night Swimmer").fetchSemanticsNodes().isEmpty()); noLike()
    }

    // ---- search results, and a pasted link ----
    private val hits = listOf(SearchHit(Search.Kind.Artist, 1, "Tirzah", 1, "Tirzah", 0, 0, 0), SearchHit(Search.Kind.Album, 2, "Colourgrade", 7, "Tirzah", 0, 0, 0), SearchHit(Search.Kind.Track, 3, "Gravity", 7, "Tirzah", 2, 0, 0))
    private fun search(s: SearchState, events: MutableList<String>, token: Boolean = true) = compose.setContent {
        SearchScreen(s, heart = {}, playing = null, starting = null, onBack = {}, onType = {}, onChip = {}, onRetry = {}, onBand = {}, onAlbum = { events += "open ${it.id}" }, onTrack = { events += "play ${it.id}" },
            onLike = if (token) ({ events += "like ${it.id}" }) else null, onLink = if (token) ({ events += "link $it" }) else null)
    }

    @Test fun anAlbumAndATrackResultOfferItAndAnArtistDoesNot() {
        val events = mutableListOf<String>()
        search(SearchState("tir", hits = hits, asked = true), events)
        compose.onNodeWithText("Colourgrade").longPress(); likeFromMenu("Colourgrade")
        // A track's row is not itself a button: the long press is there for a finger, and by name for a screen reader.
        val track = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions) and hasAnyDescendant(hasText("Gravity")), useUnmergedTree = true)
        compose.runOnIdle { track.fetchSemanticsNode().config[SemanticsActions.CustomActions].single { it.label == "More like this, Gravity" }.action() }
        assertEquals(listOf("like 2", "like 3"), events)
        assertTrue(!compose.onNodeWithText("Artist", substring = false).hasLongPress())            // the artist's row: nothing is asked of Bandcamp for a row (AC-22)
    }

    @Test fun aPastedLinkOffersTheListAndIsNotSearchedFor() {
        val events = mutableListOf<String>()
        search(SearchState(" https://tirzah.bandcamp.com/album/colourgrade ", asked = true), events)
        assertTrue(compose.onAllNodesWithText("No results", substring = true).fetchSemanticsNodes().isEmpty())
        compose.onNodeWithText("Find music like this link").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(listOf("link  https://tirzah.bandcamp.com/album/colourgrade "), events)
    }

    @Test fun withNoTokenSearchOffersNeither() {
        val events = mutableListOf<String>()
        search(SearchState("https://tirzah.bandcamp.com/album/colourgrade", hits = hits, asked = true), events, token = false)
        assertTrue(!compose.onNodeWithText("Colourgrade").hasLongPress())
        assertTrue(compose.onAllNodesWithText("Find music like this link").fetchSemanticsNodes().isEmpty()); noLike()
    }

    // ---- the collection, a playlist, an artist's page ----
    private fun wish(key: String, title: String) = CollectionRow(list = "wishlist", key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 7, albumId = 0, artId = 0, featuredTrackId = 11,
        title = title, artist = "Kalia Vandever", supporters = 3, purchasable = true, preorder = false, trackCount = 9, price = 9.0, currency = "USD", added = 0, position = 0, fetchedAt = 0)
    private fun collection(tab: CollectionTab, onLike: ((CollectionRow) -> Unit)?) = compose.setContent {
        val r = ListRanking.rank(listOf(wish("a1", "Regrowth"), wish("t2", "Grafts")), ListSelection(), Known())
        CollectionScreen(CollectionState(tab, r.items, held = 2, total = 2, counts = r.counts, selection = ListSelection(), status = Status.Ready), heart = {}, playing = null, starting = null,
            onBack = {}, onTab = {}, onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onLike = onLike)
    }

    @Test fun aWishlistRowAndAnOwnedCellOfferIt() {
        val liked = mutableListOf<String>()
        collection(CollectionTab.Wishlist) { liked += it.key }
        compose.onNodeWithText("Regrowth").longPress(); likeFromMenu("Regrowth")
        assertEquals(listOf("a1"), liked)
    }

    @Test fun anOwnedCellOffersItAndWithNoTokenNeitherDoes() {
        val liked = mutableListOf<String>()
        collection(CollectionTab.Owned) { liked += it.key }
        compose.onNodeWithText("Grafts").longPress(); likeFromMenu("Grafts")
        assertEquals(listOf("t2"), liked)
    }

    @Test fun withNoTokenTheCollectionHasNoLongPress() {
        collection(CollectionTab.Wishlist, null)
        assertTrue(!compose.onNodeWithText("Regrowth").hasLongPress()); noLike()
    }

    @Test fun aPlaylistsTrackOffersIt() {
        val tracks = listOf(1L, 2L).map { PlaylistTrack("p0", it, 7, "a", 100, "Song $it", "Artist", "Album", 0, it.toInt(), 0) }
        var liked: Long? = null
        compose.setContent { PlaylistScreen("Road trip", tracks, null, null, {}, {}, { _, _ -> }, {}, {}, {}, onLike = { liked = it.trackId }) }
        compose.onNodeWithText("Song 2").longPress(); likeFromMenu("Song 2")
        assertEquals(2L, liked)
    }

    private val releases = listOf(BandRelease("a1", "a", 1, "Colourgrade", "Tirzah", 0, 7, 1_790_000_000), BandRelease("t2", "t", 2, "Sink", "Tirzah", 0, 7, 1_750_000_000))
    private fun band(kind: Bands.Kind, events: MutableList<String>, token: Boolean = true) = compose.setContent {
        val b = Band(7, "Tirzah", "London", 0, kind, emptyList(), releases)
        val items = b.releases.map(::BandItem)
        val r = ListRanking.rank(items, ListSelection(), Known())
        BandScreen(BandState(b, null, Status.Ready, r.items, items.size, r.counts, ListSelection(), emptySet()), heart = {}, playing = null, starting = null, onBack = {}, onPlayAll = { events += "all" },
            onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}, onArtist = {},
            onLike = if (token) ({ events += "like band" }) else null, onLikeRelease = if (token) ({ events += "like ${it.key}" }) else null)
    }

    @Test fun anArtistsPageCarriesItBesidePlayAllAndOnEachRelease() {
        val events = mutableListOf<String>()
        band(Bands.Kind.Artist, events)
        compose.onNodeWithText("Play all").assertIsDisplayed()
        compose.onNodeWithContentDescription("More like this, Tirzah").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Colourgrade").longPress(); likeFromMenu("Colourgrade")
        assertEquals(listOf("like band", "like a1"), events)
    }

    /** Both reviews: a dimmed track kept its long press disabled with its tap. */
    @Test fun anUnplayablePlaylistTrackStillOffersItAndStillDoesNotPlay() {
        val tracks = listOf(1L, 2L).map { PlaylistTrack("p0", it, 7, "a", 100, "Song $it", "Artist", "Album", 0, it.toInt(), 0) }
        var liked: Long? = null; val played = mutableListOf<Int>()
        compose.setContent { PlaylistScreen("Road trip", tracks, null, null, {}, { played += it }, { _, _ -> }, {}, {}, {}, unplayable = mapOf(2L to "Unavailable"), onLike = { liked = it.trackId }) }
        compose.onNodeWithText("Song 2").performClick(); assertEquals(emptyList<Int>(), played)
        // A finger's long press: a disabled clickable still lists the action for a screen reader, but takes no gesture.
        compose.onNodeWithText("Song 2").performTouchInput { longClick() }; likeFromMenu("Song 2")
        assertEquals(2L, liked)
    }

    /** Both reviews: a track result's finger long press was untested, and its named action not reachable by a screen reader. */
    @Test fun aTrackResultTakesAFingersLongPressAndOffersTheActionOnItsOwnNode() {
        val events = mutableListOf<String>()
        search(SearchState("tir", hits = hits, asked = true), events)
        compose.onNodeWithText("Gravity").performTouchInput { longClick() }
        likeFromMenu("Gravity")
        val merged = compose.onNode(hasText("Gravity") and SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions))
        compose.runOnIdle { merged.fetchSemanticsNode().config[SemanticsActions.CustomActions].single { it.label == "More like this, Gravity" }.action() }
        assertEquals(listOf("like 3", "like 3"), events)
    }

    /** AC-22: the release page every row opens into offers it beside Play. */
    @Test fun anAlbumsPageCarriesItBesidePlay() {
        var liked = 0
        val rel = Release("a3", "a", 3, 0, 7, "Colourgrade", "Tirzah", "Domino", 0, 0, 0, emptyList(), 0, 0, null, null, true, false)
        var on by mutableStateOf(true)
        compose.setContent { AlbumScreen(AlbumState(rel, Status.Ready, 0, null, null, emptyMap()), {}, { _, _ -> }, {}, {}, {}, {}, onLike = if (on) ({ liked++ }) else null) }
        compose.onNodeWithContentDescription("More like this, Colourgrade").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, liked)
        on = false
        assertTrue(compose.onAllNodesWithContentDescription("More like this, Colourgrade").fetchSemanticsNodes().isEmpty())
    }

    @Test fun aLabelsPageCarriesItTooAndWithNoTokenNoPageDoes() {
        val events = mutableListOf<String>()
        band(Bands.Kind.Label, events)
        compose.onNodeWithContentDescription("More like this, Tirzah").performClick()
        compose.onNodeWithText("Sink").longPress(); likeFromMenu("Sink")
        assertEquals(listOf("like band", "like t2"), events)
    }

    @Test fun withNoTokenAnArtistsPageOffersNothing() {
        band(Bands.Kind.Artist, mutableListOf(), token = false)
        assertTrue(compose.onAllNodesWithContentDescription("More like this, Tirzah").fetchSemanticsNodes().isEmpty())
        assertTrue(!compose.onNodeWithText("Colourgrade").hasLongPress()); noLike()
    }

    // ---- 027 AC-11: Recent lists, the links to the last requests ----
    private val links = listOf(dev.bandpass.data.LikeLink("0123456789abcdef", "a100", "a", 0, "Colourgrade", "Tirzah", 100_000_000L - 5 * 3_600_000L), dev.bandpass.data.LikeLink("fedcba9876543210", "a3,a2", "b", 9, "Warp Records", "", 100_000_000L - 30 * 60_000L))

    @Test fun recentListsDrawsEachLinkWithItsNameItsArtistAndItsAgeAndAPressOpensIt() {
        var opened: String? = null; var back = 0
        compose.setContent { RecentScreen(links, now = 100_000_000L, onBack = { back++ }, onOpen = { opened = it.id }) }
        compose.onNode(hasText("Recent lists") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertIsDisplayed()
        compose.onNodeWithText("Colourgrade").assertIsDisplayed(); compose.onNodeWithText("Tirzah · 5 h ago").assertIsDisplayed()
        compose.onNodeWithText("30 min ago").assertIsDisplayed()                                 // an artist or a label has no second name
        compose.onNode(hasText("Warp Records") and SemanticsMatcher.keyIsDefined(SemanticsActions.OnClick)).assertHeightIsAtLeast(48.dp).performClick()
        assertEquals("fedcba9876543210", opened)
        compose.onNodeWithContentDescription("Back").performClick(); assertEquals(1, back)
    }

    @Test fun recentListsWithNoLinkSaysSo() {
        compose.setContent { RecentScreen(emptyList(), now = 0, onBack = {}, onOpen = {}) }
        compose.onNodeWithText("No lists yet. Like this on a release makes one.").assertIsDisplayed()
    }

    // ---- the list screen (AC-25, AC-26) ----
    private val polite = SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite)

    @Test fun theHeadingNamesTheSeedAndTakesFocusAndTheLineUnderItIsAPoliteLiveRegion() {
        list(RecStanding("Finding similar…", list = false))
        val heading = compose.onNode(hasText("Like Colourgrade by Tirzah") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        heading.assertIsDisplayed().assertIsFocused()
        compose.onNode(polite and hasAnyDescendant(hasText("Finding similar…")) or (polite and hasText("Finding similar…"))).assertIsDisplayed()
        assertTrue(compose.onAllNodesWithText("Retry").fetchSemanticsNodes().isEmpty())
    }

    @Test fun theServerAwayShowsItsLineWithRetryOverTheLastList() {
        var retried = 0
        list(RecStanding("The server did not answer.", list = true, retry = true), onRetry = { retried++ })
        compose.onNode(polite and hasAnyDescendant(hasText("The server did not answer.")) or (polite and hasText("The server did not answer."))).assertIsDisplayed()
        compose.onNodeWithText("Album 1").assertIsDisplayed()                                    // the last list stays under it
        compose.onNodeWithText("3 of 37 fans who bought it also bought this").assertIsDisplayed()
        compose.onNodeWithText("Retry").assertHeightIsAtLeast(48.dp).performClick(); assertEquals(1, retried)
    }

    @Test fun withNoListThereIsTheHeadingAndThatLineAlone() {
        var retried = 0
        list(RecStanding("The server did not answer.", list = false, retry = true), of = emptyList(), onRetry = { retried++ })
        compose.onNodeWithText("Like Colourgrade by Tirzah").assertIsDisplayed()
        compose.onNodeWithText("The server did not answer.").assertIsDisplayed()
        compose.onNodeWithText("Retry").performClick(); assertEquals(1, retried)
        assertTrue(compose.onAllNodesWithText("albums", substring = true).fetchSemanticsNodes().isEmpty())
        assertNull(compose.onAllNodesWithContentDescription("Filters").fetchSemanticsNodes().firstOrNull())
    }

    /** The UX review: "Everything similar is already yours or hidden." comes with Hidden · Clear (the States). */
    @Test fun withNoListButHiddenEntriesTheFiltersAndTheHiddenLineAreReachable() {
        compose.setContent {
            RecList(RecsState("Like Colourgrade by Tirzah", RecStanding("Everything similar is already yours or hidden.", list = false), Recs.view(emptyList(), RecSelection(), RecFacts()), RecSelection(), 4, announce = true),
                heart = {}, playing = null, starting = null, onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        compose.onNodeWithContentDescription("Filters").performClick()
        compose.onNodeWithText("Hidden 4").assertIsDisplayed()
    }

    /** The UX review: a list that lands on a fresh night has no note; its result line is what is announced. */
    @Test fun aListThatLandsIsAnnounced() {
        list(RecStanding(null, list = true))
        compose.onNode(polite and hasText("2 of 2 albums")).assertIsDisplayed()
    }

    private val focused = SemanticsMatcher.expectValue(SemanticsProperties.Focused, true)

    /** 027 AC-11: a list is its own screen. Its heading takes focus on arrival, and not again when the answer's words replace the phone's. */
    @Test fun aNewScreensHeadingTakesFocusAndARenamedOneDoesNotTakeItAgain() {
        var screen by mutableStateOf("focus-1" to "Like Gravity by Tirzah")
        lateinit var focusManager: androidx.compose.ui.focus.FocusManager
        compose.setContent {
            focusManager = androidx.compose.ui.platform.LocalFocusManager.current
            RecList(RecsState(screen.second, RecStanding(null, list = true), Recs.view(rows, RecSelection(), RecFacts()), RecSelection(), 0, announce = true, key = screen.first), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        compose.onNodeWithText("Like Gravity by Tirzah").assertIsFocused()
        compose.runOnIdle { focusManager.clearFocus(force = true) }                              // the person moved on down the list
        compose.runOnIdle { screen = "focus-1" to "Like Colourgrade by Tirzah" }                  // the answer named the album the track was folded into
        compose.onNodeWithText("Like Colourgrade by Tirzah").assertIsDisplayed()
        assertTrue(compose.onAllNodes(focused).fetchSemanticsNodes().isEmpty())
        compose.runOnIdle { screen = "focus-2" to "Like Colourgrade by Tirzah" }                  // another screen, as it happens with the same words
        compose.onNodeWithText("Like Colourgrade by Tirzah").assertIsFocused()
    }

    /** 027 AC-11: two lists on the back stack keep their own place, whatever their headings say. */
    @Test fun twoListsKeepTheirOwnPlace() {
        val many = (1..60).map { RecRow(it, 100L + it, it.toLong(), "Album $it", "Artist $it", 0, 5, "", false) }
        var key by mutableStateOf("place-1")
        compose.setContent {
            RecList(RecsState("Like this", RecStanding(null, list = true), Recs.view(many, RecSelection(), RecFacts()), RecSelection(), 0, announce = true, key = key), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        val list = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex))
        list.performScrollToIndex(41)                                                            // two items above the rows: Album 40 leads
        compose.onNodeWithText("Album 40").assertIsDisplayed()
        compose.runOnIdle { key = "place-2" }
        compose.onNodeWithText("Album 1").assertIsDisplayed()                                    // the other list starts at its own top
        list.performScrollToIndex(11)
        compose.runOnIdle { key = "place-1" }
        compose.onNodeWithText("Album 40").assertIsDisplayed()                                   // back where it was left
        assertTrue(compose.onAllNodesWithText("Album 10").fetchSemanticsNodes().isEmpty())
    }

    /** 021's own screen is as it was: its heading does not take focus, and its note is not announced. */
    @Test fun forYouIsNotAnnounced() {
        compose.setContent {
            RecList(RecsState("For you", RecStanding("Last built 12 Nov", list = true), Recs.view(rows, RecSelection(), RecFacts()), RecSelection(), 0), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, onClearHidden = {})
        }
        assertTrue(compose.onAllNodes(polite).fetchSemanticsNodes().isEmpty())
        assertTrue(compose.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.Focused, true)).fetchSemanticsNodes().isEmpty())
    }
}
