package dev.bandpass.sync

import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.RecRow
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.SceneEntry
import dev.bandpass.feed.SceneIndex
import dev.bandpass.feed.SceneRadio
import dev.bandpass.play.Origins
import java.net.InetSocketAddress
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 032: the scenes on the wire (SEC-1, AC-10), the asks' standing, and a scene play's origin (AC-8). */
class SceneSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private val names = """{"built_at":1796000000,"scenes":[{"id":10,"name":"Ambient Dreams","sentence":"Slow and wide","aliases":["dreamy textures"],"tier":0,"size":100},{"id":11,"name":"One Label","sentence":"","aliases":[],"tier":1,"size":5,"later":1}],"more":1}"""
    private val index = SceneIndex(1_796_000_000, listOf(SceneEntry(10, "Ambient Dreams", "Slow and wide", listOf("dreamy textures"), 0, 100), SceneEntry(11, "One Label", "", emptyList(), 1, 5)))

    @Test fun theIndexIsCheckedBeforeUseAndAnEntryOfAnotherShapeIsLeftOut() {
        assertEquals(index, Wire.sceneNames(names))
        val e = """{"id":10,"name":"Ambient Dreams","sentence":"Slow and wide","aliases":["dreamy textures"],"tier":0,"size":100}"""
        for (bad in listOf("""{"id":"12","name":"X","sentence":"","aliases":[],"tier":0,"size":1}""", """{"id":0,"name":"X","sentence":"","aliases":[],"tier":0,"size":1}""",
            """{"id":13,"name":"","sentence":"","aliases":[],"tier":0,"size":1}""", """{"id":14,"name":"X","sentence":"","aliases":"x","tier":0,"size":1}""",
            """{"id":15,"name":"X","sentence":"","aliases":[],"tier":2,"size":1}""", """{"id":16,"name":"X","sentence":7,"aliases":[],"tier":0,"size":1}""", "7"))
            assertEquals(bad, 1, Wire.sceneNames("""{"built_at":1,"scenes":[$e,$bad]}""")?.scenes?.size)
        val many = { n: Int -> List(n) { e.replace("\"id\":10", "\"id\":${it + 1}") }.joinToString(",") }
        assertEquals(5_000, Wire.sceneNames("""{"built_at":1,"scenes":[${many(5_000)}]}""")?.scenes?.size)
        for (bad in listOf("""{"built_at":1,"scenes":[${many(5_001)}]}""", """{"scenes":[$e]}""", """{"built_at":1,"scenes":{}}""", """{"built_at":"1","scenes":[]}""", "[]", "nonsense"))
            assertNull(bad.take(40), Wire.sceneNames(bad))
    }

    /** Spec 034: where the server's sort puts a radio; a server before the sort, or a kind this app does not know, is Experimental. */
    @Test fun aRadioKeepsItsPlaceInTheTree() {
        fun one(more: String) = Wire.sceneNames("""{"built_at":1,"scenes":[{"id":10,"name":"N","sentence":"","aliases":[],"tier":0,"size":1$more}]}""")!!.scenes.single()
        val e = one(""","kind":"House","sub":"Deep house","mixed":true""")
        assertEquals(listOf("House", "Deep house", true), listOf(e.place.kind.name, e.place.sub, e.mixed))
        for (other in listOf("", ""","kind":"Polka","sub":"X"""", ""","kind":7,"sub":[],"mixed":"true"""")) one(other).let { assertEquals(other, listOf("Experimental", "Leftfield", false), listOf(it.place.kind.name, it.place.sub, it.mixed)) }
    }

    @Test fun theFansOwnScenesAreTheNightsVersionTwoFile() {
        assertEquals(listOf(MyScene(3, "Detroit techno", 40), MyScene(0, "Everything", 2)),
            Wire.sceneMine("""{"v":2,"built_at":1,"nodes":[{"id":3,"name":"Detroit techno","sentence":"","level":2,"count":40},{"id":0,"name":"Everything","sentence":"","level":0,"count":2},{"id":-1,"name":"x","count":1},{"id":5,"name":"","count":1}]}"""))
        for (bad in listOf("""{"v":1,"built_at":1,"nodes":[]}""", """{"built_at":1,"nodes":[]}""", """{"v":2,"built_at":1}""", """{"v":2,"nodes":{}}""", "nonsense"))
            assertNull(bad, Wire.sceneMine(bad))
    }

    /** 2026-12-06: the phone sorts a scene's 200 by release date, so a row keeps its date; one of another shape is no date, not a dropped row. */
    @Test fun aRadioRowKeepsItsReleaseDate() {
        val text = """{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"One","band":7,"released":1700000000},{"key":"t44","title":"Two","band":7,"track":44},{"key":"a2","title":"Three","band":7,"released":"soon"}]}"""
        val r = Wire.sceneRadio(text)!!
        assertEquals(listOf("a1", "t44", "a2"), r.rows.map { it.key })
        assertEquals(mapOf("a1" to 1_700_000_000L), r.released)
    }

    @Test fun aRadioIsRowsInTheServersOrderAnAlbumOrATrackSoldOnItsOwn() {
        val text = """{"built_at":1796000000,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"First","artist":"A","band":77,"art":5,"track":9},{"key":"t44","title":"Single","band":78,"track":44},{"key":"a2","title":"No band"},{"key":"x1","title":"bad"},{"key":"a3","title":""},{"key":"a4","title":"T","band":-1}]}"""
        assertEquals(SceneRadio(2, "Leaf", listOf(RecRow(1, 1, 77, "First", "A", 5, 9, "", false), RecRow(2, 0, 78, "Single", "", 0, 44, "", false), RecRow(3, 2, 0, "No band", "", 0, 0, "", false))),
            Wire.sceneRadio(text))
        assertEquals(SceneRadio(9, "", emptyList()), Wire.sceneRadio("""{"built_at":1,"id":9,"name":null,"dropped":0,"albums":[]}"""))
        val a = """{"key":"a1","title":"T"}"""
        for (bad in listOf("""{"built_at":1,"id":2,"albums":[${List(201) { a }.joinToString(",")}]}""", """{"built_at":1,"albums":[]}""", """{"built_at":1,"id":2,"albums":{}}""", "nonsense"))
            assertNull(bad.take(40), Wire.sceneRadio(bad))
    }

    // ---- against a real local server ----
    private var web: com.sun.net.httpserver.HttpServer? = null
    @After fun stop() { web?.stop(0) }
    private class Seen(val method: String, val path: String, val auth: String?, val tag: String?, val body: String)
    private fun serve(answer: () -> Triple<Int, String, String?>): Pair<HttpServer, ArrayList<Seen>> {
        val seen = ArrayList<Seen>()
        val w = com.sun.net.httpserver.HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { web = it }
        w.createContext("/") { x ->
            seen += Seen(x.requestMethod, x.requestURI.toString(), x.requestHeaders.getFirst("Authorization"), x.requestHeaders.getFirst("If-None-Match"), String(x.requestBody.readBytes()))
            val (status, body, etag) = answer()
            etag?.let { x.responseHeaders.add("ETag", it) }
            if (status == 304) x.sendResponseHeaders(304, -1) else { x.sendResponseHeaders(status, body.toByteArray().size.toLong()); x.responseBody.use { it.write(body.toByteArray()) } }
            x.close()
        }
        w.start()
        return HttpServer("http://127.0.0.1:${w.address.port}") to seen
    }

    @Test fun theIndexIsAskedWithTheKeptTagAndNothingTypedIsSent() = runTest {
        var mode = Triple(200, names, "\"1796000000\"" as String?)
        val (server, seen) = serve { mode }
        assertEquals(Answer.Ok(Tagged.Fresh("\"1796000000\"", index, names)), server.sceneNames(token, ""))
        assertEquals("GET", seen[0].method); assertEquals("/scenes/names", seen[0].path); assertEquals("Bearer $token", seen[0].auth); assertNull(seen[0].tag)
        mode = Triple(304, "", null)
        assertEquals(Answer.Ok(Tagged.Same), server.sceneNames(token, "\"1796000000\"")); assertEquals("\"1796000000\"", seen[1].tag)
        for ((status, want) in listOf(404 to Answer.Ok(Tagged.None), 401 to Answer.Refused, 429 to Answer.Unreachable, 500 to Answer.Unreachable)) {
            mode = Triple(status, """{"error":"x"}""", null); assertEquals("$status", want, server.sceneNames(token, ""))
        }
        mode = Triple(200, "nonsense", null); assertEquals(Answer.Unreachable, server.sceneNames(token, ""))
        // A tag that could not be sent back in a header is kept as none (the security review: it would throw on the next ask).
        mode = Triple(200, names, "\"bad tag\u00e9\""); assertEquals(Answer.Ok(Tagged.Fresh("", index, names)), server.sceneNames(token, ""))
        mode = Triple(200, """{"v":2,"built_at":1,"nodes":[{"id":3,"name":"Detroit techno","count":40}]}""", null)
        assertEquals(Answer.Ok(Tagged.Fresh("", listOf(MyScene(3, "Detroit techno", 40)), mode.second)), server.sceneMine(token, "")); assertEquals("/scenes", seen.last().path)
        mode = Triple(304, "", null); assertEquals(Answer.Ok(Tagged.Same), server.sceneMine(token, "\"7-1\"")); assertEquals("\"7-1\"", seen.last().tag)
        mode = Triple(404, """{"error":"no list yet"}""", null); assertEquals(Answer.Ok(Tagged.None), server.sceneMine(token, ""))
        mode = Triple(200, """{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"First","band":7,"track":9}]}""", null)
        assertEquals(Answer.Ok(SceneRadio(2, "Leaf", listOf(RecRow(1, 1, 7, "First", "", 0, 9, "", false)))), server.sceneRadio(token, 2))
        assertEquals("POST", seen.last().method); assertEquals("/scenes/radio", seen.last().path); assertEquals("""{"id":2}""", seen.last().body)
        mode = Triple(404, """{"error":"none"}""", null); assertEquals(Answer.Ok(SceneRadio(2, "", emptyList())), server.sceneRadio(token, 2))
        mode = Triple(401, "", null); assertEquals(Answer.Refused, server.sceneRadio(token, 2))
        web!!.stop(0); assertEquals(Answer.Unreachable, server.sceneNames(token, ""))
    }

    // ---- the sync's standing ----
    private class FakeServer : Server {
        var answer: Answer<Tagged<SceneIndex>> = Answer.Unreachable; val asked = ArrayList<String?>()
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(1L)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> = error("no playlists here")
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> = error("no plays here")
        override suspend fun sceneNames(token: String?, tag: String): Answer<Tagged<SceneIndex>> { asked += token; return answer }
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

    @Test fun nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        val ask: suspend (Server, String) -> Answer<Tagged<SceneIndex>> = { srv, t -> srv.sceneNames(t, "") }
        assertEquals(Answer.Refused, a.scenes(ask)); assertEquals(0, s.asked.size)
        a.connect(token)
        s.answer = Answer.Ok(Tagged.Same); assertEquals(Answer.Ok(Tagged.Same), a.scenes(ask)); assertEquals(listOf(token), s.asked)
        s.answer = Answer.Unreachable; assertEquals(Answer.Unreachable, a.scenes(ask)); assertNull(m.state!!.error)
        s.answer = Answer.Refused; assertEquals(Answer.Refused, a.scenes(ask)); assertEquals(SyncState.REFUSED, m.state!!.error)
        val before = s.asked.size
        s.answer = Answer.Ok(Tagged.Same); assertEquals(Answer.Refused, a.scenes(ask)); assertEquals(before, s.asked.size)
        m.state = m.state!!.copy(error = SyncState.OTHER)
        assertEquals(Answer.Refused, HeardSync(s, m, m).scenes(ask)); assertEquals(before, s.asked.size)
        m.state = m.state!!.copy(error = null)
        val gone = object : Server by s { override suspend fun sceneNames(token: String?, tag: String): Answer<Tagged<SceneIndex>> { m.clear(); return Answer.Ok(Tagged.Same) } }
        assertEquals(Answer.Refused, HeardSync(gone, m, m).scenes(ask))                                   // an answer after a disconnect is dropped
        assertEquals(Answer.Refused, HeardSync(null, m, m).scenes(ask))                                   // a build with no server
    }

    /** Spec 037 AC-7, AC-8: no token asks the open routes and sends no Authorization; a token asks today's routes. */
    @Test fun noTokenAsksTheOpenRoutesWithNoAuthorization() = runTest {
        var mode = Triple(200, names, "\"1796000000\"" as String?)
        val (server, seen) = serve { mode }
        assertEquals(Answer.Ok(Tagged.Fresh("\"1796000000\"", index, names)), server.sceneNames(null, ""))
        assertEquals("GET", seen[0].method); assertEquals("/open/scenes/names", seen[0].path); assertNull(seen[0].auth)
        mode = Triple(304, "", null); assertEquals(Answer.Ok(Tagged.Same), server.sceneNames(null, "\"1796000000\"")); assertEquals("\"1796000000\"", seen[1].tag); assertNull(seen[1].auth)
        mode = Triple(200, """{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"First","band":7,"track":9}]}""", null)
        assertEquals(Answer.Ok(SceneRadio(2, "Leaf", listOf(RecRow(1, 1, 7, "First", "", 0, 9, "", false)))), server.sceneRadio(null, 2))
        assertEquals("POST", seen[2].method); assertEquals("/open/scenes/radio", seen[2].path); assertEquals("""{"id":2}""", seen[2].body); assertNull(seen[2].auth)
        mode = Triple(429, """{"error":"slow down"}""", null); assertEquals(Answer.Unreachable, server.sceneRadio(null, 2)); assertEquals(Answer.Unreachable, server.sceneNames(null, ""))
        mode = Triple(200, names, null); server.sceneNames(token, ""); assertEquals("/scenes/names", seen.last().path); assertEquals("Bearer $token", seen.last().auth)
    }

    /** Spec 037 AC-7: the fan's routes for a connected fan, the open ones for a guest and for someone with no token. */
    @Test fun radioAsksWithTheFansTokenOnlyWhenConnectedAndNotAGuest() = runTest {
        val s = FakeServer(); val m = Memory(); val a = HeardSync(s, m, m)
        val ask: suspend (Server, String?) -> Answer<Tagged<SceneIndex>> = { srv, t -> srv.sceneNames(t, "") }
        s.answer = Answer.Ok(Tagged.Same)
        assertEquals(Answer.Ok(Tagged.Same), a.radio(false, ask)); assertEquals(listOf<String?>(null), s.asked)      // no token: open
        a.connect(token)
        assertEquals(Answer.Ok(Tagged.Same), a.radio(false, ask)); assertEquals(listOf<String?>(null, token), s.asked)
        assertEquals(Answer.Ok(Tagged.Same), a.radio(true, ask)); assertEquals(listOf<String?>(null, token, null), s.asked)   // a lapsed fan's token, unused while a guest
        assertEquals(Answer.Unreachable, HeardSync(null, m, m).radio(true, ask))                                       // a build with no server
    }

    @Test fun aScenePlaySaysSoInACodeThePlaysTake() {
        assertEquals("scene@032", Origins.SCENE)
        assertTrue(Wire.sendable(Listen("t5", 5, 30, "ended", Origins.SCENE), now = 10))
    }
}
