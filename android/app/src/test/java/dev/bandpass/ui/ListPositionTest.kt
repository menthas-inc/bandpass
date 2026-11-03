package dev.bandpass.ui

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createComposeRule
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The person, 2026-11-03: a list jumped to the top on every return, because its rows arrive a moment after the screen does. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ListPositionTest {
    @get:Rule val compose = createComposeRule()
    private val rows = (1..200).map { "Row $it" }

    @Test fun aListComesBackToItsPlaceOnceItsRowsArrive() {
        var shown by mutableStateOf(true)
        var data by mutableStateOf(rows)
        var state: LazyListState? = null
        compose.setContent {
            if (shown) {
                val s = rememberListPosition("test-a", ready = data.isNotEmpty()).also { state = it }
                LazyColumn(state = s) { items(data) { Text(it) } }
            }
        }
        compose.waitForIdle()
        runBlocking { compose.runOnUiThread { }; state!!.let { s -> compose.runOnIdle { runBlocking { s.scrollToItem(40) } } } }
        compose.waitForIdle()
        shown = false; compose.waitForIdle()
        data = emptyList(); shown = true; compose.waitForIdle() // back on the screen, rows not here yet
        data = rows; compose.waitForIdle()
        assertEquals(40, state!!.firstVisibleItemIndex)
    }

    @Test fun eachListKeepsItsOwnPlace() {
        var key by mutableStateOf("test-b")
        var state: LazyListState? = null
        compose.setContent {
            val s = rememberListPosition(key, ready = true).also { state = it }
            LazyColumn(state = s) { items(rows) { Text(it) } }
        }
        compose.waitForIdle()
        compose.runOnIdle { runBlocking { state!!.scrollToItem(30) } }
        compose.waitForIdle()
        key = "test-c"; compose.waitForIdle()
        assertEquals(0, state!!.firstVisibleItemIndex)
    }
}
