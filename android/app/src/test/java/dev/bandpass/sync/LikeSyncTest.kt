package dev.bandpass.sync

import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import java.io.File
import java.net.InetSocketAddress
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 020 slice B (AC-13, AC-22, AC-26): Like this on the wire. The body and the answer are the shared fixture's, which holds the server's own answer. */
class LikeSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private val fx = Json.parseToJsonElement(File("../../tests/fixtures/phone-wire.json").readText()).jsonObject["like"]!!.jsonObject
    private val answer = fx["answer"].toString()

    // ---- the body ----
    @Test fun theBodyIsTheFixturesSeedsAndBuyersAndNothingElse() {
        assertEquals(fx["body"], Json.parseToJsonElement(Wire.likeBody(listOf("a" to 100L), listOf(11, 22))))
        // No buyers, no key: the server refuses an empty list.
        assertEquals("""{"seeds":[["t",6]]}""", Wire.likeBody(listOf("t" to 6L)))
        val big = Json.parseToJsonElement(Wire.likeBody(List(25) { "a" to it + 1L }, List(300) { it + 1L })).jsonObject
        assertEquals(setOf("seeds", "buyers"), big.keys)
        assertEquals(20, (big["seeds"] as kotlinx.serialization.json.JsonArray).size); assertEquals(200, (big["buyers"] as kotlinx.serialization.json.JsonArray).size)
    }

    // ---- the answer at the boundary ----
    @Test fun theServersAnswerIsReadWithEveryFieldAndWithOnlyTheOnesAlwaysThere() {
        val page = Wire.likePage(answer)!!
        assertEquals(LikePage(1_728_000_000_000L, "like@020.1", known = 6, looked = 6, thin = true, items = listOf(
            LikeItem("a", 9, "Album", "Artist", band = 7, label = 3, art = 55, track = 5, fans = 6, k = 6),
            LikeItem("a", 10, "Bare", "", band = 0, label = 0, art = 0, track = 0, fans = 5, k = 5),
            LikeItem("t", 6, "Single", "Artist", band = 7, label = 0, art = 56, track = 6, fans = 5, k = 5),
        )), page)
        assertEquals(listOf("a9", "a10", "t6"), page.items.map { it.key })
    }

    private fun with(items: String, head: String = """"built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false""") = """{$head,"items":[$items]}"""
    private val good = """{"type":"a","id":9,"title":"Album","fans":6}"""

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        assertEquals(1, Wire.likePage(with(good))!!.items.size)
        assertEquals(0, Wire.likePage(with(""))!!.items.size)                     // a thin answer has no list, and is an answer
        val many = { n: Int -> List(n) { """{"type":"a","id":${it + 1},"title":"T","fans":1}""" }.joinToString(",") }
        assertEquals(500, Wire.likePage(with(many(500)))!!.items.size)
        for (bad in listOf(
            with(many(501)),
            with(good, """"built_at":1728000000,"version":"recs@1","known":6,"looked":6,"thin":false"""),          // a version of another shape
            with(good, """"built_at":1728000000,"version":"like@<b>","known":6,"looked":6,"thin":false"""),
            with(good, """"built_at":"soon","version":"like@020.1","known":6,"looked":6,"thin":false"""),
            with(good, """"built_at":9999999999999,"version":"like@020.1","known":6,"looked":6,"thin":false"""),
            with(good, """"built_at":1728000000,"version":"like@020.1","known":-1,"looked":6,"thin":false"""),
            with(good, """"built_at":1728000000,"version":"like@020.1","known":6,"looked":1000000000000000000,"thin":false"""),   // the security review: no count past what an archive holds
            with(good, """"built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":"no""""),
            """{"built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false,"items":{}}""", "[]", "nonsense",
        )) assertNull(bad, Wire.likePage(bad))
    }

    /** The person, 2026-11-19: one bad row must not cost the list; a list with no sound row is no answer. */
    @Test fun oneItemOfAnotherShapeIsLeftOutAndAListWithNoSoundItemIsNoAnswer() {
        val bads = listOf(
            """{"type":"a","id":"9","title":"Album","fans":6}""", """{"type":"x","id":9,"title":"Album","fans":6}""", """{"type":"a","id":0,"title":"Album","fans":6}""",
            """{"type":"a","id":9,"title":"","fans":6}""", """{"type":"a","id":9,"title":"${"x".repeat(301)}","fans":6}""", """{"type":"a","id":9,"title":"Album"}""",
            """{"type":"a","id":9,"title":"Album","fans":6,"band":-7}""", """{"type":"a","id":9,"title":"Album","fans":6,"k":1000000000000}""", """{"type":"a","id":9,"title":"Album","fans":6,"track":1.5}""", """{"type":"a","id":9,"title":"Album","fans":6,"artist":7}""", "7",
        )
        val page = Wire.likePage(with((bads + good).joinToString(",")))!!
        assertEquals(listOf(LikeItem("a", 9, "Album", "", 0, 0, 0, 0, 6, 0)), page.items)
        assertNull(Wire.likePage(with(bads.joinToString(","))))
    }

    @Test fun wordsAreCleanedAndCutAndAReleaseNamedTwiceIsKeptOnce() {
        val page = Wire.likePage(with("""{"type":"a","id":9,"title":"Evil‮title​\nnext  line","artist":"${"y".repeat(300)}","fans":6,"k":3,"surprise":[1]},{"type":"a","id":9,"title":"Again","fans":1}"""))!!
        assertEquals(1, page.items.size)
        assertEquals("Eviltitle next line", page.items[0].title); assertEquals(200, page.items[0].artist.length); assertEquals(3L, page.items[0].k)
    }

    /** 027 AC-10, AC-12: the answer names what it answered, in the server's own words; an artist's or a label's answer names nothing. */
    @Test fun theAnswersWordsForTheSeedAreReadCleanedAndCutAndAnotherShapeIsNoAnswer() {
        val head = """"built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false"""
        val named = Wire.likePage(with(good, """$head,"seed":{"title":"Colour\ngrade","artist":"Tirzah","later":1}"""))!!
        assertEquals("Colour grade" to "Tirzah", named.seedTitle to named.seedArtist)
        val long = Wire.likePage(with(good, """$head,"seed":{"title":"${"x".repeat(300)}"}"""))!!
        assertEquals(200 to "", long.seedTitle.length to long.seedArtist)                    // drawn as every word of the server's is; no artist is no artist
        assertEquals("" to "", Wire.likePage(with(good))!!.let { it.seedTitle to it.seedArtist })
        // What it answered for: an album or a track, or not said (a server from before the field).
        val typed = { type: String -> Wire.likePage(with(good, """$head,"seed":{$type"title":"T"}"""))?.seedType }
        assertEquals(listOf("a", "t", ""), listOf(typed(""""type":"a","""), typed(""""type":"t","""), typed("")))
        assertNull(typed(""""type":"b",""")); assertNull(typed(""""type":7,"""))
        for (bad in listOf(""""seed":"Colourgrade"""", """"seed":{}""", """"seed":{"title":7}""", """"seed":{"title":""}""", """"seed":{"title":"${"x".repeat(301)}"}""",
            """"seed":{"title":"T","artist":["Tirzah"]}""", """"seed":{"title":"T","artist":"${"y".repeat(301)}"}""", """"seed":null"""))
            assertNull(bad, Wire.likePage(with(good, "$head,$bad")))
    }

    /** A play from the list is logged with the server's ranking version, when the plays' own pattern takes it (AC-20). */
    @Test fun theListsCodeIsTheVersionOnlyWhenThePlayLogTakesIt() {
        assertEquals("like@020.1", Wire.listCode("like@020.1"))
        assertEquals("", Wire.listCode("like@1.2.3")); assertEquals("", Wire.listCode("like@12345"))
        assertTrue(Wire.sendable(Listen("t5", 5, 30, "ended", Wire.listCode("like@020.1")), now = 10))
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

    @Test fun theAskIsAPostWithEveryIdInTheBodyAndEachStatusIsItsOwnAnswer() = runTest {
        var mode = 200 to answer
        val (server, seen) = serve { mode }
        val ok = server.like(token, listOf("a" to 100L), listOf(11, 22)) as Liked.Ok
        assertEquals(3, ok.page.items.size)
        val s = seen.single()
        assertEquals("POST", s.method); assertEquals("/like", s.path)                                  // no id in the path or a query string (AC-7)
        assertEquals("Bearer $token", s.auth); assertNull(s.cookie); assertEquals("application/json", s.type)
        assertEquals(fx["body"], Json.parseToJsonElement(s.body))
        for ((status, want) in listOf(401 to Liked.Refused, 404 to Liked.NoData, 409 to Liked.Busy, 429 to Liked.TooMany, 503 to Liked.Away, 500 to Liked.Away, 400 to Liked.Away, 302 to Liked.Away)) {
            mode = status to """{"error":"x"}"""
            assertEquals("$status", want, server.like(token, listOf("a" to 100L), emptyList()))
        }
        mode = 200 to """{"built_at":"soon"}"""; assertEquals(Liked.Away, server.like(token, listOf("a" to 100L), emptyList()))      // another shape is no answer
        val before = seen.size
        mode = 302 to ""; server.like(token, listOf("a" to 100L), emptyList()); assertEquals(before + 1, seen.size)             // a redirect is not followed
        web!!.stop(0); assertEquals(Liked.Away, server.like(token, listOf("a" to 100L), emptyList()))
    }

    // ---- the sync's standing ----
    private class FakeServer : Server {
        var answer: Liked = Liked.Away; val asked = ArrayList<Pair<List<Pair<String, Long>>, List<Long>>>()
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(1L)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> = error("no playlists here")
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> = error("no plays here")
        override suspend fun like(token: String, seeds: List<Pair<String, Long>>, buyers: List<Long>): Liked { asked += seeds to buyers; return answer }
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
    private val page = LikePage(1, "like@020.1", 30, 30, false, listOf(LikeItem("a", 9, "Album", "Artist", 7, 0, 55, 5, 6, 6)))

    @Test fun nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        assertEquals(Liked.Refused, a.like(listOf("a" to 100L))); assertEquals(0, s.asked.size)          // not connected: nothing is sent
        a.connect(token)
        s.answer = Liked.Ok(page)
        assertEquals(Liked.Ok(page), a.like(listOf("a" to 100L), listOf(11, 22)))
        assertEquals(listOf(listOf("a" to 100L) to listOf(11L, 22L)), s.asked)
        for (why in listOf(Liked.Away, Liked.TooMany, Liked.NoData, Liked.Busy)) { s.answer = why; assertEquals(why, a.like(listOf("a" to 100L))); assertNull(m.state!!.error) }
        s.answer = Liked.Refused
        assertEquals(Liked.Refused, a.like(listOf("a" to 100L))); assertEquals(SyncState.REFUSED, m.state!!.error)   // the sync's own refusal (006 AC-10)
        val before = s.asked.size
        s.answer = Liked.Ok(page); assertEquals(Liked.Refused, a.like(listOf("a" to 100L))); assertEquals(before, s.asked.size)
        // A new process on the same store reads the standing and asks nothing either.
        assertEquals(Liked.Refused, HeardSync(s, m, m).like(listOf("a" to 100L))); assertEquals(before, s.asked.size)
    }

    @Test fun anotherAccountsTokenAsksNothingAndAnAnswerAfterADisconnectIsDropped() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        a.connect(token); m.state = m.state!!.copy(error = SyncState.OTHER)
        assertEquals(Liked.Refused, a.like(listOf("a" to 100L))); assertEquals(0, s.asked.size)
        m.state = m.state!!.copy(error = null)
        val gone = object : Server by s { override suspend fun like(token: String, seeds: List<Pair<String, Long>>, buyers: List<Long>): Liked { m.clear(); return Liked.Ok(page) } }
        assertEquals(Liked.Refused, HeardSync(gone, m, m).like(listOf("a" to 100L)))
        assertEquals(Liked.Away, HeardSync(null, m, m).like(listOf("a" to 100L)))                      // a build with no server
    }
}
