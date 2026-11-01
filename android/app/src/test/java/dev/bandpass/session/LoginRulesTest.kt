package dev.bandpass.session

import android.net.Uri
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Where the login view may go (impl-spec, the engine, Navigation): Bandcamp's login stays in, the rest goes out or nowhere. */
@RunWith(RobolectricTestRunner::class)
class LoginRulesTest {
    private fun d(url: String) = LoginRules.decide(Uri.parse(url))

    @Test fun aFirstOpenGoesStraightToTheLoginPage() {
        // Feature spec item 2: the login page itself on first open, "again" only once a session has lapsed (live pass, 2026-10-31).
        assertEquals(true, LoginRules.openAtOnce(lapsed = true, everRefreshed = false))
        assertEquals(false, LoginRules.openAtOnce(lapsed = true, everRefreshed = true))
        assertEquals(false, LoginRules.openAtOnce(lapsed = false, everRefreshed = false))
    }

    @Test fun bandcampStaysIn() {
        assertEquals(LoginRules.Go.Stay, d("https://bandcamp.com/login"))
        assertEquals(LoginRules.Go.Stay, d("https://bandcamp.com/someone/feed"))
    }

    @Test fun captchaStaysIn() {
        assertEquals(LoginRules.Go.Stay, d("https://www.google.com/recaptcha/api2/anchor?k=x"))
    }

    @Test fun otherSitesOpenInTheBrowser() {
        assertEquals(LoginRules.Go.Browser, d("https://www.google.com/search?q=x"))
        assertEquals(LoginRules.Go.Browser, d("https://someband.bandcamp.com/album/x"))
        assertEquals(LoginRules.Go.Browser, d("https://help.bandcamp.com/"))
    }

    @Test fun intentsAndPlainHttpGoNowhere() {
        assertEquals(LoginRules.Go.Refuse, d("intent://scan/#Intent;scheme=zxing;end"))
        assertEquals(LoginRules.Go.Refuse, d("http://bandcamp.com/login"))
        assertEquals(LoginRules.Go.Refuse, d("javascript:alert(1)"))
    }

    @Test fun doneIsAnyBandcampPageThatIsNotLogin() {
        assertEquals(false, LoginRules.mayBeDone(Uri.parse("https://bandcamp.com/login")))
        assertEquals(false, LoginRules.mayBeDone(Uri.parse("https://bandcamp.com/login?from=menubar")))
        assertEquals(true, LoginRules.mayBeDone(Uri.parse("https://bandcamp.com/someone/feed")))
    }
}
