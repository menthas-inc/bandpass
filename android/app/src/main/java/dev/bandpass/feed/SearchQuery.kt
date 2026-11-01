package dev.bandpass.feed

import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Search
import dev.bandpass.bandcamp.SearchHit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** What the search screen draws: [busy] is the quiet in-flight state, [asked] tells "no results" from not asked yet. */
data class SearchState(
    val text: String = "", val filter: Search.Filter = Search.Filter.All, val hits: List<SearchHit> = emptyList(),
    val busy: Boolean = false, val failure: Failure? = null, val asked: Boolean = false,
)

/**
 * Search as the person types (feature spec item 9, AC-15): one request 300 ms after the last keystroke, from two
 * characters on, with one in flight; a newer keystroke or chip cancels the older request.
 */
class SearchQuery(private val scope: CoroutineScope, private val debounceMs: Long = 300, private val search: suspend (String, Search.Filter) -> Got<List<SearchHit>>) {
    private val current = MutableStateFlow(SearchState())
    val state: StateFlow<SearchState> = current.asStateFlow()
    private var job: Job? = null

    fun type(text: String) { current.update { it.copy(text = text) }; ask(debounceMs) }
    fun chip(filter: Search.Filter) { current.update { it.copy(filter = filter) }; ask(0) }

    private fun ask(wait: Long) {
        job?.cancel()
        val text = current.value.text.trim()
        val filter = current.value.filter
        if (text.length < 2) { current.update { it.copy(hits = emptyList(), busy = false, failure = null, asked = false) }; return }
        job = scope.launch {
            delay(wait)
            current.update { it.copy(busy = true) }
            val r = search(text, filter)
            current.update {
                when (r) {
                    is Got.Ok -> it.copy(hits = r.value, busy = false, failure = null, asked = true)
                    is Got.Fail -> it.copy(busy = false, failure = r.failure, asked = true)
                }
            }
        }
    }
}
