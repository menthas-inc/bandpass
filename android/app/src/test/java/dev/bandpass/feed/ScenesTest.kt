package dev.bandpass.feed

import dev.bandpass.data.RecRow
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 032 AC-2 to AC-4 and AC-6: the Radio screen's search, on the phone alone, and what Play on a scene plays. */
class ScenesTest {
    private val index = listOf(
        SceneEntry(1, "Detroit house", "Warm groove from the motor city", listOf("deep detroit"), 0, 500),
        SceneEntry(2, "Groove house, Detroit", "", emptyList(), 0, 100),
        SceneEntry(3, "Detroit techno", "Machine grooves", emptyList(), 0, 900),
        SceneEntry(4, "Groove Detroit house label", "", emptyList(), 1, 2_000),
        SceneEntry(5, "Chicago house", "The groove of Detroit's neighbour", emptyList(), 0, 3_000),
        SceneEntry(6, "Ambient", "", listOf("dreamy textures"), 0, 50),
    )
    private val mine = listOf(MyScene(3, "Detroit techno", 40), MyScene(1, "Detroit house", 12), MyScene(99, "Scene 99", 3))
    private fun ids(q: String) = Scenes.search(index, mine, q).map { it.id }

    @Test fun anEmptyBoxListsTheFansOwnScenesInTheNightsOrderShadedWithTheirCounts() {
        assertEquals(listOf(SceneHit(3, "Detroit techno", "Machine grooves", true, 40), SceneHit(1, "Detroit house", "Warm groove from the motor city", true, 12), SceneHit(99, "Scene 99", "", true, 3)),
            Scenes.search(index, mine, ""))
        assertEquals(listOf(3L, 1L, 99L), ids("  ,.  "))                                              // punctuation alone is no words
    }

    @Test fun everyWordStartsAWordOfTheSceneInAnyOrder() {
        assertEquals(listOf(1L, 2L, 4L, 5L), ids("detroit house groove"))
        assertEquals(ids("detroit house groove"), ids("groo detr hou"))
        assertEquals(ids("detroit house groove"), ids("DETROIT, House! groove"))
        assertEquals(listOf(3L), ids("detroit techno"))                                            // no other word starts "techno"
        assertEquals(listOf(6L), ids("textures dream"))                                            // a search word, reversed
        assertEquals(emptyList<Long>(), ids("roit"))                                               // the start of a word, not its middle
    }

    @Test fun ownFirstThenNameBeforeSentenceThenOrdinaryBeforeOneLabelThenTheLarger() {
        val hits = Scenes.search(index, mine, "house")
        assertEquals(listOf(1L, 5L, 2L, 4L), hits.map { it.id })
        assertEquals(listOf(true, false, false, false), hits.map { it.mine })
        // 5 matches "groove" only through its sentence, so it falls behind the name matches whatever its size.
        assertEquals(listOf(3L, 1L, 2L, 4L, 5L), ids("groove"))                                    // both own match, in the night's order
        assertEquals(listOf(99L), ids("scene"))                                                    // an own scene the index does not hold matches on its own name
    }

    @Test fun atMostFifty() {
        val many = List(80) { SceneEntry(100L + it, "Ambient $it", "", emptyList(), 0, it.toLong()) }
        assertEquals(50, Scenes.search(many, emptyList(), "ambient").size)
        assertEquals(179L, Scenes.search(many, emptyList(), "ambient").first().id)
    }

    private fun row(i: Int, band: Long = 7) = RecRow(i, i.toLong(), band, "T$i", "A", 0, 1_000L + i, "", false)

    @Test fun playIsTheSceneShuffledWithNothingHiddenAndNothingThatCannotPlay() {
        val rows = List(250) { row(it + 1) } + row(999, band = 0)
        val out = Scenes.playable(rows, hidden = setOf("a5"), random = Random(1))
        assertEquals(200, out.size)
        assertTrue(out.none { it.key == "a5" || it.key == "a999" })
        assertEquals(out.size, out.distinct().size)
        assertNotEquals(rows.filter { it.key != "a5" }.take(200), out)                                  // shuffled
        assertEquals(listOf(row(2)), Scenes.playable(listOf(row(1), row(2)), setOf("a1")))
    }

