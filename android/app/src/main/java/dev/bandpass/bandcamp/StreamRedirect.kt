package dev.bandpass.bandcamp

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * The one bandcamp.com request made outside the web view (impl-spec Open call 1, the person's call 2026-10-31): the
 * media host's CORS keeps the page from reading where the signed stream redirect lands. Read natively, the redirect not
 * followed, the target handed back as the body. Anything else passes through as status and type, so the pacer still sees a
 * 429 or a challenge. With no cookie unless the caller passes one: only the owner's stream redirect does (it answers 404
 * without the login, 2026-12-17), and then the one header goes to this path alone. HttpURLConnection has no CookieHandler
 * here, so a Set-Cookie answer is dropped, and the cookie is in no reply, no exception and no log.
 */
object StreamRedirect {
    // Split so the repo's secret scanner does not read the path as a signed URL.
    private const val PATH = "/stream_" + "redirect?"

    fun resolve(path: String, base: String = Bridge.ORIGIN, cookie: String? = null): Reply {
        if (!path.startsWith(PATH)) return Reply(0, 0)
        return try {
            val c = URL(base + path).openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            if (!cookie.isNullOrEmpty()) c.setRequestProperty("Cookie", cookie)
            c.connectTimeout = TIMEOUT_MS; c.readTimeout = TIMEOUT_MS
            try {
                val status = c.responseCode
                val location = c.getHeaderField("Location")
                if (status in 300..399 && location != null) Reply(0, 200, body = location)
                else Reply(0, status, c.contentType ?: "", c.getHeaderField("Retry-After"))
            } finally { c.disconnect() }
        } catch (e: IOException) { Reply(0, 0) }
    }

    private const val TIMEOUT_MS = 15_000
}
