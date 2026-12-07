package dev.bandpass.feed

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 033 P2: the phone's scene filter, the web's rules (W4). */
class SceneFilterTest {
    private val mine = List(12) { MyScene(100L + it, "Scene $it", 0) }

    @Test fun keepsEverythingWithNoneOnAnyOfSeveralAndNotInYourScenes() {
        val cuts = mapOf("a1" to 100, "a2" to 101, "a3" to 102, "a4" to 0, "t8" to 0, "t9" to 101)
        val keys = listOf("a1", "a2", "a3", "a4", "t8", "t9", "a99")
        assertTrue(keys.all { SceneFilter.keeps(it, cuts, emptySet()) })
        assertEquals(listOf("a1", "a2", "t8", "t9", "a99"), keys.filter { SceneFilter.keeps(it, cuts, setOf("s100", "s101")) })
        assertEquals(listOf("a1", "a2", "a4", "t8", "t9", "a99"), keys.filter { SceneFilter.keeps(it, cuts, setOf("s100", "s101", SceneFilter.NONE)) })
    }

    @Test fun drawsTheLargestEightThenMoreAndNotInYourScenesLast() {
        val cuts = HashMap<String, Int>(); val keys = ArrayList<String>()
        var n = 0
        for (i in 0 until 12) repeat(12 - i) { val k = "a${n++}"; cuts[k] = 100 + i; keys += k }
        keys += listOf("a900", "a901"); cuts["a900"] = 0; cuts["a901"] = 0
        val (g, order) = SceneFilter.rows(mine, cuts, keys, emptySet(), emptyList(), expanded = false)
        assertEquals(listOf("s100" to 12, "s101" to 11, "s102" to 10, "s103" to 9, "s104" to 8, "s105" to 7, "s106" to 6, "s107" to 5, SceneFilter.NONE to 2), g!!.rows.map { it.id to it.count })
        assertEquals("Scene 0", g.rows.first().label); assertEquals("Not in your scenes", g.rows.last().label)
        assertEquals(4, g.more)
        assertTrue(SceneFilter.rows(mine, cuts, keys, setOf("s111"), order, false).first!!.rows.any { it.id == "s111" && it.on })
        assertEquals(13, SceneFilter.rows(mine, cuts, keys, emptySet(), order, true).first!!.rows.size)
    }

    @Test fun aDrawnSceneKeepsItsPlaceAsTheListGrows() {
        val cuts = mapOf("a1" to 100, "a2" to 100, "a3" to 101, "a4" to 102, "a5" to 102, "a6" to 102)
        val (_, first) = SceneFilter.rows(mine, cuts, listOf("a1", "a2", "a3"), emptySet(), emptyList(), false)
        assertEquals(listOf("s100", "s101"), first)
        val (g, _) = SceneFilter.rows(mine, cuts, listOf("a3", "a4", "a5", "a6"), emptySet(), first, false)
        assertEquals(listOf("s100" to 0, "s101" to 1, "s102" to 3), g!!.rows.map { it.id to it.count })
    }

    @Test fun nothingDrawnWhenEverythingIsUnderNoneOrTheFanHasNoScenesOrNothingIsAnswered() {
        assertNull(SceneFilter.rows(mine, mapOf("a1" to 0), listOf("a1"), emptySet(), emptyList(), false).first)
        assertNull(SceneFilter.rows(emptyList(), mapOf("a1" to 100), listOf("a1"), emptySet(), emptyList(), false).first)
        assertNull(SceneFilter.rows(mine, emptyMap(), listOf("a1"), emptySet(), emptyList(), false).first)
    }

    @Test fun saysWhatIsKeptInOneClause() {
        assertNull(SceneFilter.clause(18, 60, emptySet(), mine))
        assertEquals("18 of 60 in Scene 0", SceneFilter.clause(18, 60, setOf("s100"), mine))
        assertEquals("24 of 60 in 2 scenes", SceneFilter.clause(24, 60, setOf("s100", "s101"), mine))
        assertEquals("27 of 60 in 2 scenes, or none of yours", SceneFilter.clause(27, 60, setOf("s100", "s101", SceneFilter.NONE), mine))
        assertEquals("9 of 60 not in your scenes", SceneFilter.clause(9, 60, setOf(SceneFilter.NONE), mine))
        assertEquals("1,200 of 4,000 in Scene 0, or none of yours", SceneFilter.clause(1_200, 4_000, setOf("s100", SceneFilter.NONE), mine))
        assertFalse(SceneFilter.keeps("a1", mapOf("a1" to 100), setOf("s101")))
    }
}
