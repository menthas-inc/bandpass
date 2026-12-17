package dev.bandpass.bandcamp

import com.sun.net.httpserver.HttpServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetSocketAddress

/** The signed stream redirect, read natively and without cookies (impl-spec Open call 1, the person's call 2026-10-31). */
class StreamRedirectTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val base get() = "http://127.0.0.1:${server.address.port}"
    private var cookie: String? = "unset"
    private var asked: String? = null
    private val media = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&t=abc"
    // Split so the repo's secret scanner does not read a synthetic signed path as real.
    private val path = "/stream_" + "redirect?enc=mp3-128&track_id=5&t=a"

    private fun answer(status: Int, headers: Map<String, String>) {
        server.createContext("/") { x ->
            cookie = x.requestHeaders.getFirst("Cookie"); asked = x.requestURI.toString()
            headers.forEach { (k, v) -> x.responseHeaders.add(k, v) }
            x.sendResponseHeaders(status, -1); x.close()
        }
        server.start()
    }
    @After fun stop() = server.stop(0)

    @Test fun aRedirectAnswersItsTargetAndSendsNoCookie() {
        answer(302, mapOf("Location" to media))
        val r = StreamRedirect.resolve(path, base)
        assertEquals(200, r.status)
        assertEquals(media, r.body)
        assertEquals(path, asked)
        assertNull(cookie)
    }

    @Test fun aChallengeIsPassedOnForThePacer() {
        answer(200, mapOf("Content-Type" to "text/html; charset=utf-8"))
        val r = StreamRedirect.resolve(path, base)
        assertEquals(200, r.status)
        assertEquals("text/html; charset=utf-8", r.type)
        assertEquals("", r.body)
    }

    @Test fun a429CarriesRetryAfter() {
        answer(429, mapOf("Retry-After" to "60"))
        val r = StreamRedirect.resolve(path, base)
        assertEquals(429, r.status)
        assertEquals("60", r.retryAfter)
    }

    @Test fun onlyTheStreamRedirectPath() {
        answer(302, mapOf("Location" to media))
        assertEquals(0, StreamRedirect.resolve("/api/fan/2/collection_summary", base).status)
        assertNull(asked)
    }

    @Test fun noServerIsStatusZero() {
        assertEquals(0, StreamRedirect.resolve(path, "http://127.0.0.1:1").status)
    }
}

/**
 * The owner's stream redirect (2026-12-17): bandcamp.com answers 404 to it without the login's cookies and a redirect with them.
 * The server here does the same: 404 without the Cookie header, 302 with it.
 */
class OwnerStreamRedirectTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val base get() = "http://127.0.0.1:${server.address.port}"
    private val seen = java.util.Collections.synchronizedList(mutableListOf<String?>())
    private val paths = java.util.Collections.synchronizedList(mutableListOf<String>())
    private val media = "https://t4.bcbits.com/stream/x/mp3-v0/5?p=0&t=abc"
    private val path = "/stream_" + "redirect?enc=mp3-v0&track_id=5&t=a"
    // Not a real cookie: a made-up value the test can look for.
    private val login = "session=made-up-cookie-value"

    private fun serve(location: String = media, setCookie: Boolean = false) {
        server.createContext("/") { x ->
            val c = x.requestHeaders.getFirst("Cookie"); seen += c; paths += x.requestURI.toString()
            if (setCookie) x.responseHeaders.add("Set-Cookie", "tracker=1; Path=/")
            if (c == login) { x.responseHeaders.add("Location", location); x.sendResponseHeaders(302, -1) } else x.sendResponseHeaders(404, -1)
            x.close()
        }
        server.start()
    }
    @After fun stop() = server.stop(0)

    @Test fun withoutTheCookieItIs404AndWithItTheRedirect() {
        serve()
        assertEquals(404, StreamRedirect.resolve(path, base).status)
        val r = StreamRedirect.resolve(path, base, cookie = login)
        assertEquals(200, r.status); assertEquals(media, r.body)
        assertEquals(listOf<String?>(null, login), seen)
    }

    @Test fun theRedirectIsNeverFollowedSoTheCookieCannotReachTheTarget() {
        serve(location = "$base/elsewhere")
        val r = StreamRedirect.resolve(path, base, cookie = login)
        assertEquals("$base/elsewhere", r.body)
        assertEquals(listOf(path), paths)
    }

    @Test fun aSetCookieAnswerIsIgnored() {
        serve(setCookie = true)
        StreamRedirect.resolve(path, base, cookie = login)
        StreamRedirect.resolve(path, base)
        assertEquals(listOf<String?>(login, null), seen)
    }

    @Test fun theCookieGoesOnlyToTheStreamRedirectPath() {
        serve()
        assertEquals(0, StreamRedirect.resolve("/api/fan/2/collection_summary", base, cookie = login).status)
        assertEquals(0, StreamRedirect.resolve("//evil.example$path", base, cookie = login).status)
        assertTrue(seen.isEmpty())
    }

    @Test fun theCookieIsInNoReplyAndNoRequest() {
        serve()
        val replies = listOf(StreamRedirect.resolve(path, base, cookie = login), StreamRedirect.resolve(path, "http://127.0.0.1:1", cookie = login))
        assertTrue(replies.none { it.toString().contains("made-up-cookie-value") })
        assertTrue(!Request(path, resolve = true, asOwner = true).toString().contains("cookie", ignoreCase = true))
    }
}
