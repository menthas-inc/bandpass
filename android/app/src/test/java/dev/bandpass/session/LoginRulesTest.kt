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

    /** Spec 037's table, row by row: the login page is never opened by itself. */
    @Test fun theAppShowsWhatTheSessionAndTheFirstRefreshSay() {
        fun shown(s: dev.bandpass.session.Session.State, refreshed: Boolean, listening: Boolean = false) = LoginRules.shown(s, refreshed, listening)
        val ins = dev.bandpass.session.Session.State.In(7)
        val unknown = dev.bandpass.session.Session.State.Unknown; val lapsed = dev.bandpass.session.Session.State.Lapsed
        assertEquals(LoginRules.Shown.Full, shown(ins, false)); assertEquals(LoginRules.Shown.Full, shown(ins, true))
        assertEquals(LoginRules.Shown.Full, shown(unknown, true)); assertEquals(LoginRules.Shown.Guest, shown(unknown, false))
        assertEquals(LoginRules.Shown.Guest, shown(lapsed, false))
        assertEquals(LoginRules.Shown.LogInAgain, shown(lapsed, true))
        // Listen to radios: the guest app until a login (In is Full whatever was pressed).
        assertEquals(LoginRules.Shown.Guest, shown(lapsed, true, listening = true))
        assertEquals(LoginRules.Shown.Full, shown(ins, true, listening = true)); assertEquals(LoginRules.Shown.Full, shown(unknown, true, listening = true))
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
