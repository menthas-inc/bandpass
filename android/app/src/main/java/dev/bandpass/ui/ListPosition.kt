package dev.bandpass.ui

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import java.util.concurrent.ConcurrentHashMap

/**
 * Where each list was left, for as long as the app runs (the person, 2026-11-03). A screen's rows arrive a moment after it
 * does, and an empty list falls to the top, so the place is put back once the rows are there, not before.
 */
private val held = ConcurrentHashMap<String, Pair<Int, Int>>()

/** [ready]: the list's rows have arrived. */
@Composable
fun rememberListPosition(key: String, ready: Boolean): LazyListState {
    val state = remember(key) { LazyListState() }
    Keep(key, ready, { state.scrollToItem(it.first, it.second) }, { state.firstVisibleItemIndex to state.firstVisibleItemScrollOffset })
    return state
}

@Composable
fun rememberGridPosition(key: String, ready: Boolean): LazyGridState {
    val state = remember(key) { LazyGridState() }
    Keep(key, ready, { state.scrollToItem(it.first, it.second) }, { state.firstVisibleItemIndex to state.firstVisibleItemScrollOffset })
    return state
}

@Composable
private fun Keep(key: String, ready: Boolean, restore: suspend (Pair<Int, Int>) -> Unit, now: () -> Pair<Int, Int>) {
    var settled by remember(key) { mutableStateOf(false) }
    LaunchedEffect(key, ready) {
        if (ready && !settled) { held[key]?.let { restore(it) }; settled = true }
    }
    // Only after the place is back: the top of a list still loading must not overwrite it.
    LaunchedEffect(key, settled) {
        if (settled) snapshotFlow(now).collect { held[key] = it }
    }
}
