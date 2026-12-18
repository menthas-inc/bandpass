package dev.bandpass.ui

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import dev.bandpass.ui.theme.TideTheme
import java.io.File
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** 2026-12-18: Back and the screen's title share one row. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BackTitleTest {
    @get:Rule val compose = createComposeRule()

    @Test fun backAndTitleShareARow() {
        compose.setContent { TideTheme { HistoryScreen(emptyList(), 0L, {}, {}) } }
        val back = compose.onNodeWithContentDescription("Back").getBoundsInRoot()
        val title = compose.onNodeWithText("History").getBoundsInRoot()
        assertTrue("title $title below back $back", title.top < back.bottom && title.bottom > back.top)
        val out = File(System.getProperty("user.dir"), "build/back-title").apply { mkdirs() }
        File(out, "history.png").outputStream().use { compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
