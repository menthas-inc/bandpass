package dev.bandpass.sync

import dev.bandpass.data.Heard
import java.io.File
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 006 slice B on the phone (AC-9 to AC-17, AC-19): the heard record synced as a union, and nothing sent without a token. */
class HeardSyncTest {
    private val token = "bp_" + "a".repeat(43)
    private var now = 1_800_000_000_000L

    /** The server's heard store for one fan, as server/state.mjs keeps it: a mark once with its first time, in arrival order. */
    private inner class FakeServer(val fanId: Long = 9) : Server {
        val rows = ArrayList<Heard>(); var calls = 0; var mode = "ok"; var good = token; var page = Wire.MAX_MARKS; var failOn = 0
        override suspend fun me(token: String): Answer<Long> { calls++; return if (mode == "down") Answer.Unreachable else if (token != good) Answer.Refused else Answer.Ok(fanId) }
        override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage> {
            calls++
            if (mode == "down" || calls == failOn) return Answer.Unreachable
            if (token != good) return Answer.Refused
            for (m in add) if (rows.none { it.key == m.key }) rows += m
            val after = rows.drop(since.toInt()); val out = after.take(page); val sent = add.map { it.key }.toSet()
            return Answer.Ok(HeardPage(since + out.size, out.filter { it.key !in sent }, after.size > page))
        }
        override suspend fun playlists(token: String, since: Long, lists: List<dev.bandpass.data.Playlist>, tracks: List<dev.bandpass.data.PlaylistTrack>): Answer<PlaylistPage> = error("no playlist port here")
        override suspend fun listens(token: String, rows: List<dev.bandpass.data.Listen>): Answer<Long> = error("no listen port here")
    }
    private class Device : SyncStore, HeardPort {
        var token: String? = null; var state: SyncState? = null; val heard = LinkedHashMap<String, Long>(); var keeps = true
        /** The last standing handed to save, token or not, and how many times. */
        var saved: SyncState? = null; var saves = 0
        override suspend fun token() = token
        override suspend fun state() = state
        override suspend fun connect(token: String, state: SyncState): Boolean { if (!keeps) return false; this.token = token; this.state = state; return true }
        override suspend fun save(state: SyncState) { saved = state; saves++; if (token != null) this.state = state }
        override suspend fun clear() { token = null; state = null }
        override suspend fun since(afterMs: Long) = heard.filter { it.value > afterMs }.map { Heard(it.key, it.value) }
        override suspend fun add(rows: List<Heard>) { for (r in rows) heard.putIfAbsent(r.key, r.at) }
    }
    private fun sync(s: Server?, d: Device) = HeardSync(s, d, d) { now }

    @Test fun theSharedFixture_everyValidMarkIsAMark_everyInvalidOneIsNot() {
        val fx = Json.parseToJsonElement(File("../../tests/fixtures/heard-pairs.json").readText()).jsonObject
        val valid = fx["valid"]!!.jsonArray.map { Wire.mark(it) }
        assertTrue(valid.all { it != null })
        assertEquals(fx["valid"]!!.jsonArray, Json.parseToJsonElement(Wire.heardBody(0, valid.filterNotNull())).jsonObject["add"])
        for (bad in fx["invalid"]!!.jsonArray) assertNull(bad.toString(), Wire.mark(bad))
    }

    @Test fun aRequestBodyIsItsNamedFieldsAndNothingElse() {
        val body = Wire.heardBody(7, listOf(Heard("a1", 5), Heard("t22", 6)))
        assertEquals("""{"since":7,"add":[["a1",5],["t22",6]]}""", body)
    }

    @Test fun withNoTokenOrNoServerNothingIsSent() = runTest {
        val s = FakeServer(); val d = Device().apply { heard["a1"] = now }
        assertEquals(Outcome.None, sync(s, d).run(9))
        d.token = token; d.state = SyncState(9)
        assertEquals(Outcome.None, sync(null, d).run(9))
        assertEquals(Outcome.Unreachable, sync(null, d).connect(token))
        assertEquals(0, s.calls)
    }

