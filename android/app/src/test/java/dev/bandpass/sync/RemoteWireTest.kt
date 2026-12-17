package dev.bandpass.sync

import com.sun.net.httpserver.HttpServer
import dev.bandpass.play.SavedQueue
import dev.bandpass.play.TrackRef
import java.io.File
import java.io.IOException
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 038 C1: the server's own captured streams (server/__fixtures__, made by remote.mjs), read whole; anything cut, mistyped or unknown is nothing. */
class RemoteWireTest {
    private fun lines(name: String) = File("../../server/__fixtures__/$name").readLines().filter { it.startsWith("data: ") }
    private fun state(line: String) = (RemoteWire.event(line)!!.body as RemoteEvent.Body.State).s

    @Test fun theCapturedStateWithItsQueueReadsWhole() {
        val all = lines("remote-live.txt")
        assertEquals(2, all.size)
        val e = RemoteWire.event(all[0])!!
        assertEquals(1_797_422_400_000, e.now)
        val s = (e.body as RemoteEvent.Body.State).s
        assertTrue("$s", s.player == "Pixel 9" && s.v == 1 && s.index == 0 && s.positionMs == 41_000L && s.ageMs == 0L && s.sounding && !s.starting && s.durationMs == 215_000L && s.did == null && !s.no && !s.you)
        val q = s.queue!!
        assertTrue(q.size == 2 && q[0].title == "Lantern Hours" && q[0].lead && q[0].origin == "fy" && q[0].scene == 12L && q[0].sceneName == "Dub techno" && q[0].pick == 3333L && q[0].how == "fit")
        assertTrue(q[1].trackId == 3334L && q[1].albumId == 2222L && q[1].type == "a" && q[1].scene == -1L)
        val answer = state(all[1])
        assertTrue(answer.did == "7f3a0b1c-0000-4000-8000-000000000001" && !answer.sounding && answer.positionMs == 41_500L && answer.queue == null)
    }

    @Test fun theCapturedNoPlayerWatchedAndPressRead() {
        val all = lines("remote-player.txt")
        assertEquals(4, all.size)
        val none = state(all[0])
        assertTrue(none.player == null && none.fresh)
        assertEquals(RemoteEvent.Body.Watched(false), RemoteWire.event(all[1])?.body)
        assertEquals(RemoteEvent.Body.Watched(true), RemoteWire.event(all[2])?.body)
        assertEquals(RemoteEvent.Body.Press("7f3a0b1c-0000-4000-8000-000000000001", "Mac", RemoteDo.Pause), RemoteWire.event(all[3])?.body)
    }

    @Test fun lostBeatAndTheYieldsFigures() {
        assertEquals(RemoteEvent(5, RemoteEvent.Body.Lost("Mac")), RemoteWire.event("""data: {"event":"lost","to":"Mac","now":5}"""))
        assertEquals(RemoteEvent(5, RemoteEvent.Body.Beat), RemoteWire.event("""data: {"event":"beat","now":5}"""))
        val s = state("""data: {"event":"state","player":{"name":"Pixel 9"},"you":true,"quiet":true,"v":2,"index":0,"positionMs":9,"ageMs":3,"sounding":false,"starting":false,"durationMs":0,"note":"","did":"d","plays":2,"playedS":31,"heard":true,"now":5}""")
        assertTrue(s.you && s.quiet && s.plays == 2 && s.playedS == 31 && s.heard)
        val over = state("""data: {"event":"state","player":null,"was":"Pixel 9","now":5}""")
        assertTrue(over.player == null && over.was == "Pixel 9" && !over.fresh)
    }