    /** 2026-12-06: a scene's list sorts its own 200 on the phone: the server's order (most supporters), newest first, or shuffled. */
    @Test fun aScenesListSortsItsOwnRows() {
        val rows = List(4) { row(it + 1) }
        val released = mapOf("a1" to 10L, "a2" to 30L, "a4" to 20L)
        assertEquals(rows, Scenes.order(rows, SceneOrder.Supporters, released, 7))
        assertEquals(listOf("a2", "a4", "a1", "a3"), Scenes.order(rows, SceneOrder.Newest, released, 7).map { it.key })   // undated last
        val shuffled = Scenes.order(List(20) { row(it + 1) }, SceneOrder.Random, released, 7)
        assertEquals(List(20) { row(it + 1) }.toSet(), shuffled.toSet()); assertNotEquals(List(20) { row(it + 1) }, shuffled)
        assertEquals(shuffled, Scenes.order(List(20) { row(it + 1) }, SceneOrder.Random, released, 7))                     // one press, one order
    }

    /** The lead review: a scene's best-bought albums are the ones the fan most likely owns, so owned albums play after the rest. */
    @Test fun ownedAlbumsPlayAfterTheRest() {
        val rows = List(10) { row(it + 1) }
        val owned = setOf("a2", "a5", "a9")
        val out = Scenes.playable(rows, hidden = emptySet(), owned = owned, random = Random(3))
        assertEquals(10, out.size)
        assertEquals(owned, out.takeLast(3).map { it.key }.toSet())
        assertTrue(out.take(7).none { it.key in owned })
    }

    @Test fun eachStateHasItsOwnLine() {
        assertEquals(Scenes.NOT_YET, Scenes.line(atlas = false, mine = null, query = "house", hits = 0))
        assertEquals(Scenes.LOADING, Scenes.line(atlas = null, mine = null, query = "", hits = 0))            // asked, not answered yet
        assertEquals(null, Scenes.line(atlas = true, mine = null, query = "", hits = 0))                        // the fan's own not answered yet: no false "none" (UX review)
        assertEquals(Scenes.NONE_OWN, Scenes.line(atlas = true, mine = emptyList(), query = "", hits = 0))
        assertEquals(null, Scenes.line(atlas = true, mine = listOf(MyScene(1, "A", 1)), query = "", hits = 1))
        assertEquals(null, Scenes.line(atlas = true, mine = emptyList(), query = " dub techn ", hits = 0))      // nothing matching is the list's placeholder, not this line
        assertEquals(null, Scenes.line(atlas = true, mine = emptyList(), query = "dub", hits = 3))
    }

    @Test fun aScenesListStandsLikeAnyList() {
        val list = SceneRadio(2, "Leaf", listOf(row(1)))
        assertEquals(RecStanding(null, list = false), Scenes.standing(null, failed = false, sentence = "s", drawable = 0))       // asked: "Loading…"
        assertEquals(RecStanding(Scenes.AWAY, list = false, retry = true), Scenes.standing(null, failed = true, sentence = "s", drawable = 0))
        assertEquals(RecStanding(Scenes.AWAY, list = true, retry = true), Scenes.standing(list, failed = true, sentence = "s", drawable = 1))
        assertEquals(RecStanding(Scenes.NOTHING, list = false), Scenes.standing(SceneRadio(2, "Leaf", emptyList()), failed = false, sentence = "s", drawable = 0))
        assertEquals(RecStanding("Warm and wide", list = true), Scenes.standing(list, failed = false, sentence = "Warm and wide", drawable = 1))
        assertEquals(RecStanding(null, list = true), Scenes.standing(list, failed = false, sentence = "", drawable = 1))
    }
}
