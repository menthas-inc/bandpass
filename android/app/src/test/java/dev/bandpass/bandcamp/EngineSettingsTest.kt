package dev.bandpass.bandcamp

import android.webkit.WebView
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** A2: the parked page only makes JSON calls, so it loads no images (measured 2026-11-02: 2.3 MB of 4.1 MB a cold load). */
@RunWith(RobolectricTestRunner::class)
class EngineSettingsTest {
    private fun settings() = WebView(ApplicationProvider.getApplicationContext()).settings

    @Test fun theParkedPageLoadsNoImagesButTheLoginPageDoes() {
        val parked = settings().also(Engine::park)
        assertTrue(parked.blockNetworkImage)
        assertTrue(parked.javaScriptEnabled)
        // The login page shows Bandcamp's captcha: it keeps its images.
        val login = settings().also(Engine::harden)
        assertFalse(login.blockNetworkImage)
    }
}
