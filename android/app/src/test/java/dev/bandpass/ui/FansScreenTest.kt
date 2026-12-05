package dev.bandpass.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.sync.FanPick
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 030 AC-7: Fans to follow as a screen. A press opens the fan's page; Remove takes the row off. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class FansScreenTest {
    @get:Rule val compose = createComposeRule()
    private val ann = FanPick(10, "ann-1", "Ann B", 12, 30)
    private val cy = FanPick(14, "cy", "cy", 1, 213)

    @Test fun aRowSaysWhoAndWhyAndItsPressesReachTheirHandlers() {
        val opened = ArrayList<FanPick>(); val removed = ArrayList<FanPick>()
        compose.setContent { FansScreen(listOf(ann, cy), null, {}, { opened += it }, { removed += it }) }
        compose.onNodeWithText("Fans to follow").assertIsDisplayed()
        compose.onNodeWithText("Ann B").assertIsDisplayed(); compose.onNodeWithText("@ann-1").assertIsDisplayed()
        compose.onNodeWithText("Bought 12 of yours first · 30 a year").assertIsDisplayed()
        compose.onNodeWithText("Bought 1 of yours first · 213 a year").assertIsDisplayed()
        compose.onNodeWithText("Ann B").performClick(); assertEquals(listOf(ann), opened)
        compose.onNodeWithContentDescription("Remove Ann B").performClick(); assertEquals(listOf(ann), removed)
        assertEquals(listOf(ann), opened)
    }

    /** The person, 2026-12-05: "only cut to top 5"; a removed fan lets the sixth in. */
    @Test fun fiveAtATime() {
        val seven = (1..7).map { FanPick(it.toLong(), "u$it", "Fan $it", 1, 12, it * 10L) }
        compose.setContent { FansScreen(seven, null, {}, {}, {}) }
        compose.onNodeWithText("Fan 5").assertIsDisplayed()
        compose.onNodeWithText("Fan 6").assertDoesNotExist()
    }

    @Test fun noneSaysWhy() {
        compose.setContent { FansScreen(emptyList(), "Connect to the Bandpass server in Settings to see fans to follow.", {}, {}, {}) }
        compose.onNodeWithText("Connect to the Bandpass server in Settings to see fans to follow.").assertIsDisplayed()
    }
}
