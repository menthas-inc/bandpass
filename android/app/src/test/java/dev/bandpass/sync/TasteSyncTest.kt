package dev.bandpass.sync

import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.feed.RecOrder
import dev.bandpass.play.Origins
import java.net.InetSocketAddress
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 026 slice D (AC-10, AC-11): the taste scores on the wire. The shapes are the impl-spec's; the route was not deployed when this was written. */
class TasteSyncTest {
    private val token = "bp_" + "a".repeat(43)

    // ---- the body ----
    @Test fun theBodyIsKeysAndNothingElse() {
        assertEquals("""{"keys":["a123","t456"]}""", Wire.tasteBody(listOf("a123", "t456", "a123")))               // a repeat is dropped
        assertEquals(2_000, (Json.parseToJsonElement(Wire.tasteBody(List(2_000) { "a${it + 1}" })!!).jsonObject["keys"] as JsonArray).size)
        for (bad in listOf(emptyList(), List(2_001) { "a${it + 1}" }, listOf("a1", "x2"), listOf("a"), listOf("a12345678901234567"), listOf("A1"), listOf("a1 ")))
            assertNull("${bad.take(2)}", Wire.tasteBody(bad))
    }

    // ---- the answer at the boundary ----
    private val asked = setOf("a123", "t456", "a9")
    private fun answer(scores: String, builtAt: String = "1796202000") = """{"built_at":$builtAt,"scores":[$scores]}"""

    @Test fun theAnswerIsWholeNumbersForKeysThatWereAsked() {
        assertEquals(TastePage(1_796_202_000, mapOf("a123" to 713, "t456" to 0, "a9" to 1000)), Wire.tastePage("""{"built_at":1796202000,"scores":[["a123",713],["t456",0],["a9",1000]],"later":1}""", asked))
        assertEquals(TastePage(1_796_202_000, emptyMap()), Wire.tastePage(answer(""), asked))                         // nothing scored is an answer
        val many = { n: Int -> List(n) { """["a${it + 1}",5]""" }.joinToString(",") }
        val all = List(2_001) { "a${it + 1}" }.toSet()
        assertEquals(2_000, Wire.tastePage(answer(many(2_000)), all)?.scores?.size)
        assertNull(Wire.tastePage(answer(many(2_001)), all))
    }

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        assertEquals(1, Wire.tastePage(answer("""["a123",713]"""), asked)?.scores?.size)
        for (bad in listOf(
            answer("""["a7",5]"""),                                            // a key that was not asked
            answer("""["a123",1001]"""), answer("""["a123",-1]"""), answer("""["a123",7.5]"""), answer("""["a123","7"]"""),
            answer("""["a123"]"""), answer("""["a123",7,1]"""), answer("""[123,7]"""), answer(""""a123""""),
            answer("""["a123",713]""", "\"soon\""), answer("""["a123",713]""", "4102444801"), answer("""["a123",713]""", "0"), answer("""["a123",713]""", "1.5"),
            """{"scores":[["a123",713]]}""", """{"built_at":1796202000}""", """{"built_at":1796202000,"scores":{}}""", "[]", "nonsense",
        )) assertNull(bad, Wire.tastePage(bad, asked))
    }

    /** AC-15: a play from a list in taste order carries the list's code with this spec's number, which the plays' own pattern takes. */
    @Test fun aListInTasteOrderHasItsOwnCodeForItsPlays() {
        assertEquals(listOf("feed@026", "band@026", "collection@026", "wishlist@026"), listOf(Origins.FEED, Origins.BAND, Origins.COLLECTION, Origins.WISHLIST).map(Origins::taste))
        assertTrue(Wire.sendable(Listen("t5", 5, 30, "ended", Origins.taste(Origins.COLLECTION)), now = 10))
    }

