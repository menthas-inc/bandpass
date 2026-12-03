package dev.bandpass.feed

import dev.bandpass.sync.TastePage
import dev.bandpass.sync.Tasted
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 026 slice D (AC-3, AC-11, the States): the scores, held in memory and nowhere else, and what a list says about them. */
class TasteScoresTest {
    /** A server whose score for a key is its number plus [shift], for the night [builtAt]. */
    private class Fake(var builtAt: Long = 100, var shift: Int = 0, val unscored: Set<String> = emptySet()) {
        val asked = ArrayList<List<String>>(); var answer: Tasted? = null; var failFrom = Int.MAX_VALUE; var newNightEachAsk = false
        suspend fun ask(keys: List<String>): Tasted {
            asked += keys
            if (asked.size >= failFrom) return answer!!
            if (newNightEachAsk) { builtAt++; shift++ }
            return Tasted.Ok(TastePage(builtAt, keys.filter { it !in unscored }.associateWith { it.drop(1).toInt() % 900 + shift }))
        }
    }
    private fun keys(n: Int) = List(n) { "a${it + 1}" }

    @Test fun fiveThousandKeysAreAskedInThreeRunsAndWhatIsHeldIsNotAskedAgain() = runTest {
        val f = Fake(unscored = setOf("a5000")); val t = TasteScores(f::ask)
        assertEquals(TasteNote("Sorted by your taste, 4,999 of 5,000 scored", scored = 4_999), t.load(9, keys(5_000)))
        assertEquals(listOf(2_000, 2_000, 1_000), f.asked.map { it.size }); assertEquals(keys(2_000), f.asked[0])
        assertEquals(4_999, t.scores.value.size); assertEquals(7, t.scores.value["a7"])
        // What is held costs nothing, and neither does a key asked and unscored, nor one of another shape (never sent).
        t.load(9, keys(5_000) + listOf("t7", "junk", "a1"))
        assertEquals(listOf("t7"), f.asked.last()); assertEquals(4, f.asked.size)
        // The count is of the list at hand (AC-3).
        val g = Fake(unscored = (49..60).map { "a$it" }.toSet())
        assertEquals(TasteNote("Sorted by your taste, 48 of 60 scored", scored = 48), TasteScores(g::ask).load(9, keys(60)))
    }

    @Test fun aNewNightEmptiesTheMapAndStartsAgainSoNoListMixesTwo() = runTest {
        val f = Fake(); val t = TasteScores(f::ask)
        t.load(9, listOf("a1", "a2")); assertEquals(mapOf("a1" to 1, "a2" to 2), t.scores.value)
        f.builtAt = 200; f.shift = 100
        val note = t.load(9, listOf("a1", "a2", "a3"))
        assertEquals(mapOf("a1" to 101, "a2" to 102, "a3" to 103), t.scores.value)                 // last night's two are gone, and asked for again
        assertEquals(listOf(listOf("a1", "a2"), listOf("a3"), listOf("a1", "a2")), f.asked)
        assertEquals(TasteNote("Sorted by your taste, 3 of 3 scored", scored = 3), note)
    }

    @Test fun aNightThatKeepsChangingStopsAfterOneRestartWithOneNightsScores() = runTest {
        val f = Fake().apply { newNightEachAsk = true }; val t = TasteScores(f::ask)
        val note = t.load(9, keys(4_001))
        assertEquals(3, f.asked.size)                                                               // the first run, the one that showed a new night, one more: not a loop
        assertTrue(note.retry); assertEquals(Taste.AWAY, note.line)
        // Every score held is one night's: a key's score less its own number is that night's shift.
        assertEquals(1, t.scores.value.map { (k, v) -> v - k.drop(1).toInt() % 900 }.toSet().size)
    }

    @Test fun anotherFansTokenStartsEmpty() = runTest {
        val f = Fake(); val t = TasteScores(f::ask)
        t.load(9, listOf("a1")); t.load(9, listOf("a1")); assertEquals(1, f.asked.size)
        f.shift = 50; t.load(10, listOf("a2"))
        assertEquals(mapOf("a2" to 52), t.scores.value)                                             // nothing of fan 9's
        t.load(9, listOf("a1")); assertEquals(3, f.asked.size)
    }

    @Test fun theServerStoppingMidListKeepsWhatLandedAndSaysSoWithTryAgain() = runTest {
        val f = Fake().apply { failFrom = 2; answer = Tasted.Away }; val t = TasteScores(f::ask)
        assertEquals(TasteNote("Your taste: the server did not answer", retry = true, scored = 2_000), t.load(9, keys(3_000)))
        assertEquals(2_000, t.scores.value.size)
        f.failFrom = Int.MAX_VALUE
        assertEquals(TasteNote("Sorted by your taste, 3,000 of 3,000 scored", scored = 3_000), t.load(9, keys(3_000)))   // Try again asks for the rest
        assertEquals(1_000, f.asked.last().size)
    }

    @Test fun eachStateHasItsSentence() = runTest {
        val f = Fake(unscored = setOf("a1")).apply { failFrom = 1 }; val t = TasteScores(f::ask)
        assertEquals(TasteNote("Your taste needs the Bandpass server."), t.load(null, listOf("a1"))); assertEquals(0, f.asked.size)   // not connected: nobody is asked
        f.answer = Tasted.Refused; assertEquals(TasteNote("Your taste needs the Bandpass server."), t.load(9, listOf("a1")))
        f.answer = Tasted.None; assertEquals(TasteNote("Your taste is built overnight. Nothing to sort by yet."), t.load(9, listOf("a1")))
        f.answer = Tasted.TooMany; assertEquals(TasteNote("Your taste: the server did not answer", retry = true), t.load(9, listOf("a1")))
        f.failFrom = Int.MAX_VALUE; assertEquals(TasteNote("Nothing here has a score yet."), t.load(9, listOf("a1")))
        assertEquals("Sorting by your taste…", Taste.ASKING)
    }
}
