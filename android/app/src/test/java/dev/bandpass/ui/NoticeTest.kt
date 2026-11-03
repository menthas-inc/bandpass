package dev.bandpass.ui

import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The person, 2026-11-03: the error message never went away. */
@RunWith(RobolectricTestRunner::class)
class NoticeTest {
    @get:Rule val compose = createComposeRule()

    @Test fun anErrorHidesItselfAfterFiveSeconds() = runTest {
        val host = SnackbarHostState()
        assertEquals(SnackbarResult.Dismissed, host.brief("Couldn't update your wishlist", "Retry"))
        assertEquals(5_000L, testScheduler.currentTime)
        assertNull(host.currentSnackbarData)
    }

    @Test fun aTapOnTheMessageHidesIt() {
        val host = SnackbarHostState()
        compose.setContent { Notices(host) }
        CoroutineScope(Dispatchers.Main).launch { host.showSnackbar("Couldn't update your wishlist", "Retry") }
        compose.waitForIdle()
        compose.onNodeWithText("Couldn't update your wishlist").performClick()
        compose.waitForIdle()
        assertNull(host.currentSnackbarData)
    }
}
