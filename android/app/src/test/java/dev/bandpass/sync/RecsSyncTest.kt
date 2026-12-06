package dev.bandpass.sync

import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.RecRow
import java.io.File
import java.net.InetSocketAddress
import java.time.ZoneOffset
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 021 (AC-4, AC-5, AC-15, AC-18, AC-19): the server's nightly list, read at the boundary, fetched sparingly and kept. */
class RecsSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private var now = 1_800_000_000_000L
    private val fixture = Json.parseToJsonElement(File("../../tests/fixtures/phone-wire.json").readText()).jsonObject["recs"].toString()

    // ---- the list at the boundary ----
    @Test fun theSharedFixturesListIsReadWithItsWordsAndWithout() {
        val page = Wire.recs(fixture, 1)!!
        assertEquals(1_799_999_990_000L, page.builtAt)
        assertEquals(listOf(
            RecRow(1, 100, 7, "Album", "Artist", 55, 5, "bought by fans who buy what you buy", false),
            RecRow(2, 101, 8, "", "", 0, 0, "fits your collection's pattern", true),
            RecRow(3, 102, 0, "No band", "Artist", 56, 9, "", false),
        ), page.rows)
        assertEquals(listOf(true, false, false), page.rows.map { it.drawable })
    }

    @Test fun aListOfAnotherShapeOrForAnotherFanIsDroppedWhole() {
        assertNull(Wire.recs(fixture, 2))                                       // built for another fan
        val items = { n: Int -> List(n) { """{"album_id":${it + 1},"band_id":7,"score":1,"reasons":[]}""" }.joinToString(",") }
        assertEquals(200, Wire.recs("""{"fan_id":1,"items":[${items(200)}]}""", 1)!!.rows.size)
        assertNull(Wire.recs("""{"fan_id":1,"items":[${items(201)}]}""", 1))
        for (bad in listOf("""{"fan_id":1,"items":[{"album_id":"5"}]}""", """{"fan_id":1,"items":[{"album_id":0}]}""", """{"fan_id":1,"items":{}}""", """{"fan_id":1}""", """{"items":[]}""", """{"fan_id":"1","items":[]}""", "[]", "nonsense"))
            assertNull(bad, Wire.recs(bad, 1))
    }

    @Test fun wordsAreCleanedIdsAreWholeAndAnUnknownFieldIsIgnored() {
        val long = "x".repeat(300)
        val page = Wire.recs("""{"fan_id":1,"built_at":"soon","later":{"a":1},"items":[
            {"album_id":5,"band_id":-7,"art_id":-1,"track_id":1.5,"title":"Evil‮title​\nnext  line","artist":"$long","reasons":["$long","second"],"new":"yes","surprise":[1,2]},
            {"album_id":6,"band_id":"7","title":7,"artist":null,"reasons":"none","art_id":55}]}""", 1)!!
        assertEquals(0L, page.builtAt)
        val a = page.rows[0]
        assertEquals("Eviltitle next line", a.title); assertEquals(200, a.artist.length); assertEquals(120, a.reason.length)
        assertEquals(listOf(0L, 0L, 0L), listOf(a.bandId, a.artId, a.trackId)); assertEquals(false, a.isNew)
        assertEquals(RecRow(2, 6, 0, "", "", 55, 0, "", false), page.rows[1])
    }

    @Test fun theNoteIsTheExtensionsListNote() {
        // The cases of src/sync/lists.test.ts, on the same clock.
        val at = { y: Int, m: Int, d: Int, h: Int -> java.time.LocalDateTime.of(y, m, d, h, 0).toInstant(ZoneOffset.UTC).toEpochMilli() }
        val now = at(2026, 11, 18, 12); val day = 86_400_000L
        assertNull(Wire.listNote(now - day, false, now, ZoneOffset.UTC))
        assertEquals("Last built 12 Nov", Wire.listNote(at(2026, 11, 12, 9), false, now, ZoneOffset.UTC))
        assertEquals("Last built 17 Nov, the server did not answer", Wire.listNote(now - day, true, now, ZoneOffset.UTC))
        assertNull(Wire.listNote(0, false, now, ZoneOffset.UTC))
        assertEquals("The server did not answer", Wire.listNote(0, true, now, ZoneOffset.UTC))
    }

    // ---- the fetch, against a real local server ----
    private var web: com.sun.net.httpserver.HttpServer? = null
    @After fun stop() { web?.stop(0) }
    private class Seen(val auth: String?, val tag: String?, val cookie: String?)
    private fun serve(answer: (Seen) -> Triple<Int, Map<String, String>, ByteArray>): Pair<HttpServer, ArrayList<Seen>> {
        val seen = ArrayList<Seen>()
        val w = com.sun.net.httpserver.HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { web = it }
        w.createContext("/") { x ->
            val s = Seen(x.requestHeaders.getFirst("Authorization"), x.requestHeaders.getFirst("If-None-Match"), x.requestHeaders.getFirst("Cookie")); seen += s
            val (status, headers, body) = answer(s)
            headers.forEach { (k, v) -> x.responseHeaders.add(k, v) }
            x.sendResponseHeaders(status, if (body.isEmpty()) -1 else body.size.toLong()); if (body.isNotEmpty()) x.responseBody.use { it.write(body) }
            x.close()
        }
        w.start()
        return HttpServer("http://127.0.0.1:${w.address.port}") to seen
    }

    @Test fun theFileItsTagAnUnchangedListNoListAndARefusedToken() = runTest {
        var mode = 200
        val (server, seen) = serve { s -> when {
            mode == 401 -> Triple(401, emptyMap(), "{}".toByteArray())
            mode == 404 -> Triple(404, emptyMap(), "{}".toByteArray())
            s.tag == "\"t1\"" -> Triple(304, mapOf("ETag" to "\"t1\""), ByteArray(0))
            else -> Triple(200, mapOf("ETag" to "\"t1\""), fixture.toByteArray())
        } }
        val fresh = (server.recs(token, "", 1) as Answer.Ok).value as RecsAnswer.Fresh
        assertEquals("\"t1\"", fresh.tag); assertEquals(3, fresh.page.rows.size)
        assertEquals("\"t1\"", HttpServer.tag("\"t1\"")); assertEquals("", HttpServer.tag("has a space")); assertEquals("", HttpServer.tag("x".repeat(201))); assertEquals("", HttpServer.tag(null))
        assertEquals("Bearer $token", seen.last().auth); assertNull(seen.last().tag); assertNull(seen.last().cookie)
        assertEquals(Answer.Ok(RecsAnswer.Same), server.recs(token, "\"t1\"", 1)); assertEquals("\"t1\"", seen.last().tag)
        mode = 404; assertEquals(Answer.Ok(RecsAnswer.None), server.recs(token, "", 1))
        mode = 401; assertEquals(Answer.Refused, server.recs(token, "", 1))
    }

    @Test fun anAnswerOverAMegabyteARedirectAndAListForAnotherFanAreNoAnswer() = runTest {
        var mode = "big"
        val (server, seen) = serve { when (mode) {
            "big" -> Triple(200, emptyMap(), ("""{"fan_id":1,"items":[],"pad":"""" + "x".repeat(1_000_001) + "\"}").toByteArray())
            "redirect" -> Triple(302, mapOf("Location" to "/elsewhere"), ByteArray(0))
            else -> Triple(200, emptyMap(), fixture.toByteArray())
        } }
        assertEquals(Answer.Unreachable, server.recs(token, "", 1))
        mode = "redirect"; val before = seen.size
        assertEquals(Answer.Unreachable, server.recs(token, "", 1)); assertEquals(before + 1, seen.size)      // not followed
        mode = "other"; assertEquals(Answer.Unreachable, server.recs(token, "", 2))
        web!!.stop(0); assertEquals(Answer.Unreachable, server.recs(token, "", 1))
    }

    // ---- the sync's part, with a fake server ----
    private inner class FakeServer : Server {
        var answer: Answer<RecsAnswer> = Answer.Unreachable; val tags = ArrayList<String>()
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(1L)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> = error("no playlists here")
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> = error("no plays here")
        override suspend fun recs(token: String, tag: String, fan: Long): Answer<RecsAnswer> { tags += tag; return answer }
    }
    private class Memory : SyncStore, HeardPort, RecPort {
        var token: String? = null; var state: SyncState? = null; var rows = emptyList<RecRow>(); var replaced = 0
        override suspend fun token() = token
        override suspend fun state() = state
        override suspend fun connect(token: String, state: SyncState): Boolean { this.token = token; this.state = state; return true }
        override suspend fun save(state: SyncState) { if (token != null) this.state = state }
        override suspend fun clear() { token = null; state = null }
        override suspend fun since(afterMs: Long) = emptyList<Heard>()
        override suspend fun add(rows: List<Heard>) = Unit
        override suspend fun replace(rows: List<RecRow>) { this.rows = rows; replaced++ }
        var fans = emptyList<FanPick>()
        override suspend fun fans(list: List<FanPick>) { fans = list }
    }
    private val page = RecsPage(123, listOf(RecRow(1, 100, 7, "Album", "Artist", 55, 5, "", false)))
    private fun sync(s: Server, m: Memory) = HeardSync(s, m, m, recs = m) { now }

    @Test fun aFreshListIsKeptAnUnchangedOneCostsNothingAndTheServerAwayKeepsTheCopy() = runTest {
        val s = FakeServer(); val m = Memory(); val a = sync(s, m)
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t1\"", page))
        assertEquals(Outcome.Ok, a.connect(token))
        assertEquals(page.rows, m.rows); assertEquals("\"t1\"", m.state!!.recsTag); assertEquals(123L, m.state!!.recsBuiltAt); assertNull(m.state!!.recsStanding)
        val written = m.replaced
        s.answer = Answer.Ok(RecsAnswer.Same); now += 61_000; a.list()
        assertEquals(listOf("", "\"t1\""), s.tags); assertEquals(written, m.replaced); assertNull(m.state!!.recsStanding)
        s.answer = Answer.Unreachable; now += 61_000; a.list()
        assertEquals(page.rows, m.rows); assertEquals(SyncState.UNREACHABLE, m.state!!.recsStanding)
        assertNull(m.state!!.error)                                              // the list's standing, not the sync's
        s.answer = Answer.Ok(RecsAnswer.Same); now += 61_000; a.list(); assertNull(m.state!!.recsStanding)
        s.answer = Answer.Ok(RecsAnswer.None); now += 61_000; a.list()
        assertEquals(emptyList<RecRow>(), m.rows); assertEquals(SyncState.NONE, m.state!!.recsStanding); assertEquals("", m.state!!.recsTag)
    }

    @Test fun oneRequestAMinuteAlsoAcrossARestartAndOneAnHourFromASync() = runTest {
        val s = FakeServer(); val m = Memory(); val a = sync(s, m)
        s.answer = Answer.Ok(RecsAnswer.Same)
        a.connect(token); assertEquals(1, s.tags.size)
        a.list(); a.list(); assertEquals(1, s.tags.size)                        // inside the minute
        now += 59_000; sync(s, m).list(); assertEquals(1, s.tags.size)           // a new process on the same store: the limit is stored
        now += 2_000; sync(s, m).list(); assertEquals(2, s.tags.size)
        repeat(3) { now += 61_000; a.run() }; assertEquals(2, s.tags.size)       // a sync asks once an hour
        now += 3_600_000; a.run(); assertEquals(3, s.tags.size)
        s.answer = Answer.Unreachable; now += 61_000; a.list(); a.list(); assertEquals(4, s.tags.size)   // a failure counts as a try
    }

    @Test fun disconnectForgetsTheListAndAnotherAccountsTokenAsksForNone() = runTest {
        val s = FakeServer(); val m = Memory(); val a = sync(s, m)
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t1\"", page)); a.connect(token)
        now += 61_000; assertEquals(Outcome.OtherAccount, a.run(fan = 77)); now += 3_700_000; a.list()
        assertEquals(1, s.tags.size)
        a.disconnect(); assertEquals(emptyList<RecRow>(), m.rows); assertNull(m.state)
        a.list(); assertEquals(1, s.tags.size)                                  // not connected: nothing is asked (006 AC-13)
    }

    /** The security review: a token pasted over a connection (a replaced one, another account's) starts with no kept list, whoever it was built for. */
    @Test fun aNewConnectionStartsWithNoKeptList() = runTest {
        val s = FakeServer(); val m = Memory(); val a = sync(s, m)
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t1\"", page)); a.connect(token)
        assertEquals(page.rows, m.rows)
        s.answer = Answer.Unreachable; a.connect(token)
        assertEquals(emptyList<RecRow>(), m.rows); assertEquals("", m.state!!.recsTag)
    }

    // ---- spec 030: fans to follow, beside the list in the same file ----
    @Test fun fansAreReadBesideTheListAndAnEntryOfAnotherShapeIsLeftOut() {
        val page = Wire.recs("""{"fan_id":1,"items":[{"album_id":5}],"fans":[
            {"fan_id":10,"username":"ann-1","name":"Ann\u2028 B\u200b","score":0.05,"before":12,"per_year":30,"image_id":3920,"bought":1248},
            {"fan_id":"11","username":"str"},{"fan_id":12,"username":"bad/name"},{"fan_id":13},{"fan_id":14,"username":"cy","name":"","image_id":-4},
            {"fan_id":10,"username":"again"},"x"]}""", 1)!!
        assertEquals(listOf(5L), page.rows.map { it.albumId })
        assertEquals(listOf(FanPick(10, "ann-1", "Ann B", 12, 30, 3920, 1248), FanPick(14, "cy", "cy", 0, 0, 0, 0)), page.fans)
    }

    @Test fun fansOfAnotherShapeCostOnlyTheFansAndTwoHundredAreKept() {
        for (bad in listOf("\"x\"", "{}", "null", "[1,2]")) {
            val p = Wire.recs("""{"fan_id":1,"items":[{"album_id":5}],"fans":$bad}""", 1)!!
            assertEquals(bad, 1, p.rows.size); assertEquals(bad, emptyList<FanPick>(), p.fans)
        }
        assertEquals(emptyList<FanPick>(), Wire.recs("""{"fan_id":1,"items":[{"album_id":5}]}""", 1)!!.fans)
        val many = (1..201).joinToString(",") { """{"fan_id":$it,"username":"u$it"}""" }
        assertEquals(200, Wire.recs("""{"fan_id":1,"items":[{"album_id":5}],"fans":[$many]}""", 1)!!.fans.size)
    }

    @Test fun theFansComeAndGoWithTheList() = runTest {
        val s = FakeServer(); val m = Memory(); val a = sync(s, m); val fans = listOf(FanPick(10, "ann", "Ann", 3, 20))
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t1\"", page.copy(fans = fans))); a.connect(token)
        assertEquals(fans, m.fans)
        s.answer = Answer.Ok(RecsAnswer.None); now += 61_000; a.list(); assertEquals(emptyList<FanPick>(), m.fans)
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t2\"", page.copy(fans = fans))); now += 61_000; a.list(); assertEquals(fans, m.fans)
        a.disconnect(); assertEquals(emptyList<FanPick>(), m.fans)
        s.answer = Answer.Ok(RecsAnswer.Fresh("\"t3\"", page.copy(fans = fans))); a.connect(token); assertEquals(fans, m.fans)
        s.answer = Answer.Unreachable; a.connect(token); assertEquals(emptyList<FanPick>(), m.fans)      // a new connection keeps none
    }

    @Test fun anAlbumListedTwiceIsDrawnOnceAndOddSpacesAreFolded() {
        val page = Wire.recs("""{"fan_id":1,"items":[{"album_id":5,"title":"First"},{"album_id":6,"title":"A\u2028B\u00a0\u3000C"},{"album_id":5,"title":"Again"}]}""", 1)!!
        assertEquals(listOf(5L, 6L), page.rows.map { it.albumId }); assertEquals("First", page.rows[0].title)
        assertEquals("A B C", page.rows[1].title)
    }

    /** 025 AC-18, AC-19: an item with a track and no album is a track sold on its own. One such item used to cost the whole list. */
    @Test fun aTrackSoldOnItsOwnIsARowOfItsOwn() {
        val page = Wire.recs("""{"fan_id":1,"items":[
            {"album_id":5,"band_id":7,"title":"Album","artist":"A","track_id":50},
            {"track_id":5,"band_id":8,"title":"Single","artist":"B","art_id":56,"reasons":["why"]},
            {"album_id":null,"track_id":6,"band_id":8,"title":"Other single"},
            {"track_id":5,"band_id":8,"title":"Single again"}]}""", 1)
        assertEquals(listOf("a5", "t5", "t6"), page?.rows?.map { it.key })     // an album and a track with one number are two rows; a track twice is one
        assertEquals(RecRow(2, 0, 8, "Single", "B", 56, 5, "why", false), page!!.rows[1])
        assertTrue(page.rows.all { it.drawable })
        // Neither id: another shape, and no page, as an item with no album was.
        assertNull(Wire.recs("""{"fan_id":1,"items":[{"band_id":7,"title":"Nothing"}]}""", 1))
        assertNull(Wire.recs("""{"fan_id":1,"items":[{"album_id":5},{"album_id":null,"track_id":0}]}""", 1))
        // An album id that is there and is not one is another shape too, never a track.
        assertNull(Wire.recs("""{"fan_id":1,"items":[{"album_id":"5","track_id":9}]}""", 1))
        assertNull(Wire.recs("""{"fan_id":1,"items":[{"album_id":0,"track_id":9}]}""", 1))
    }

    @Test fun aStandingWrittenBeforeTheseFieldsStillReads() {
        assertEquals(SyncState(9, 4), Json.decodeFromString(SyncState.serializer(), """{"fanId":9,"heardSeq":4}"""))
        assertTrue(SyncState(9).recsTag.isEmpty())
    }
}
