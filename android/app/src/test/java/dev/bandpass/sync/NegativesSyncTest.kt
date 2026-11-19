package dev.bandpass.sync

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.data.Db
import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Negative
import dev.bandpass.data.Negatives
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Spec 021 (AC-11 to AC-15, AC-18): the Not for me set synced with the server's, through the phone's real store. The fake
 * server keeps the set as server/state.mjs does: a row an entry, a change takes a new sequence number, the whole set back.
 */
@RunWith(RobolectricTestRunner::class)
class NegativesSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private var now = 1_800_000_000_000L
    private val open = ArrayList<Db>()
    @After fun close() = open.forEach { it.close() }

    private class FakeServer(var fan: Long = 9) : Server {
        private val rows = LinkedHashMap<Hidden, Pair<Long, Boolean>>(); private var seq = 0L
        val bodies = ArrayList<Triple<Long, Int, Int>>(); var down = false; var listsDown = false; val plays = ArrayList<Listen>(); var listCalls = 0
        /** Runs after a request is taken and before its answer: another device, or the person, acting meanwhile. */
        var meanwhile: (suspend (Int) -> Unit)? = null
        fun put(h: Hidden, removed: Boolean = false) { rows.remove(h); rows[h] = ++seq to removed }
        fun set() = rows.filter { !it.value.second }.entries.sortedBy { it.value.first }.map { it.key }
        private fun version() = rows.values.maxOfOrNull { it.first } ?: 0L
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(fan)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> {
            listCalls++; return if (listsDown) Answer.Unreachable else Answer.Ok(PlaylistPage(since, emptyList(), emptyList(), false))
        }
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> { plays += rows; return Answer.Ok(rows.size.toLong()) }
        override suspend fun negatives(token: String, since: Long, add: List<Hidden>, remove: List<Hidden>): Answer<NegPage> {
            if (down) return Answer.Unreachable
            check(add.size + remove.size <= Wire.MAX_MARKS) { "the server refuses a body over 5,000 entries" }
            bodies += Triple(since, add.size, remove.size)
            if (add.isEmpty() && remove.isEmpty() && since == version()) return Answer.Ok(NegPage(since, null))
            for (h in add) if (rows[h]?.second != false) put(h)
            for (h in remove) if (rows[h]?.second == false) put(h, removed = true)
            meanwhile?.invoke(bodies.size)
            return Answer.Ok(NegPage(version(), set()))
        }
    }
    private class Memory : SyncStore {
        var token: String? = null; var state: SyncState? = null
        override suspend fun token() = token
        override suspend fun state() = state
        override suspend fun connect(token: String, state: SyncState): Boolean { this.token = token; this.state = state; return true }
        override suspend fun save(state: SyncState) { if (token != null) this.state = state }
        override suspend fun clear() { token = null; state = null }
    }
    private inner class Phone(val server: FakeServer, withLists: Boolean = false) {
        val db: Db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build().also { open += it }
        val set = Negatives(db)
        val store = Memory()
        private val heard = object : HeardPort {
            override suspend fun since(afterMs: Long) = db.play().heardSince(afterMs)
            override suspend fun add(rows: List<Heard>) = db.play().heard(rows)
        }
        private val lists = if (withLists) dev.bandpass.data.Playlists(db) else null
        val sync = HeardSync(server, store, heard, lists, if (withLists) ListenPort { db.play().listensSince(it) } else null, negatives = set) { now }
        suspend fun connect() = sync.connect(token)
        suspend fun run(): Outcome { now += 61_000; return sync.run() }
        suspend fun rows() = db.negatives().all().associate { "${it.kind}:${it.id}" to "${if (it.mine) 1 else 0}${if (it.seen) 1 else 0}" }
    }
    private fun item(k: String) = Hidden("item", k)

    @Test fun theBodyAndTheAnswerAreTheSharedFixtures() {
        val fx = Json.parseToJsonElement(File("../../tests/fixtures/phone-wire.json").readText()).jsonObject["negatives"]!!.jsonObject
        val body = Json.parseToJsonElement(Wire.negativesBody(0, listOf(item("a100"), Hidden("fan", "77")), listOf(item("a200"))))
        assertEquals(fx["body"], body)
        assertEquals(setOf("since", "add", "remove"), body.jsonObject.keys)      // these fields and no other (006 AC-14)
        assertEquals(NegPage(4, listOf(item("a100"), Hidden("fan", "77"))), Wire.negativesPage(fx["answer"].toString()))
    }

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        assertEquals(NegPage(3, null), Wire.negativesPage("""{"seq":3}"""))
        for (bad in listOf("""{"seq":"3"}""", """{"seq":-1}""", """{"seq":1,"set":[["album","a1"]]}""", """{"seq":1,"set":[["item","x1"]]}""", """{"seq":1,"set":[["fan","7a"]]}""",
            """{"seq":1,"set":[["item","a1","more"]]}""", """{"seq":1,"set":{"item":"a1"}}""", "nonsense"))
            assertNull(bad, Wire.negativesPage(bad))
        val big = (1..Wire.MAX_SET + 1).joinToString(",") { """["item","a$it"]""" }
        assertNull(Wire.negativesPage("""{"seq":1,"set":[$big]}"""))
    }

    @Test fun aHideGoesUpAndWhatAnotherDeviceHidComesBack() = runTest {
        val s = FakeServer(); val p = Phone(s); s.put(item("a50")); s.put(Hidden("fan", "77"))
        p.connect()
        assertEquals(setOf("a50"), p.set.items.first()); assertEquals(2, p.set.count.first())    // the fan is kept and counted, never an item
        p.set.hide("a1", 9)
        assertEquals(Outcome.Ok, p.run())
        assertEquals(listOf(item("a50"), Hidden("fan", "77"), item("a1")), s.set())
        p.set.restore("a50"); p.run()
        assertEquals(listOf(Hidden("fan", "77"), item("a1")), s.set())
        s.put(item("a1"), removed = true); p.run()                                                 // restored on the laptop
        assertEquals(emptySet<String>(), p.set.items.first())
        val calls = s.bodies.size; p.run()
        assertEquals(calls + 1, s.bodies.size); assertEquals(0, s.bodies.last().second + s.bodies.last().third)   // nothing new: one small request, no set back
    }

    @Test fun aClearOfTwelveThousandGoesUpInOneSyncAndWhatAnotherDeviceAddedMeanwhileStays() = runTest {
        val s = FakeServer(); val p = Phone(s)
        p.connect()
        p.db.negatives().put((1..12_000).map { Negative("item", "a$it", mine = true, seen = false) }); p.set.belongsTo(9)
        p.run()
        assertEquals(12_000, s.set().size)
        p.set.clear(9)
        s.meanwhile = { n -> if (n == s.bodies.size && s.set().none { it.id == "a99999" }) s.put(item("a99999")) }
        s.bodies.clear(); p.run()
        assertEquals(listOf(item("a99999")), s.set())
        assertEquals(listOf(5_000, 5_000, 2_000), s.bodies.map { it.third })
        assertEquals(mapOf("item:a99999" to "11"), p.rows())
    }

    @Test fun whatThePersonDoesWhileARequestIsOutGoesUpNext() = runTest {
        val s = FakeServer(); val p = Phone(s)
        p.connect(); p.set.hide("a1", 9)
        var did = false
        s.meanwhile = { if (!did) { did = true; p.set.restore("a1"); p.set.hide("a2", 9) } }
        p.run()
        assertEquals(setOf("a2"), p.set.items.first())
        assertEquals(listOf(item("a2")), s.set())                    // the same sync's next round carried both
    }

    @Test fun aFaultHereHoldsBackNoOtherPartAndTheirsHoldsBackNotThisOne() = runTest {
        val s = FakeServer(); val p = Phone(s, withLists = true)
        p.connect(); p.set.hide("a1", 9); p.db.play().listen(Listen("t5", now, 42, "ended"))
        s.down = true; val lists = s.listCalls
        assertEquals(Outcome.Unreachable, p.run())
        assertEquals(SyncState.UNREACHABLE, p.store.state!!.error)
        assertEquals(lists + 1, s.listCalls); assertEquals(1, s.plays.size)            // the playlists and the plays still ran
        assertEquals(mapOf("item:a1" to "10"), p.rows())                               // and the hide still waits
        s.down = false; s.listsDown = true; p.db.play().listen(Listen("t6", now + 1, 4, "ended"))
        assertEquals(Outcome.Unreachable, p.run())
        assertEquals(listOf(item("a1")), s.set()); assertEquals(setOf("t5", "t6"), s.plays.map { it.key }.toSet())
        s.listsDown = false
        assertEquals(Outcome.Ok, p.run()); assertNull(p.store.state!!.error)
    }

    @Test fun aSetMadeAsOneFanIsNeitherSentNorMergedAsAnother() = runTest {
        val s = FakeServer(fan = 9); val p = Phone(s)
        p.connect(); p.set.hide("a1", 9); p.run()
        p.sync.disconnect()
        val other = FakeServer(fan = 12); other.put(item("a70"))
        val again = HeardSync(other, p.store, object : HeardPort { override suspend fun since(afterMs: Long) = emptyList<Heard>(); override suspend fun add(rows: List<Heard>) = Unit }, negatives = p.set) { now }
        assertEquals(Outcome.Ok, again.connect(token))
        assertEquals(emptyList<Triple<Long, Int, Int>>(), other.bodies)
        assertEquals(setOf("a1"), p.set.items.first()); assertEquals(listOf(item("a70")), other.set())
        assertTrue(p.store.state!!.negOther)
        assertEquals("This phone's Not for me list belongs to another Bandcamp account.", HeardSync.statusLine(p.store.state, 0, now))
    }

    @Test fun disconnectKeepsTheSetAndAPendingClearGoesUpAfterTheNextConnect() = runTest {
        val s = FakeServer(); val p = Phone(s)
        p.connect(); p.set.hide("a1", 9); p.set.hide("a2", 9); p.run()
        p.set.clear(null)                                            // cleared while disconnected or before: still this fan's to remove
        p.sync.disconnect()
        assertEquals(mapOf("item:a1" to "01", "item:a2" to "01"), p.rows())
        assertFalse(p.store.state != null)
        p.connect()
        assertEquals(emptyList<Hidden>(), s.set()); assertEquals(emptyMap<String, String>(), p.rows())
    }

    @Test fun aChangeWaitingIsCountedOnTheSyncLine() = runTest {
        val state = SyncState(9, syncedAt = now, error = SyncState.UNREACHABLE)
        assertEquals("2 changes waiting. Cannot reach the server.", HeardSync.statusLine(state, 2, now))
    }
}
