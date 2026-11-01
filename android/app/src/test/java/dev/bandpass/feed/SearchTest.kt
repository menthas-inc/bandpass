package dev.bandpass.feed

import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Search
import dev.bandpass.bandcamp.SearchHit
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Search (feature spec item 9, AC-15): 300 ms after the last keystroke, from two characters, one in flight. */
@OptIn(ExperimentalCoroutinesApi::class)
class SearchTest {
    private val hit = SearchHit(Search.Kind.Album, 1, "x", 2, "y", 0, 0, 0)
    // The query runs in backgroundScope, which advanceUntilIdle leaves alone: move the clock instead.
    private fun TestScope.settle() { advanceTimeBy(1_000); runCurrent() }

    @Test fun typingQuicklyMakesOneRequestForTheLastText() = runTest {
        val asked = mutableListOf<Pair<String, Search.Filter>>()
        val q = SearchQuery(backgroundScope) { text, filter -> asked += text to filter; Got.Ok(listOf(hit)) }
        "four tet".indices.forEach { i -> if (i > 0) delay(80); q.type("four tet".take(i + 1)) }
        advanceTimeBy(299)
        assertTrue(asked.isEmpty())
        settle()
        assertEquals(listOf("four tet" to Search.Filter.All), asked)
        assertEquals(listOf(hit), q.state.value.hits)
    }

    @Test fun oneCharacterAsksNothing() = runTest {
        val asked = mutableListOf<String>()
        val q = SearchQuery(backgroundScope) { text, _ -> asked += text; Got.Ok(emptyList()) }
        q.type("f")
        settle()
        assertTrue(asked.isEmpty())
    }

    @Test fun aNewerKeystrokeCancelsTheRequestInFlight() = runTest {
        val finished = mutableListOf<String>()
        val q = SearchQuery(backgroundScope) { text, _ -> if (text == "bur") awaitCancellation(); finished += text; Got.Ok(emptyList()) }
        q.type("bur")
        advanceTimeBy(400) // in flight, never answering
        assertTrue(q.state.value.busy)
        q.type("burial")
        settle()
        assertEquals(listOf("burial"), finished)
        assertTrue(!q.state.value.busy)
    }

    @Test fun aChipAsksAgainAtOnceWithItsFilter() = runTest {
        val asked = mutableListOf<Search.Filter>()
        val q = SearchQuery(backgroundScope) { _, f -> asked += f; Got.Ok(emptyList()) }
        q.type("warp"); settle()
        q.chip(Search.Filter.Labels); settle()
        assertEquals(listOf(Search.Filter.All, Search.Filter.Labels), asked)
    }
}
