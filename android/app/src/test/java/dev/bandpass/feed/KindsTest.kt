package dev.bandpass.feed

import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 034 AC-2, AC-3: the tree of radios and the three to discover. */
class KindsTest {
    private val house = Kinds.ALL.first { it.name == "House" }
    private fun e(id: Long, kind: String, sub: String, size: Long, tier: Int = 0, mixed: Boolean = false) = SceneEntry(id, "R$id", "", emptyList(), tier, size, Kinds.place(kind, sub), mixed)
    private val index = listOf(
        e(1, "House", "Deep house", 10), e(2, "House", "Deep house", 30), e(3, "House", "Deep house", 20), e(4, "House", "Deep house", 900, tier = 1), e(5, "House", "Lo-fi", 5),
        e(6, "House", "Lo-fi", 50, tier = 1, mixed = true), e(7, "Chill", "Trip-hop", 5), e(8, "Ambient", "Drone", 5), e(9, "Polka", "Zydeco", 5), e(10, "Chill", "Trip-hop", 5, mixed = true),
    )
    private val mine = listOf(MyScene(3, "R3", 12), MyScene(6, "R6", 4))

    @Test fun aKindListsYoursThenItsSubgroupsLargestFirstOrdinaryBeforeOneLabel() {
        val v = Kinds.page(index, mine, house, null)
        assertEquals(5, v.count)                                                                  // the catch-all is not browsed, nor counted
        assertEquals(listOf("Deep house" to 4, "Lo-fi" to 1), v.subs)
        assertEquals(listOf(3L to 12), v.yours.map { it.id to it.count })
        assertEquals(listOf(listOf(2L, 1L), listOf(5L)), v.sections.map { s -> s.hits.map { it.id } })
    }

    @Test fun aChipNarrowsThePageAndKeepsTheOthersToPress() {
        val v = Kinds.page(index, mine, house, "Deep house")
        assertEquals(listOf("Deep house" to 4, "Lo-fi" to 1), v.subs)
        assertEquals(listOf(2L, 1L, 4L), v.sections.single().hits.map { it.id })
        assertEquals(emptyList<Long>(), Kinds.page(index, mine, house, "Lo-fi").yours.map { it.id })
    }

    @Test fun yoursIsCutToTwoUnderAllAndWholeUnderItsOwnChip() {
        val own = listOf(MyScene(2, "R2", 9), MyScene(1, "R1", 8), MyScene(5, "R5", 7))
        val all = Kinds.page(index, own, house, null)
        assertEquals(listOf(2L, 1L), all.yours.map { it.id }); assertEquals(3, all.own)
        val v = Kinds.page(index, own, house, Kinds.YOURS)
        assertEquals(listOf(2L, 1L, 5L), v.yours.map { it.id }); assertEquals(emptyList<SubView>(), v.sections)
        // What the cut leaves out of Yours is not lost from its subgroup's page.
        assertEquals(listOf(2L, 1L), Kinds.page(index, own, house, "Deep house").yours.map { it.id })
    }

    @Test fun aRadioTheSortDoesNotKnowIsExperimental() {
        assertEquals("Experimental", Kinds.place("Polka", "Zydeco").kind.name)
        assertEquals(listOf(9L), Kinds.rows(index, mine, "Listening").first { it.kind.name == "Experimental" }.hits.map { it.id })
    }

    @Test fun aGroupIsItsEightKindsEachWithYoursFirst() {
        val rows = Kinds.rows(index, mine, "Dance")
        assertEquals(8, rows.size); assertEquals(house to 5, rows[0].kind to rows[0].count)
        assertEquals(listOf(3L, 2L, 1L, 5L, 4L), rows[0].hits.map { it.id })
        assertEquals(16, Kinds.ALL.size)
    }

    @Test fun discoverHoldsNothingOwnedPlayedMixedOrOneLabelsAndAKindOnce() {
        repeat(50) { seed ->
            val got = Kinds.discover(index, mine, played = setOf(1L), random = Random(seed))
            assertEquals(3, got.size)
            assertTrue("$got", got.none { it in setOf(1L, 3L, 4L, 6L, 10L) })
            assertEquals(3, got.map { id -> index.first { it.id == id }.place.kind }.distinct().size)
        }
        assertTrue((0..50).map { Kinds.discover(index, emptyList(), emptySet(), Random(it)) }.distinct().size > 1)
    }

    @Test fun onlyAPressThatStartsSomethingCounts() {
        assertEquals(listOf(true, true, false, true), listOf(Scenes.starts("a1", null, false), Scenes.starts("a1", "a2", false), Scenes.starts("a1", "a1", false), Scenes.starts("a1", "a1", true)))
    }

    /** AC-1: the most started first, then the last started; a radio the atlas no longer has is left out. */
    @Test fun theUsualAreTheMostStartedThatAreStillThere() {
        val plays = listOf(dev.bandpass.data.ScenePlay(1, 2, 5), dev.bandpass.data.ScenePlay(77, 9, 9), dev.bandpass.data.ScenePlay(3, 2, 8), dev.bandpass.data.ScenePlay(8, 4, 1))
        assertEquals(listOf(8L to 4, 3L to 2, 1L to 2), Scenes.usual(index, mine, plays).map { (h, n) -> h.id to n })
        assertEquals(12, Scenes.usual(index, mine, plays)[1].first.count)
        assertEquals(1, Scenes.usual(index, mine, plays, most = 1).size)
    }
}
