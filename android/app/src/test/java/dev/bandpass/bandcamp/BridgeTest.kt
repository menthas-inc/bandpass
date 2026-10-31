package dev.bandpass.bandcamp

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The bridge's trust boundary (SEC-1, BP-3): only Bandcamp's own top frame, only replies we wait for. */
class BridgeTest {
    @Test fun acceptsOnlyBandcampsMainFrame() {
        assertTrue(Bridge.trusted("https://bandcamp.com", isMainFrame = true))
        assertFalse(Bridge.trusted("https://bandcamp.com", isMainFrame = false))
        assertFalse(Bridge.trusted("https://someband.bandcamp.com", isMainFrame = true))
        assertFalse(Bridge.trusted("http://bandcamp.com", isMainFrame = true))
        assertFalse(Bridge.trusted("https://bandcamp.com.evil.example", isMainFrame = true))
    }

    @Test fun parsesAReplyAndDropsJunk() {
        val r = Bridge.reply("""{"id":7,"status":200,"type":"application/json","body":"{}"}""")!!
        assertEquals(7L, r.id); assertEquals(200, r.status); assertEquals("{}", r.body)
        assertNull(Bridge.reply("not json"))
        assertNull(Bridge.reply("""{"status":200}"""))
    }

    @Test fun theCallScriptCarriesTheRequestAsOneQuotedString() {
        val hostile = "/x?q=\"); alert(1); (\""
        val js = Bridge.callScript(3, Request(path = hostile))
        // Exactly one string literal after the id: decoding it gives the request back, untouched.
        val arg = js.removePrefix("__bp.call(3,").removeSuffix(")")
        val decoded = Json.decodeFromString<String>(arg)
        assertEquals(hostile, Json.decodeFromString<Request>(decoded).path)
        assertTrue(js.startsWith("__bp.call(3,\"") && js.endsWith("\")"))
    }
}
