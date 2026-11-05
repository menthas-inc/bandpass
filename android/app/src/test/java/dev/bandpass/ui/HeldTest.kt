package dev.bandpass.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createComposeRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * The crash of 2026-11-04: a destroyed Activity drops its service bindings, and a controller never released was
 * released by Media3 when the service stopped, unbinding a second time ("Service not registered").
 */
@RunWith(RobolectricTestRunner::class)
class HeldTest {
    @get:Rule val compose = createComposeRule()

    @Test fun whatIsHeldIsReleasedOnceOnLeaving() {
        var shown by mutableStateOf(true)
        val released = mutableListOf<String>()
        var seen: String? = null
        compose.setContent { if (shown) seen = rememberHeld({ "controller" }, { released += it }).value }
        compose.waitForIdle()
        assertEquals("controller", seen)
        assertEquals(emptyList<String>(), released)
        shown = false
        compose.waitForIdle()
        assertEquals(listOf("controller"), released)
    }
}
