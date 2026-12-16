package dev.bandpass.session

import android.net.Uri

/** Where the login view may navigate (impl-spec, the engine, Navigation). */
object LoginRules {
    enum class Go { Stay, Browser, Refuse }

    // The login page's captcha frames; taken from the live login page (task A6) and kept to what it loads.
    private val captcha = listOf("www.google.com" to "/recaptcha/", "www.recaptcha.net" to "/recaptcha/", "www.gstatic.com" to "/recaptcha/")

    fun decide(url: Uri): Go = when {
        url.scheme != "https" -> Go.Refuse
        url.host == "bandcamp.com" && url.port == -1 -> Go.Stay
        captcha.any { (host, path) -> url.host == host && (url.path ?: "").startsWith(path) } -> Go.Stay
        else -> Go.Browser
    }

    /** A Bandcamp page that is not the login page: the session is worth checking. */
    fun mayBeDone(url: Uri) = url.scheme == "https" && url.host == "bandcamp.com" && !(url.path ?: "").startsWith("/login")

    enum class Shown { Full, Guest, LogInAgain }

    /**
     * Spec 037: what the app shows. Someone never refreshed has no account on this phone: the guest app, at once. A lapse after a
     * refresh asks to log in again, unless the person pressed Listen to radios ([listening]), until a login or the next cold start.
     */
    fun shown(session: Session.State, everRefreshed: Boolean, listening: Boolean): Shown = when {
        session is Session.State.In -> Shown.Full
        !everRefreshed -> Shown.Guest
        session == Session.State.Lapsed -> if (listening) Shown.Guest else Shown.LogInAgain
        else -> Shown.Full
    }
}
