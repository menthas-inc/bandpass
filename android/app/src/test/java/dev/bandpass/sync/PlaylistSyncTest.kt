package dev.bandpass.sync

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.data.Db
import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.QueuedAction
import dev.bandpass.data.QueuedMisfit
import dev.bandpass.data.Playlists
import dev.bandpass.play.TrackRef
import java.io.File
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Spec 006 slice D on the phone (AC-27, AC-30): playlists synced with their delete and removal marks, and the plays sent.
 * The cases are the server's own (server/state.test.mjs), run through the phone's real playlist store.
 */
@RunWith(RobolectricTestRunner::class)
class PlaylistSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private var now = 1_800_000_000_000L
    private val open = ArrayList<Db>()
    @After fun close() = open.forEach { it.close() }

    /** The server's playlist rows for one fan, as server/state.mjs keeps them: the last version received, a delete sticky, an answer less what the call sent. */
    private class FakeServer : Server {
        private class Row(val seq: Long, val list: Playlist?, val track: PlaylistTrack?)
        private val rows = HashMap<String, Row>(); private var seq = 0L
        val plays = ArrayList<Listen>(); val sent = ArrayList<Pair<Int, Int>>(); var playCalls = 0
        var listsDown = false; var playsDown = false; var page = 5_000
        override suspend fun me(token: String): Answer<Long> = Answer.Ok(9L)
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> = Answer.Ok(HeardPage(since, emptyList(), false))
        override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> {
            if (listsDown) return Answer.Unreachable
            check(lists.size <= Wire.MAX_LISTS && tracks.size <= Wire.MAX_TRACKS)
            sent += lists.size to tracks.size
            val took = HashSet<String>()
            fun deleted(id: String) = rows["$id/0"]?.list?.deleted == true
            // The wire carries no stamp of a device's own: a row arrives without one.
            for (p in lists) if (!deleted(p.id)) { rows["${p.id}/0"] = Row(++seq, p.copy(updatedAt = 0), null); took += "${p.id}/0" }
            for (t in tracks) if (!deleted(t.playlistId)) { val k = "${t.playlistId}/${t.trackId}"; rows[k] = Row(++seq, null, t.copy(changedAt = 0)); took += k }
            val after = rows.entries.filter { it.value.seq > since }.sortedBy { it.value.seq }
            val out = after.take(page); val others = out.filter { it.key !in took }
            return Answer.Ok(PlaylistPage(out.lastOrNull()?.value?.seq ?: since, others.mapNotNull { it.value.list }, others.mapNotNull { it.value.track }, after.size > page))
        }
        override suspend fun listens(token: String, rows: List<Listen>): Answer<Long> {
            playCalls++
            if (playsDown) return Answer.Unreachable
            val fresh = rows.filter { r -> plays.none { it.key == r.key && it.at == r.at } }
            plays += fresh
            return Answer.Ok(fresh.size.toLong())
        }
        val misfits = ArrayList<QueuedMisfit>(); var misfitsDown = false
        override suspend fun misfits(token: String, rows: List<QueuedMisfit>): Answer<Long> { if (misfitsDown) return Answer.Unreachable; misfits += rows; return Answer.Ok(rows.size.toLong()) }
        val actions = ArrayList<QueuedAction>(); var actionsDown = false
        override suspend fun actions(token: String, rows: List<QueuedAction>): Answer<Long> { if (actionsDown) return Answer.Unreachable; actions += rows; return Answer.Ok(rows.size.toLong()) }
        fun deleted(id: String) = rows["$id/0"]?.list?.deleted == true
        fun name(id: String) = rows["$id/0"]?.list?.name
    }

    private class Memory : SyncStore {
        var token: String? = null; var state: SyncState? = null
        override suspend fun token() = token
        override suspend fun state() = state
        override suspend fun connect(token: String, state: SyncState): Boolean { this.token = token; this.state = state; return true }
        override suspend fun save(state: SyncState) { if (token != null) this.state = state }
        override suspend fun clear() { token = null; state = null }
    }
    private object NoHeard : HeardPort {
        override suspend fun since(afterMs: Long) = emptyList<Heard>()
        override suspend fun add(rows: List<Heard>) = Unit
    }

    private inner class Phone(server: FakeServer, name: String) {
        val db: Db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build().also { open += it }
        private var ids = 0
        val lists = Playlists(db, clock = { now }, newId = { "$name${++ids}" })
        val store = Memory()
        private val sync = HeardSync(server, store, NoHeard, lists, { db.play().listensSince(it) }, actions = object : Outbox<QueuedAction> {
            override suspend fun waiting() = db.play().actions()
            override suspend fun sent(rows: List<QueuedAction>) = db.play().dropActions(rows)
        }, misfits = object : Outbox<QueuedMisfit> {
            override suspend fun waiting() = db.play().misfits()
            override suspend fun sent(rows: List<QueuedMisfit>) = db.play().dropMisfits(rows)
        }) { now }
        /** A sync a minute and a bit later, so the once-a-minute rule never stands in the way. */
        suspend fun sync(): Outcome { now += 61_000; return if (store.token == null) sync.connect(token) else sync.run(9) }
        suspend fun names() = lists.all().first().map { it.name }
        suspend fun tracks(id: String) = lists.tracks(id).first().map { it.trackId }
    }
    private fun track(id: Long) = TrackRef(7, "a", 100, id, "Song $id", "Artist", 55, "Album")

    @Test fun tracksAddedOnTwoDevicesAreAllKept_andTheLastNameReceivedWins() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        val id = a.lists.create("List", listOf(track(1), track(2)))!!
        assertEquals(Outcome.Ok, a.sync()); assertEquals(Outcome.Ok, b.sync())
        assertEquals(listOf("List"), b.names()); assertEquals(listOf(1L, 2L), b.tracks(id))
        now += 1_000; a.lists.toggle(id, listOf(track(3)))
        now += 1_000; b.lists.rename(id, "Road trip"); b.lists.toggle(id, listOf(track(4)))
        a.sync(); b.sync(); a.sync()
        assertEquals(listOf("Road trip"), a.names()); assertEquals(listOf("Road trip"), b.names())
        assertEquals(setOf(1L, 2L, 3L, 4L), a.tracks(id).toSet()); assertEquals(setOf(1L, 2L, 3L, 4L), b.tracks(id).toSet())
        assertEquals("Road trip", s.name(id))
    }

    @Test fun aRemovedTrackStaysRemovedForADeviceThatNeverTouchedIt_andReturnsWhenAddedAgain() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        val id = a.lists.create("List", listOf(track(1), track(2)))!!
        a.sync(); b.sync()
        now += 1_000; a.lists.toggle(id, listOf(track(2)))
        a.sync(); b.sync()
        assertEquals(listOf(1L), b.tracks(id))
        now += 1_000; b.lists.toggle(id, listOf(track(2)))
        b.sync(); a.sync()
        assertEquals(listOf(1L, 2L), a.tracks(id)); assertEquals(1, a.lists.all().first().single().count.coerceAtMost(1))
    }

    @Test fun aDeletedPlaylistStaysDeleted_whateverAnOlderDeviceStillHolds() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        val id = a.lists.create("List", listOf(track(1)))!!
        a.sync(); b.sync()
        now += 1_000; a.lists.delete(id); a.sync()
        // The other phone has not heard of the delete: it renames the playlist and adds to it.
        now += 1_000; b.lists.rename(id, "Renamed on a stale phone"); b.lists.toggle(id, listOf(track(5)))
        assertEquals(Outcome.Ok, b.sync())
        assertTrue(s.deleted(id)); assertEquals(emptyList<String>(), b.names()); assertEquals(emptyList<Long>(), b.tracks(id))
        a.sync(); assertEquals(emptyList<String>(), a.names())
        // A playlist of the same name made afterwards is a new one, under a new id.
        val again = b.lists.create("List")!!
        b.sync(); a.sync()
        assertEquals(listOf("List"), a.names()); assertTrue(again != id)
    }

    @Test fun whatWasPulledIsNeverSentBack_andASyncWithNothingChangedSendsNothing() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        a.lists.create("List", listOf(track(1), track(2)))
        a.sync(); b.sync()
        assertEquals(listOf(1 to 2, 0 to 0), s.sent)
        a.sync(); b.sync(); b.sync()
        assertEquals(listOf(0 to 0, 0 to 0, 0 to 0), s.sent.drop(2))
    }

    @Test fun aLibraryLargerThanOneBodyGoesUpInSeveral_andAPagedAnswerIsReadToItsEnd() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        val id = a.lists.create("Big", (1L..2_500L).map(::track))!!
        a.sync()
        assertEquals(listOf(1 to 2_000, 0 to 500), s.sent)
        s.page = 1_000
        b.sync()
        assertEquals(2_500, b.tracks(id).size); assertEquals(listOf("Big"), b.names())
    }

    @Test fun anAnswerThatNeverEndsIsGivenUpOn_andNothingOfItIsWritten() = runTest {
        val s = FakeServer(); val a = Phone(s, "a"); val b = Phone(s, "b")
        a.lists.create("Big", (1L..2_000L).map(::track)); a.sync()
        val endless = object : Server by s {
            var calls = 0
            override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage> {
                calls++; val r = s.playlists(token, 0, lists, tracks) as Answer.Ok
                return Answer.Ok(r.value.copy(more = true))
            }
        }
        b.store.connect(token, SyncState(9))
        val sync = HeardSync(endless, b.store, NoHeard, b.lists) { now }
        assertEquals(Outcome.Unreachable, sync.run(9))
        assertEquals(25, endless.calls); assertEquals(emptyList<String>(), b.names()); assertEquals(0L, b.store.state!!.listSeq)
    }

    @Test fun aRowTheServerWouldRefuseIsLeftOut_andLongWordsAreCut() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        val id = a.lists.create("List", listOf(track(1)))!!
        a.db.playlists().putTracks(listOf(PlaylistTrack(id, 2, 7, "x", 100, "Song", "Artist", "Album", 0, 1, 5, changedAt = now)))
        a.sync()
        assertEquals(listOf(1 to 1), s.sent)
        val body = Json.parseToJsonElement(Wire.playlistsBody(0, emptyList(), listOf(PlaylistTrack(id, 3, 7, "a", 100, "t".repeat(300), "a".repeat(300), "b".repeat(300), 0, 0, 5)))).jsonObject
        val t = (body["tracks"] as kotlinx.serialization.json.JsonArray)[0].jsonObject
        assertEquals(listOf(200, 200, 200), listOf("title", "artist", "album").map { (t[it] as kotlinx.serialization.json.JsonPrimitive).content.length })
    }

    @Test fun thePlaysGoUpOnce_andAPlayDatedAheadOfNowIsLeftOut() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        a.db.play().listen(Listen("t5", now - 5_000, 42, "ended")); a.db.play().listen(Listen("t6", now + 3 * 86_400_000L, 7, "skipped"))
        assertEquals(Outcome.Ok, a.sync())
        assertEquals(listOf(Listen("t5", 1_800_000_000_000L - 5_000, 42, "ended")), s.plays)
        a.sync(); assertEquals(1, s.playCalls)                                         // nothing newer: nothing sent
        a.db.play().listen(Listen("t7", now, 9, "skipped"))
        a.sync(); assertEquals(setOf("t5", "t7"), s.plays.map { it.key }.toSet())
    }

    /** After the update that added device, album and length, the whole log goes up once, so the server fills them on the plays it holds; then only what is new. */
    @Test fun theWholeLogGoesUpOnceAfterTheUpdate() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        a.store.connect(token, SyncState(9, listenAt = now - 1_000))                    // a phone synced before the update
        a.db.play().listen(Listen("t5", now - 5 * 86_400_000L, 42, "ended")); a.db.play().listen(Listen("t6", now - 2_000, 7, "skipped"))
        assertEquals(Outcome.Ok, a.sync())
        assertEquals(setOf("t5", "t6"), s.plays.map { it.key }.toSet()); assertTrue(a.store.state!!.listensResent)
        a.sync(); assertEquals(1, s.playCalls)
    }

    /** A heart on the phone goes to the server's action log, and is kept here until the server took it. */
    @Test fun aWishlistAddGoesUpAndIsKeptUntilTheServerTookIt() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        val at = now - 1_000
        a.db.play().queueAction(QueuedAction("a10", "wishlist", at))
        s.actionsDown = true
        assertEquals(Outcome.Unreachable, a.sync())
        assertEquals(1, a.db.play().actions().size)
        s.actionsDown = false
        assertEquals(Outcome.Ok, a.sync())
        assertEquals(listOf(QueuedAction("a10", "wishlist", at)), s.actions)
        assertEquals(0, a.db.play().actions().size)
        assertEquals(Json.parseToJsonElement("""{"rows":[["a10","wishlist",5,"phone"]]}"""), Json.parseToJsonElement(Wire.actionsBody(listOf(QueuedAction("a10", "wishlist", 5)))))
    }

    /** 034 AC-7: what does not belong in a radio waits here until the server took it; one it would refuse never holds the rest back. */
    @Test fun aMisfitGoesUpAndIsKeptUntilTheServerTookIt() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        val one = QueuedMisfit(0, "UK bass", "a10", 5, now - 1_000, "this is trance")
        a.db.play().queueMisfit(one); a.db.play().queueMisfit(one.copy(scene = 2, name = ""))
        s.misfitsDown = true
        assertEquals(Outcome.Unreachable, a.sync()); assertEquals(2, a.db.play().misfits().size)
        s.misfitsDown = false
        assertEquals(Outcome.Ok, a.sync())
        assertEquals(listOf(one), s.misfits); assertEquals(listOf(2L), a.db.play().misfits().map { it.scene })
        val fx = Json.parseToJsonElement(File("../../tests/fixtures/phone-wire.json").readText()).jsonObject
        val rows = listOf(QueuedMisfit(0, "UK bass", "a100", 5, 1_799_999_990_000L, "this is trance"), QueuedMisfit(41, "Dub techno", "t7", 7, 1_799_999_991_000L))
        assertEquals(fx["misfits"]!!.jsonObject["body"], Json.parseToJsonElement(Wire.misfitsBody(rows)))
        assertTrue(rows.all { Wire.sendable(it, 1_800_000_000_000L) })
        assertEquals(listOf("this is trance", null, 300), listOf(Wire.reason("  this is\ntrance "), Wire.reason(" \n "), Wire.reason("y".repeat(400))!!.length))
        for (bad in listOf(one.copy(scene = -1), one.copy(name = "x".repeat(201)), one.copy(key = "b1"), one.copy(reason = ""), one.copy(reason = "y".repeat(301)), one.copy(at = now + 86_400_000))) assertTrue("$bad", !Wire.sendable(bad, now))
    }

    @Test fun aFailureInOnePartCostsNothingAlreadySaved() = runTest {
        val s = FakeServer(); val a = Phone(s, "a")
        a.lists.create("List", listOf(track(1))); a.db.play().listen(Listen("t5", now, 42, "ended"))
        s.playsDown = true
        assertEquals(Outcome.Unreachable, a.sync())
        val kept = a.store.state!!
        assertEquals(SyncState.UNREACHABLE, kept.error); assertTrue(kept.listSeq > 0); assertEquals(0L, kept.listenAt)
        s.playsDown = false
        assertEquals(Outcome.Ok, a.sync())
        assertEquals(listOf(1 to 1, 0 to 0), s.sent); assertEquals(1, s.plays.size); assertNull(a.store.state!!.error)
        s.listsDown = true; a.db.play().listen(Listen("t9", now, 4, "ended"))
        assertEquals(Outcome.Unreachable, a.sync()); assertEquals(2, s.plays.size)        // 021: a part that fails holds back no part after it
    }

    @Test fun theBodiesAndTheAnswerAreTheSharedFixtures() {
        val fx = Json.parseToJsonElement(File("../../tests/fixtures/phone-wire.json").readText()).jsonObject
        val lists = listOf(Playlist("p1", "Road trip", 100, 0, 300, 0), Playlist("p2", "Gone", 110, 0, 110, null, deleted = true))
        val tracks = listOf(
            PlaylistTrack("p1", 5, 7, "a", 100, "Song 5", "Artist", "Album", 55, 0, 300),
            PlaylistTrack("p1", 6, 7, "t", 6, "Song 6", "Artist", "", 0, 1, 200, removed = true),
        )
        val wire = fx["playlists"]!!.jsonObject
        assertEquals(wire["body"], Json.parseToJsonElement(Wire.playlistsBody(0, lists, tracks)))
        assertEquals(PlaylistPage(4, lists, tracks, false), Wire.playlistPage(wire["answer"].toString()))
        val plays = listOf(Listen("t5", 1_799_999_990_000L, 42, "ended", "feed", "a100", 215), Listen("t6", 1_799_999_995_000L, 7, "skipped"))
        assertEquals(fx["listens"]!!.jsonObject["body"], Json.parseToJsonElement(Wire.listensBody(plays)))
        // 036: a play with its start's word is a ninth element, and none without one; the picks ask and answer are the server's (tests/fixtures/phone-wire.json).
        val withWord = Listen("t8", 1_799_999_997_000L, 30, "ended", "feed", "a102", 215, how = "fit")
        assertEquals(fx["listensWithWord"]!!.jsonObject["body"], Json.parseToJsonElement(Wire.listensBody(listOf(withWord))))
        val picks = fx["picks"]!!.jsonObject
        assertEquals(picks["body"], Json.parseToJsonElement(Wire.picksBody(listOf("a100", "a101", "a102"), dev.bandpass.feed.PickAsk("like", listOf("a100", "t7")))!!))
        assertEquals(dev.bandpass.sync.PickPage(1_799_999_990, mapOf("a100" to 5L, "a101" to 12L)), Wire.picksPage(picks["answer"].toString(), setOf("a100", "a101", "a102")))
        // 021: a play with its list's code, as the server's own test takes it; a code the server would refuse keeps the play out of the body.
        val fromList = Listen("t7", 1_799_999_996_000L, 30, "ended", dev.bandpass.play.Origins.FOR_YOU, "a101")
        assertEquals(fx["listensFromList"]!!.jsonObject["body"], Json.parseToJsonElement(Wire.listensBody(listOf(fromList))))
        assertTrue(Wire.sendable(fromList, 1_800_000_000_000L)); assertTrue(Wire.sendable(plays[0], 1_800_000_000_000L))
        for (bad in listOf("Not A Code", "local@", "x".repeat(17), "")) assertTrue(bad, !Wire.sendable(fromList.copy(origin = bad), 1_800_000_000_000L))
        // The album and the length as the server takes them (server/state.mjs listensAdd).
        for (bad in listOf("t5", "a", "a12345678901234567", "")) assertTrue(bad, !Wire.sendable(fromList.copy(album = bad), 1_800_000_000_000L))
        for (bad in listOf(-1, 86_401)) assertTrue("$bad", !Wire.sendable(fromList.copy(duration = bad), 1_800_000_000_000L))
        assertTrue(Wire.sendable(fromList.copy(duration = 0), 1_800_000_000_000L))
        assertTrue(lists.all(Wire::sendable) && tracks.all(Wire::sendable) && plays.all { Wire.sendable(it, now) })
    }

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        val list = """{"id":"p1","name":"A","createdAt":1,"lastAddedAt":1,"rank":null,"deleted":false}"""
        val track = """{"playlistId":"p1","trackId":5,"bandId":7,"type":"a","tralbumId":1,"title":"","artist":"","album":"","artId":0,"position":0,"addedAt":1,"removed":false}"""
        fun page(lists: String, tracks: String = "") = Wire.playlistPage("""{"seq":1,"more":false,"playlists":[$lists],"tracks":[$tracks]}""")
        assertEquals(1, page(list, track)!!.tracks.size)
        assertNull(page(list.replace("\"p1\"", "\"p 1\"")))
        assertNull(page(list.replace("\"A\"", "\"\"")))
        assertNull(page(list.replace("\"A\"", "\"${"x".repeat(201)}\"")))
        assertNull(page(list.replace("false", "\"false\"")))
        assertNull(page(list.replace("null", "\"0\"")))
        assertNull(page(list, track.replace("\"a\"", "\"x\"")))
        assertNull(page(list, track.replace("\"trackId\":5", "\"trackId\":0")))
        assertNull(page(list, track.replace("\"title\":\"\"", "\"title\":5")))
        assertNull(Wire.playlistPage("""{"seq":1,"more":false,"playlists":[]}"""))
        assertNull(Wire.playlistPage("not json"))
        assertEquals(2L, Wire.stored("""{"stored":2}""")); assertNull(Wire.stored("""{"stored":"2"}"""))
    }
}
