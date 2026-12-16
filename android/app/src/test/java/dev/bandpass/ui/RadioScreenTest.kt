package dev.bandpass.ui

import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.unit.dp
import dev.bandpass.feed.Kinds
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.Place
import dev.bandpass.feed.SceneEntry
import dev.bandpass.feed.Scenes
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 032 AC-5, AC-9 and spec 034: Radio and the pages of its tree. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RadioScreenTest {
    @get:Rule val compose = createComposeRule()
    private val house = Kinds.ALL.first { it.name == "House" }
    private fun e(id: Long, name: String, sub: String, size: Long) = SceneEntry(id, name, if (id == 3L) "Machine grooves" else "", emptyList(), 0, size, Place(house, sub))
    private val index = listOf(e(3, "Detroit deep", "Deep house", 9), e(2, "Groove house", "Deep house", 8), e(4, "Third house", "Deep house", 7), e(6, "Fourth house", "Deep house", 6), e(5, "Dusty house", "Lo-fi & leftfield", 5))
    private val mine = listOf(MyScene(3, "Detroit deep", 40))
    private val hits = Scenes.search(index, mine, "").plus(index[1].hit(null))
    private val events = ArrayList<String>()
    private val press = RadioPress({ events += "open ${it.id}" }, { events += "play ${it.id}" })

    private fun show(s: RadioState) = compose.setContent {
        RadioScreen(s, press, onBack = {}, onType = { events += "type $it" }, onRetry = { events += "retry" }, onYours = { events += "yours" }, onOthers = { events += "others" }, onKind = { events += it.name }, onGroup = { events += it })
    }

    @Test fun thePageHoldsTheFansOwnTheUsualThreeToDiscoverAndTheTree() {
        show(RadioState("", emptyList(), null, failed = false, enabled = true,
            page = RadioPage(hits.take(1), listOf(index[1].hit(null) to 41), listOf(index[4].hit(null)), Kinds.GROUPS.map { it to Kinds.rows(index, mine, it) })))
        compose.onNodeWithText("Your radios").performClick()
        compose.onNodeWithText("41 plays").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play Groove house").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithContentDescription("Show others").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Dusty house").performClick()
        compose.onNode(hasScrollToNodeAction() and hasAnyDescendant(hasText("Discover something new"))).performScrollToNode(hasContentDescription("All 5 in Dance"))
        compose.onNodeWithContentDescription("All 5 in Dance").performClick()
        compose.onNodeWithText("House").performClick()
        assertEquals(listOf("yours", "play 2", "others", "open 5", "Dance", "House"), events)
    }

    /** Spec 037: the guest's Radio: the mark and Log in where Back was, and none of the fan's own. */
    @Test fun aGuestsRadioHasTheMarkAndLogInInPlaceOfBack() {
        compose.setContent {
            RadioScreen(RadioState("", emptyList(), null, failed = false, enabled = true, page = RadioPage(discover = listOf(index[4].hit(null)), groups = Kinds.GROUPS.map { it to Kinds.rows(index, emptyList(), it) })),
                press, onBack = {}, onType = {}, onRetry = {}, onLogIn = { events += "login" })
        }
        compose.onNodeWithText("Bandpass").assertIsDisplayed()
        compose.onNode(hasText("Log in") and hasClickAction()).assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(listOf("login"), events)
        for (gone in listOf("Back", "Settings")) assertEquals(gone, 0, compose.onAllNodesWithContentDescription(gone).fetchSemanticsNodes().size)
        for (gone in listOf("Your radios", "Your usual")) assertEquals(gone, 0, compose.onAllNodesWithText(gone).fetchSemanticsNodes().size)
        compose.onNodeWithText("Discover something new").assertIsDisplayed()
        compose.onNodeWithText("Radio").assertIsDisplayed()
    }

    @Test fun aKindOfAGuestHasNoYoursChip() {
        compose.setContent { KindScreen(house, index, emptyList(), OnAir(), press, onBack = {}, onGroup = {}) }
        compose.onNodeWithText("Deep house").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText(Kinds.YOURS).fetchSemanticsNodes().size)
    }

    @Test fun aSearchTakesThePagesPlaceAndSaysWhichAreYours() {
        show(RadioState("hou", hits, null, failed = false, enabled = true, page = RadioPage(hits.take(1))))
        assertEquals(0, compose.onAllNodesWithText("1 from your collection").fetchSemanticsNodes().size)
        compose.onNode(hasContentDescription("Detroit deep, Machine grooves, your radio, 40 of your albums") and hasClickAction()).assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Groove house").performClick()
        compose.onNodeWithContentDescription("Play Groove house").performClick()
        compose.onNode(hasSetTextAction()).performTextReplacement("detr")
        assertEquals(listOf("open 3", "open 2", "play 2", "type detr"), events)
    }

    @Test fun eachStateSaysItsLine() {
        show(RadioState("", emptyList(), Scenes.LOADING, failed = true, enabled = false))
        // The audit, 2026-12-14: a failed ask is said once; "Finding radios…" is not drawn under it.
        compose.onNodeWithText(Scenes.AWAY).assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText(Scenes.LOADING).fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription("Find a radio").assertIsNotEnabled()
        compose.onNodeWithText("Retry").performClick()
        assertEquals(listOf("retry"), events)
    }

    @Test fun nothingMatchingOffersToClearTheSearch() {
        show(RadioState("dub techn", emptyList(), null, failed = false, enabled = true, nothing = true))
        compose.onNodeWithText("No radio matches “dub techn”").assertIsDisplayed()
        compose.onNodeWithText("Clear the search").performClick()
        assertEquals(listOf("type "), events)
    }

    @Test fun theRadioThatPlaysSaysPause() {
        show(RadioState("hou", hits, null, failed = false, enabled = true, air = OnAir(playing = 2)))
        compose.onNodeWithContentDescription("Pause Groove house").assertIsDisplayed()
        compose.onNodeWithContentDescription("Play Detroit deep").assertIsDisplayed()
    }

    /** AC-6: a subgroup's count narrows the page; Back widens it, and leaves only from the whole. */
    @Test fun aKindNarrowsToASubgroupAndBackWidensIt() {
        lateinit var back: androidx.activity.OnBackPressedDispatcher
        compose.setContent {
            back = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            KindScreen(house, index, mine, OnAir(), press, onBack = { events += "back" }, onGroup = { events += "group" })
        }
        compose.onNodeWithText("40 of your albums").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Fourth house").fetchSemanticsNodes().size)      // two a subgroup
        compose.onNodeWithContentDescription("All 4 in Deep house").performClick()
        compose.onNodeWithText("Fourth house").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Dusty house").fetchSemanticsNodes().size)
        compose.runOnIdle { back.onBackPressed() }
        compose.onNodeWithText("Dusty house").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Fourth house").fetchSemanticsNodes().size)
        compose.onNodeWithText("Dance").performClick(); compose.onNodeWithContentDescription("Back").performClick()
        assertEquals(listOf("group", "back"), events)
    }

    /** Opened from a radio, the page stands at its subgroup, and Back goes back to the radio. */
    @Test fun aKindOpenedAtASubgroupIsLeftByBack() {
        lateinit var back: androidx.activity.OnBackPressedDispatcher
        compose.setContent {
            back = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            KindScreen(house, index, mine, OnAir(), press, onBack = {}, onGroup = {}, first = "Deep house")
        }
        compose.onNodeWithText("Fourth house").assertIsDisplayed()
        compose.runOnIdle { assertEquals(false, back.hasEnabledCallbacks()) }
        compose.onNodeWithText("All 5").performClick()
        compose.onNodeWithText("Dusty house").assertIsDisplayed()
    }

    /** The live pass, 2026-12-15: a press on the name of a section did nothing, only its count did. */
    @Test fun aSectionsNameShowsAllOfIt() {
        compose.setContent { KindScreen(house, index, mine, OnAir(), press, onBack = {}, onGroup = {}) }
        compose.onNodeWithText("Deep house").performClick()
        compose.onNodeWithText("Fourth house").assertIsDisplayed()
    }

    /** The live pass, 2026-12-15: the chip that was on stood past the edge of the screen. */
    @Test fun theChipThatIsOnIsOnScreen() {
        val many = List(8) { i -> e(20L + i, "Radio $i", "A long subgroup name $i", 9) } + e(40, "Last radio", "Zydeco house", 1)
        compose.setContent { KindScreen(house, many, emptyList(), OnAir(), press, onBack = {}, onGroup = {}, first = "Zydeco house") }
        compose.onNodeWithText("Zydeco house 1").assertIsDisplayed()
    }

    private val playing = androidx.compose.ui.test.SemanticsMatcher("says it is playing") { "playing" in it.config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.StateDescription) { null }.orEmpty().lowercase() }

    /** 034 AC-8: every level over the radio on the player shows it, and no other does. */
    @Test fun thePlayingRadioShowsOnEveryLevelOverIt() {
        val air = OnAir.of(null, 5, index, mine)
        assertEquals(OnAir(null, 5, Place(house, "Lo-fi & leftfield"), own = false), air)
        var page by mutableStateOf(0)
        compose.setContent { when (page) {
            0 -> RadioScreen(RadioState("", emptyList(), null, failed = false, enabled = true, air = air, page = RadioPage(hits.take(1), groups = Kinds.GROUPS.map { it to Kinds.rows(index, mine, it) })), press, {}, {}, {})
            1 -> GroupScreen("Dance", index, mine, OnAir.of(null, 5, index, mine), press, onBack = {}, onKind = {})
            else -> KindScreen(house, index, mine, air, press, onBack = {}, onGroup = {})
        } }
        compose.onNode(hasContentDescription("All 5 in Dance") and playing).assertExists()
        compose.onNode(hasText("House") and playing).assertExists()
        assertEquals(2, compose.onAllNodes(playing).fetchSemanticsNodes().size)
        page = 1
        compose.onNode(hasContentDescription("All 5 in House") and playing).assertExists()
        page = 2
        compose.onNode(hasText("Lo-fi & leftfield 1") and playing).assertExists()
        compose.onNode(hasContentDescription("All 1 in Lo-fi & leftfield") and playing).assertExists()
        assertEquals(0, compose.onAllNodes(hasText("Deep house", substring = true) and playing).fetchSemanticsNodes().size)
    }

    /** AC-8: the radio itself says it too, in a list and with its own list open, and no other does. */
    @Test fun thePlayingRadioShowsItsOwnWave() {
        var head by mutableStateOf(false); var on by mutableStateOf(2L)
        compose.setContent { if (head) RadioHead(hits.first { it.id == 2L }, OnAir(playing = on), androidx.compose.ui.Modifier, {}) {} else RadioScreen(RadioState("hou", hits, null, failed = false, enabled = true, air = OnAir(playing = on)), press, {}, {}, {}) }
        compose.onNode(hasText("Groove house", substring = true) and playing).assertExists()
        assertEquals(1, compose.onAllNodes(playing).fetchSemanticsNodes().size)
        head = true
        compose.onNode(hasText("Groove house") and playing).assertExists()
        on = 1; compose.waitForIdle()
        assertEquals(0, compose.onAllNodes(playing).fetchSemanticsNodes().size)
    }

    /** One of the fan's own lights Your radios as well; a catch-all has no place in the tree, and nothing playing lights nothing. */
    @Test fun ofTheFansOwnYourRadiosShowsItToo() {
        assertEquals(OnAir(null, 3, Place(house, "Deep house"), own = true), OnAir.of(null, 3, index, mine))
        assertEquals(OnAir(null, 3, null, own = false), OnAir.of(null, 3, index.map { it.copy(mixed = true) }, emptyList()))
        assertEquals(OnAir(7), OnAir.of(7, null, index, mine))
        show(RadioState("", emptyList(), null, failed = false, enabled = true, air = OnAir.of(null, 3, index, mine), page = RadioPage(hits.take(1))))
        compose.onNode(hasText("Your radios") and playing).assertExists()
    }

    @Test fun aKindIsSearchedOnItsOwn() {
        compose.setContent { KindScreen(house, index + SceneEntry(9, "Deep dub", "", emptyList(), 0, 1, Kinds.place("Techno & electro", "Dub techno")), mine, OnAir(), press, onBack = { events += "back" }, onGroup = {}) }
        compose.onNodeWithContentDescription("Find in House").performClick()
        compose.onNode(hasSetTextAction()).performTextInput("deep")
        compose.onNodeWithText("Detroit deep").assertIsDisplayed()
        assertEquals(0, compose.onAllNodesWithText("Deep dub").fetchSemanticsNodes().size)
        compose.onNodeWithContentDescription("Back").performClick()
        compose.onNodeWithText("Lo-fi & leftfield").assertIsDisplayed()
        assertEquals(emptyList<String>(), events)
    }

    @Test fun anOpenRadioPlaysAndLeadsBackToItsKind() {
        compose.setContent { RadioHead(hits[0], OnAir(), androidx.compose.ui.Modifier, { events += "kind" }) { events += "play" } }
        compose.onNodeWithText("House · Deep house").performClick()
        compose.onNodeWithText("Play this radio").assertHeightIsAtLeast(48.dp).performClick()
        assertEquals(listOf("kind", "play"), events)
    }
}
