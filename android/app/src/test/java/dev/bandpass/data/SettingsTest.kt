package dev.bandpass.data

import androidx.test.core.app.ApplicationProvider
import dev.bandpass.feed.Order
import dev.bandpass.feed.Range
import dev.bandpass.feed.Selection
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-11: the chosen order, range and filters are remembered across launches. */
@RunWith(RobolectricTestRunner::class)
class SettingsTest {
    @Test fun theSelectionIsRemembered() = runTest {
        val chosen = Selection(order = Order.Supporters, reversed = true, range = Range.Week, notOwned = true, fansOff = setOf(5, 6), otherOff = true)
        Settings(ApplicationProvider.getApplicationContext()).selection(chosen)
        assertEquals(chosen, Settings(ApplicationProvider.getApplicationContext()).selection.first())
    }
}
