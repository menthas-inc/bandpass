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

    /** Feature spec item 2: a first open shows Bandcamp's login page itself; a lapse later shows "Log in to Bandcamp again". */
    fun openAtOnce(lapsed: Boolean, everRefreshed: Boolean) = lapsed && !everRefreshed
}