    /**
     * 027 AC-21: a play from a Like this list says the engine and the order it was listed in, as the web composes it
     * (src/recommend/metrics.ts likeOrigin): the walk in List order `.1`, in Your taste `.3`, reversed or not. The phone has
     * no Blended and no second engine, so `.2` and `.4` to `.6` never come from it. The code is fixed words: no seed, no title,
     * no id, and not the server's own ranking version.
     */
    @Test fun aLikeThisPlaySaysItsEngineAndOrderAndNothingOfTheSeed() {
        assertEquals(listOf("like@027.1", "like@027.3", "like@027.3"), listOf(RecOrder(), RecOrder(taste = true), RecOrder(taste = true, reversed = true)).map { it.origin })
        for (o in listOf(RecOrder(), RecOrder(taste = true), RecOrder(taste = true, reversed = true))) {
            assertTrue(o.origin, Regex("like@027\\.[13]").matches(o.origin))
            assertTrue(Wire.sendable(Listen("a5", 5, 30, "ended", o.origin), now = 10))                  // the plays' own pattern takes it, as server/state.mjs's does
        }
        val rows = listOf(dev.bandpass.data.RecRow(1, 100, 7, "Colourgrade", "Tirzah", 55, 5, "why", false))
        assertEquals(listOf("like@027.3"), dev.bandpass.feed.Recs.refs(rows, RecOrder(taste = true).origin).map { it.origin })
    }

    // ---- the ask, against a real local server ----
    private var web: com.sun.net.httpserver.HttpServer? = null
    @After fun stop() { web?.stop(0) }
    private class Seen(val method: String, val path: String, val auth: String?, val cookie: String?, val type: String?, val body: String)
    private fun serve(answer: () -> Pair<Int, String>): Pair<HttpServer, ArrayList<Seen>> {
        val seen = ArrayList<Seen>()
        val w = com.sun.net.httpserver.HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { web = it }
        w.createContext("/") { x ->
            seen += Seen(x.requestMethod, x.requestURI.toString(), x.requestHeaders.getFirst("Authorization"), x.requestHeaders.getFirst("Cookie"), x.requestHeaders.getFirst("Content-Type"), String(x.requestBody.readBytes()))
            val (status, body) = answer()
            if (status == 302) x.responseHeaders.add("Location", "/elsewhere")
            x.sendResponseHeaders(status, body.toByteArray().size.toLong()); x.responseBody.use { it.write(body.toByteArray()) }
            x.close()
        }
        w.start()
        return HttpServer("http://127.0.0.1:${w.address.port}") to seen
    }

    @Test fun theAskIsAPostOfKeysAndEachStatusIsItsOwnAnswer() = runTest {
        var mode = 200 to answer("""["a123",713]""")
        val (server, seen) = serve { mode }
        assertEquals(Tasted.Ok(TastePage(1_796_202_000, mapOf("a123" to 713))), server.taste(token, listOf("a123", "t456")))
        val s = seen.single()
        assertEquals("POST", s.method); assertEquals("/taste", s.path)
        assertEquals("Bearer $token", s.auth); assertNull(s.cookie); assertEquals("application/json", s.type)
        assertEquals("""{"keys":["a123","t456"]}""", s.body)                                            // no fan, no title, no page: keys alone (BP-3, BP-6)
        for ((status, want) in listOf(401 to Tasted.Refused, 404 to Tasted.None, 409 to Tasted.Away, 429 to Tasted.TooMany, 503 to Tasted.Away, 500 to Tasted.Away, 400 to Tasted.Away, 413 to Tasted.Away, 302 to Tasted.Away)) {
            mode = status to """{"error":"x"}"""
            assertEquals("$status", want, server.taste(token, listOf("a123")))
        }
        mode = 200 to answer("""["a7",5]"""); assertEquals(Tasted.Away, server.taste(token, listOf("a123")))            // a key not asked: no answer
        val before = seen.size
        assertEquals(Tasted.Away, server.taste(token, listOf("nonsense"))); assertEquals(before, seen.size)           // what the server would refuse is not sent
        web!!.stop(0); assertEquals(Tasted.Away, server.taste(token, listOf("a123")))
    }