    @Test fun twoDevicesThatMarkedThingsWhileApartEndWithTheUnion() = runTest {
        val s = FakeServer(); val phone = Device().apply { heard["a1"] = now - 500 }; val laptop = Device().apply { heard["t2"] = now - 400; heard["a1"] = now - 100 }
        assertEquals(Outcome.Ok, sync(s, phone).connect(token))
        assertEquals(Outcome.Ok, sync(s, laptop).connect(token))
        now += 120_000
        assertEquals(Outcome.Ok, sync(s, phone).run(9))
        assertEquals(setOf("a1", "t2"), phone.heard.keys); assertEquals(setOf("a1", "t2"), laptop.heard.keys)
        assertEquals(now - 120_000 - 500, s.rows.first { it.key == "a1" }.at)            // the first time is the one kept
        assertEquals(SyncState(9, 2, now, now), phone.state)
    }

    @Test fun onlyWhatWasMarkedSinceTheLastPushIsSent_andWhatWasPulledIsNeverSentBack() = runTest {
        val s = FakeServer(); val d = Device(); val sync = sync(s, d); sync.connect(token)
        s.rows += Heard("a50", 50_000)
        now += 120_000; d.heard["a2"] = now - 2_000
        assertEquals(Outcome.Ok, sync.run(9))
        assertEquals(listOf("a50", "a2"), s.rows.map { it.key }); assertEquals(setOf("a2", "a50"), d.heard.keys)
        val before = s.rows.size; now += 120_000
        sync.run(9); assertEquals(before, s.rows.size)
    }

    @Test fun aSyncThatFailsPartWayWritesNothingItPulled() = runTest {
        val s = FakeServer().apply { rows += Heard("a900", 9_000); page = 1 }; val d = Device()
        d.token = token; d.state = SyncState(9); d.heard["t1"] = now
        s.failOn = 2
        assertEquals(Outcome.Unreachable, sync(s, d).run(9))
        assertEquals(setOf("t1"), d.heard.keys); assertEquals(SyncState(9, error = SyncState.UNREACHABLE), d.state)
        s.failOn = 0; now += 120_000
        assertEquals(Outcome.Ok, sync(s, d).run(9))
        assertEquals(setOf("t1", "a900"), d.heard.keys); assertNull(d.state!!.error)
    }

    @Test fun aRefusedTokenIsNotKept_andAReplacedOneGoesQuietUntilTheAppNextStarts() = runTest {
        val s = FakeServer(); val d = Device()
        s.good = "bp_" + "b".repeat(43)
        assertEquals(Outcome.Refused, sync(s, d).connect(token)); assertEquals(Outcome.Refused, sync(s, d).connect("hello"))
        assertNull(d.token); assertEquals(1, s.calls)                                      // the malformed one never left
        s.good = token; val sync = sync(s, d); sync.connect(token)
        s.good = "bp_" + "c".repeat(43); now += 120_000; d.heard["a1"] = now
        assertEquals(Outcome.Refused, sync.run(9)); assertEquals(SyncState.REFUSED, d.state!!.error)
        val n = s.calls; now += 120_000
        assertEquals(Outcome.Quiet, sync.run(9)); assertEquals(n, s.calls)
        assertEquals(Outcome.Refused, sync(s, d).run(9))                                   // a new process tries once more
        assertTrue("a1" in d.heard)
    }

    @Test fun aTokenForAnotherAccountPushesAndPullsNothing() = runTest {
        val s = FakeServer(9); val d = Device(); val sync = sync(s, d); sync.connect(token)
        val n = s.calls; now += 120_000; d.heard["a1"] = now
        assertEquals(Outcome.OtherAccount, sync.run(4)); assertEquals(n, s.calls)
        assertEquals(SyncState.OTHER, d.state!!.error)
        now += 61_000
        assertEquals(Outcome.Ok, sync.run(9)); assertNull(d.state!!.error)
    }

