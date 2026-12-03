package dev.bandpass.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.bandpass.feed.Taste
import dev.bandpass.feed.TasteScores
import dev.bandpass.sync.TastePage
import dev.bandpass.sync.Tasted
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** My collection's two tabs share one screen: Your taste's line and press belong to the tab that pressed (live pass, 2026-12-03). */
@RunWith(RobolectricTestRunner::class)
class TasteOrderTest {
    @get:Rule val compose = createComposeRule()

    private var tab by mutableStateOf("Wishlist")
    private val applied = mutableListOf<String>()

    private fun screen(holder: TasteScores) = compose.setContent {
        val t = tab
        val ui = rememberTaste(holder, fan = 1L, owner = t, keys = listOf("a1"), chosen = false) { applied += t }
        Column {
            Text("Your taste on $t", Modifier.clickable { ui.choose() })
            TasteLine(ui.note) {}
        }
    }

    @Test fun aTasteLineStaysWithTheListWhosePressMadeIt() {
        screen(TasteScores { Tasted.None })
        compose.onNodeWithText("Your taste on Wishlist").performClick()
        compose.onNodeWithText(Taste.NOT_BUILT).assertExists()

        tab = "Owned"
        compose.onNodeWithText(Taste.NOT_BUILT).assertDoesNotExist()

        compose.onNodeWithText("Your taste on Owned").performClick()
        compose.onNodeWithText(Taste.NOT_BUILT).assertExists()
    }

    @Test fun anAnswerThatLandsAfterTheTabChangedOrdersNeitherList() {
        val answer = CompletableDeferred<Tasted>()
        screen(TasteScores { answer.await() })
        compose.onNodeWithText("Your taste on Wishlist").performClick()
        compose.onNodeWithText(Taste.ASKING).assertExists()

        tab = "Owned"
        compose.waitForIdle()
        answer.complete(Tasted.Ok(TastePage(1_700_000_000, mapOf("a1" to 500))))
        compose.waitForIdle()
        assertEquals(emptyList<String>(), applied)
        compose.onNodeWithText(Taste.ASKING).assertDoesNotExist()
    }
}