    /**
     * The server lets two asks of a fan's run at once and answers a third 409 (the web asking at the same moment as the phone).
     * End to end, from the wire to the line: it is the try-again line, what landed before it is kept, and the token's
     * standing is untouched: only a 401 is a refusal.
     */
    @Test fun aThirdAskAtOnceIsTheTryAgainLineKeepsWhatLandedAndIsNotARefusal() = runTest {
        val keys = List(3_000) { "a${it + 1}" }
        var asks = 0
        val (server, seen) = serve { if (++asks == 1) 200 to answer(keys.take(2_000).joinToString(",") { """["$it",5]""" }) else 409 to """{"error":"two requests are already running"}""" }
        val m = Memory().apply { this.token = this@TasteSyncTest.token; state = SyncState(1) }
        val sync = HeardSync(server, m, m)
        val scores = dev.bandpass.feed.TasteScores { sync.taste(it) }
        assertEquals(dev.bandpass.feed.TasteNote("Your taste: the server did not answer", retry = true, scored = 2_000), scores.load(1, keys))
        assertEquals(2_000, scores.scores.value.size)
        assertNull(m.state!!.error)                                                                     // not the sync's refusal
        assertEquals(Tasted.Away, sync.taste(listOf("a1"))); assertEquals(3, seen.size)                 // and the next ask is still sent
    }

    // ---- the sync's standing ----
    private class FakeServer : Server {
        var answer: Tasted = Tasted.Away; val asked = ArrayList<List<String>>()
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(1L)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> = error("no playlists here")
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> = error("no plays here")
        override suspend fun taste(token: String, keys: List<String>): Tasted { asked += keys; return answer }
    }
    private class Memory : SyncStore, HeardPort {
        var token: String? = null; var state: SyncState? = null
        override suspend fun token() = token
        override suspend fun state() = state
        override suspend fun connect(token: String, state: SyncState): Boolean { this.token = token; this.state = state; return true }
        override suspend fun save(state: SyncState) { if (token != null) this.state = state }
        override suspend fun clear() { token = null; state = null }
        override suspend fun since(afterMs: Long) = emptyList<Heard>()
        override suspend fun add(rows: List<Heard>) = Unit
    }
    private val page = TastePage(100, mapOf("a1" to 500))

    @Test fun nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        assertEquals(Tasted.Refused, a.taste(listOf("a1"))); assertEquals(0, s.asked.size)             // not connected: nothing is sent
        a.connect(token)
        s.answer = Tasted.Ok(page)
        assertEquals(Tasted.Ok(page), a.taste(listOf("a1"))); assertEquals(listOf(listOf("a1")), s.asked)
        for (why in listOf(Tasted.Away, Tasted.TooMany, Tasted.None)) { s.answer = why; assertEquals(why, a.taste(listOf("a1"))); assertNull(m.state!!.error) }
        s.answer = Tasted.Refused
        assertEquals(Tasted.Refused, a.taste(listOf("a1"))); assertEquals(SyncState.REFUSED, m.state!!.error)   // the sync's own refusal (006 AC-10)
        val before = s.asked.size
        s.answer = Tasted.Ok(page); assertEquals(Tasted.Refused, a.taste(listOf("a1"))); assertEquals(before, s.asked.size)
        assertEquals(Tasted.Refused, HeardSync(s, m, m).taste(listOf("a1"))); assertEquals(before, s.asked.size)   // a new process reads the standing
    }

    @Test fun anotherAccountsTokenAndABuildWithNoServerAskNothing() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        a.connect(token); m.state = m.state!!.copy(error = SyncState.OTHER)
        assertEquals(Tasted.Refused, a.taste(listOf("a1"))); assertEquals(0, s.asked.size)
        m.state = m.state!!.copy(error = null)
        assertEquals(Tasted.Refused, HeardSync(null, m, m).taste(listOf("a1")))
        val gone = object : Server by s { override suspend fun taste(token: String, keys: List<String>): Tasted { m.clear(); return Tasted.Ok(page) } }
        assertEquals(Tasted.Refused, HeardSync(gone, m, m).taste(listOf("a1")))                         // an answer after a disconnect is dropped
    }
}