    @Test fun atMostOneSyncAMinute_andDisconnectKeepsEveryMark() = runTest {
        val s = FakeServer(); val d = Device().apply { heard["a1"] = now }; val sync = sync(s, d); sync.connect(token)
        val n = s.calls
        assertEquals(Outcome.None, sync.run(9)); assertEquals(n, s.calls)
        now += 61_000
        assertEquals(Outcome.Ok, sync.run(9)); assertEquals(n + 1, s.calls)
        sync.disconnect()
        assertNull(d.token); assertNull(d.state); assertEquals(setOf("a1"), d.heard.keys)
        now += 61_000; assertEquals(Outcome.None, sync.run(9)); assertEquals(n + 1, s.calls)
    }

    @Test fun aTokenThatCanNoLongerBeOpenedAsksForANewOne() = runTest {
        // The Keystore's key is gone (a restore, cleared credentials): the standing is there, the token is not.
        val s = FakeServer(); val d = Device(); d.state = SyncState(9, 3, 5, 6)
        val sync = sync(s, d)
        assertEquals(Outcome.Refused, sync.run(9))
        assertEquals(0, s.calls)
        assertEquals(SyncState.REFUSED, d.saved!!.error)                                  // so the admin screen shows the field again
    }

    @Test fun aPageForAnotherAccountIsCheckedOnceAMinuteLikeEverythingElse() = runTest {
        val s = FakeServer(9); val d = Device(); val sync = sync(s, d); sync.connect(token)
        now += 120_000
        assertEquals(Outcome.OtherAccount, sync.run(4)); val writes = d.saves
        assertEquals(Outcome.None, sync.run(4)); assertEquals(writes, d.saves)
    }

    @Test fun aTokenThePhoneCannotKeepIsNotConnected() = runTest {
        val s = FakeServer(); val d = Device().apply { keeps = false }
        assertEquals(Outcome.Unreachable, sync(s, d).connect(token)); assertNull(d.state)
    }

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        assertNull(Wire.heardPage("""{"seq":"x","add":[],"more":false}""", now))
        assertNull(Wire.heardPage("""{"seq":1,"add":[["<b>",5]],"more":false}""", now))
        assertNull(Wire.heardPage("""{"seq":1,"add":[["a1",${now + 2 * 86_400_000L}]],"more":false}""", now))
        assertNull(Wire.heardPage("not json", now))
        assertEquals(HeardPage(3, listOf(Heard("a1", 5)), true), Wire.heardPage("""{"seq":3,"add":[["a1",5]],"more":true}""", now))
        assertEquals(42L, Wire.fan("""{"fanId":42}""")); assertNull(Wire.fan("""{"fanId":"42"}""")); assertNull(Wire.fan("{}"))
    }

    @Test fun theStatusLineSaysWhatTheExtensionSays() {
        val base = SyncState(9, 3, 0, 0)
        assertEquals("Not connected", HeardSync.statusLine(null, 0, 1_000))
        assertEquals("First sync running", HeardSync.statusLine(base, 0, 1_000))
        assertEquals("Synced just now", HeardSync.statusLine(base.copy(syncedAt = 1_000), 0, 31_000))
        assertEquals("Synced 2 min ago", HeardSync.statusLine(base.copy(syncedAt = 1_000), 0, 1_000 + 2 * 60_000))
        assertEquals("Synced 3 h ago", HeardSync.statusLine(base.copy(syncedAt = 1_000), 0, 1_000 + 3 * 3_600_000))
        assertEquals("3 changes waiting. Cannot reach the server.", HeardSync.statusLine(base.copy(error = SyncState.UNREACHABLE), 3, 5_000))
        assertEquals("1 change waiting. Cannot reach the server.", HeardSync.statusLine(base.copy(error = SyncState.UNREACHABLE), 1, 5_000))
        assertEquals("Cannot reach the server.", HeardSync.statusLine(base.copy(error = SyncState.UNREACHABLE), 0, 5_000))
        assertEquals("Not connected. That token no longer works.", HeardSync.statusLine(base.copy(error = SyncState.REFUSED), 0, 5_000))
        assertEquals("This token belongs to another Bandcamp account.", HeardSync.statusLine(base.copy(error = SyncState.OTHER), 0, 5_000))
        assertFalse(HeardSync.statusLine(base, 0, 1).contains("—"))
    }
}