    @Test fun everyPressOfTheClosedListReads() {
        // The server spreads a press's fields after the sender's name.
        fun press(rest: String) = (RemoteWire.event("""data: {"event":"press","id":"i","who":"Mac",$rest,"now":1}""")?.body as? RemoteEvent.Body.Press)?.d
        val ref = """{"bandId":1,"type":"a","tralbumId":2,"trackId":3,"title":"T","artist":"A","artId":4,"album":"L"}"""
        assertEquals(RemoteDo.AlbumStep(-1), press(""""press":"albumStep","by":-1""")); assertEquals(RemoteDo.Seek(4000), press(""""press":"seek","ms":4000"""))
        assertEquals(RemoteDo.Jump(3, 2), press(""""press":"jump","v":3,"at":2""")); assertEquals(RemoteDo.Remove(3, 2), press(""""press":"remove","v":3,"at":2"""))
        assertEquals(RemoteDo.Move(3, 1, 4), press(""""press":"move","v":3,"from":1,"to":4""")); assertEquals(RemoteDo.Clear(3), press(""""press":"clear","v":3"""))
        assertEquals(RemoteDo.Yield, press(""""press":"yield"""")); assertEquals(RemoteDo.Retry, press(""""press":"retry""""))
        assertEquals(1, (press(""""press":"add","refs":[$ref],"next":true""") as RemoteDo.Add).refs.size)
        assertEquals(1, (press(""""press":"album","refs":[$ref],"source":"Playing X"""") as RemoteDo.Album).refs.size)
        val t = TrackRef(1, "a", 2, 3, "T", "A", 4, "L")
        assertEquals(RemoteDo.Start(SavedQueue("S", listOf(t), 0, 0)), press(""""press":"start","queue":{"source":"S","items":[$ref],"index":0,"positionMs":0}"""))
    }

    @Test fun aCutLineAWrongTypeAndAnUnknownPressAreNothing() {
        val good = lines("remote-live.txt").first()
        assertNull(RemoteWire.event(good.dropLast(40)))                                          // cut
        assertNull(RemoteWire.event(good.replace(""""index":0""", """"index":"0"""")))
        assertNull(RemoteWire.event(good.replace(""""type":"a"""", """"type":"x"""")))
        assertNull(RemoteWire.event(good.replace(""""trackId":3333""", """"trackId":"3333"""")))
        assertNull(RemoteWire.event("""data: {"event":"press","id":"i","who":"Mac","press":"format","now":1}"""))
        assertNull(RemoteWire.event("""data: {"event":"press","id":"i","who":"Mac","press":"seek","ms":-3,"now":1}"""))
        assertNull(RemoteWire.event("""data: {"event":"press","who":"Mac","press":"pause","now":1}"""))
        assertNull(RemoteWire.event("""data: {"event":"unheard-of","now":1}"""))
        assertNull(RemoteWire.event("""data: {"event":"beat"}"""))                              // no clock
        assertTrue(RemoteWire.event(": a comment") == null && RemoteWire.event("") == null)
    }

    @Test fun aRefBeyondTheQueuesFieldsIsRebuiltWithoutThem() {
        val s = state("""data: {"event":"state","player":{"name":"P"},"v":1,"queue":[{"bandId":1,"type":"t","tralbumId":2,"trackId":2,"title":"a  ​b","url":"https://x"}],"index":0,"positionMs":0,"ageMs":0,"sounding":false,"starting":false,"durationMs":0,"note":"","now":1}""")
        assertEquals("a b", s.queue?.first()?.title)
        // a queue whose index is outside it is no state
        assertNull(RemoteWire.event("""data: {"event":"state","player":{"name":"P"},"v":1,"queue":[],"index":3,"positionMs":0,"ageMs":0,"sounding":false,"starting":false,"durationMs":0,"note":"","now":1}"""))
    }

    @Test fun thePostsBodiesAreWhatTheServerTakes() {
        val p = RemotePost(claim = true, v = 4, index = 1, positionMs = 900, sounding = true, durationMs = 5, note = "n", queue = listOf(TrackRef(1, "a", 2, 3, "T")))
        val o = Json.parseToJsonElement(RemoteWire.postBody(p)).jsonObject
        assertTrue("$o", o["claim"].toString() == "true" && o["v"]!!.jsonPrimitive.int == 4 && o["index"]!!.jsonPrimitive.int == 1 && o["positionMs"]!!.jsonPrimitive.int == 900 && o["sounding"].toString() == "true" && o["starting"].toString() == "false" && o["note"]!!.jsonPrimitive.content == "n" && "did" !in o && "plays" !in o)
        assertEquals(3, o["queue"]!!.jsonArray.first().jsonObject["trackId"]!!.jsonPrimitive.int)
        val a = Json.parseToJsonElement(RemoteWire.postBody(RemotePost(did = "x", no = true, plays = 2, playedS = 30, heard = true))).jsonObject
        assertTrue("$a", a["did"]!!.jsonPrimitive.content == "x" && a["no"].toString() == "true" && a["plays"]!!.jsonPrimitive.int == 2 && a["playedS"]!!.jsonPrimitive.int == 30 && a["heard"].toString() == "true" && "queue" !in a)
        assertEquals("""{"end":true}""", RemoteWire.postBody(RemotePost(end = true)))
        val m = Json.parseToJsonElement(RemoteWire.pressBody("i", RemoteDo.Move(3, 1, 2))).jsonObject
        assertTrue("$m", m["id"]!!.jsonPrimitive.content == "i" && m["press"]!!.jsonPrimitive.content == "move" && m["v"]!!.jsonPrimitive.int == 3 && m["from"]!!.jsonPrimitive.int == 1 && m["to"]!!.jsonPrimitive.int == 2)
        val start = Json.parseToJsonElement(RemoteWire.pressBody("i", RemoteDo.Start(SavedQueue("S", listOf(TrackRef(1, "a", 2, 3)), 0, 0)))).jsonObject
        assertTrue(start["press"]!!.jsonPrimitive.content == "start" && start["queue"]!!.jsonObject["source"]!!.jsonPrimitive.content == "S" && start["queue"]!!.jsonObject["items"]!!.jsonArray.size == 1)
    }

    /** AC-4: the kind the system gives, never the name the person set: printable, short, and never empty. */
    @Test fun theDevicesKindIsPrintableAsciiOfFortyOrLess() {
        assertEquals("Pixel 9", RemoteWire.kind("Pixel 9"))
        assertEquals("Pixel 9", RemoteWire.kind("Pixel 9​\n").replace("Pixel9", "Pixel 9"))
        assertEquals(40, RemoteWire.kind("x".repeat(90)).length)
        assertEquals("Android", RemoteWire.kind("")); assertEquals("Android", RemoteWire.kind(null)); assertEquals("Android", RemoteWire.kind("日本語"))
    }

    /** The server cuts words at 300 UTF-16 units: so do we, and never between the halves of a pair (a cut one is not a character). */
    @Test fun wordsAreCutAtThreeHundredUnitsAndNeverInsideAPair() {
        val long = "a".repeat(299) + "\uD83C\uDFB5" + "tail"
        assertEquals("a".repeat(299), RemoteWire.cut(long))
        assertEquals("a".repeat(300), RemoteWire.cut("a".repeat(400)))
        assertEquals("a".repeat(298) + "\uD83C\uDFB5", RemoteWire.cut("a".repeat(298) + "\uD83C\uDFB5"))
        val o = Json.parseToJsonElement(RemoteWire.postBody(RemotePost(note = long))).jsonObject
        assertEquals("a".repeat(299), o["note"]!!.jsonPrimitive.content)
        assertEquals("a".repeat(299), RemoteWire.words(long))
    }

    // ---- HttpRemote over a local server: the headers, no redirect, the token read at each call, and a held stream that a cancelled collector closes ----

    private fun serve(f: (HttpServer) -> Unit): HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).also { f(it); it.start() }
    private fun HttpServer.base() = "http://127.0.0.1:${address.port}"

    @Test fun theStreamReadsEventsSendsItsHeadersAndFollowsNoRedirect() = runBlocking {
        val seen = CopyOnWriteArrayList<String>()
        val server = serve { s ->
            s.createContext("/remote/live") { x ->
                seen += listOf("Authorization", "X-Device", "X-Device-Name").joinToString("|") { x.requestHeaders.getFirst(it).orEmpty() }
                x.sendResponseHeaders(200, 0)
                x.responseBody.use { it.write(": hi\n\ndata: {\"event\":\"beat\",\"now\":7}\n\n".toByteArray()) }
            }
            s.createContext("/remote/press") { x -> x.responseHeaders.add("Location", "http://127.0.0.1:1/x"); x.sendResponseHeaders(302, -1); x.close() }
        }
        try {
            var token = "one"
            val remote = HttpRemote(server.base(), { token }, { "dev-1" }, "Pixel 9")
            assertEquals(listOf(RemoteEvent(7, RemoteEvent.Body.Beat)), remote.live().toList())
            token = "two"; remote.live().toList()
            assertEquals(listOf("Bearer one|dev-1|Pixel 9", "Bearer two|dev-1|Pixel 9"), seen.toList())
            assertEquals(RemoteReply.Failed, remote.press("i", RemoteDo.Play))
            assertEquals(RemoteReply.Failed, HttpRemote(server.base(), { null }, { "d" }, "n").post(RemotePost(end = true)))      // no token, no call
        } finally { server.stop(0) }
    }

    @Test fun aPostReadsOkAndConflictAndTheirClocks() = runBlocking {
        val server = serve { s ->
            s.createContext("/remote/state") { x -> val b = """{"ok":true,"now":42}""".toByteArray(); x.sendResponseHeaders(200, b.size.toLong()); x.responseBody.use { it.write(b) } }
            s.createContext("/remote/press") { x -> val b = """{"player":"Mac","now":43}""".toByteArray(); x.sendResponseHeaders(409, b.size.toLong()); x.responseBody.use { it.write(b) } }
        }
        try {
            val remote = HttpRemote(server.base(), { "t" }, { "d" }, "n")
            assertEquals(RemoteReply.Ok(42), remote.post(RemotePost(end = true)))
            assertEquals(RemoteReply.Conflict("Mac"), remote.press("i", RemoteDo.Pause))
        } finally { server.stop(0) }
    }

    /** A press still on its way when it is given up on (five seconds) must not arrive: its own call ends at four. */
    @Test fun aPressThatTakesLongerThanFourSecondsIsGivenUp() = runBlocking {
        val gate = CountDownLatch(1)
        val server = serve { s -> s.createContext("/remote/press") { x -> gate.await(8, TimeUnit.SECONDS); x.sendResponseHeaders(200, -1); x.close() } }
        try {
            val t0 = System.nanoTime()
            assertEquals(RemoteReply.Failed, HttpRemote(server.base(), { "t" }, { "d" }, "n").press("i", RemoteDo.Pause))
            val s = (System.nanoTime() - t0) / 1e9
            assertTrue("$s s", s in 3.5..4.9)
        } finally { gate.countDown(); server.stop(0) }
    }

    @Test fun aCancelledCollectorClosesTheHeldStreamAtOnce() = runBlocking {
        val ended = CountDownLatch(1)
        val server = serve { s ->
            s.createContext("/remote/live") { x ->
                x.sendResponseHeaders(200, 0)
                val out = x.responseBody
                try { out.write("data: {\"event\":\"beat\",\"now\":1}\n\n".toByteArray()); out.flush(); while (true) { Thread.sleep(40); out.write("\n".toByteArray()); out.flush() } } catch (e: IOException) { ended.countDown() }
            }
        }
        try {
            val first = withTimeout(5_000) { HttpRemote(server.base(), { "t" }, { "d" }, "n").live().first() }
            assertNotNull(first)
            assertTrue("the server saw the connection close", ended.await(5, TimeUnit.SECONDS))
        } finally { server.stop(0) }
    }
}
