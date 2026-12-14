package dev.bandpass.play

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import dev.bandpass.data.Db
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-26: optimistic, pending at half strength until Bandcamp answers, reverts on failure; one state everywhere. */
@RunWith(RobolectricTestRunner::class)
class HeartsTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()
    private val item = Hearts.Item(key = "t5", type = "t", id = 5, bandId = 7)

    @Test fun pendingThenSettled() = runTest {
        val gate = CompletableDeferred<Unit>()
        val call: Call = { gate.await(); Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        val job = async { hearts.toggle(call, item) }
        assertEquals(Hearts.State.Pending(on = true), hearts.state("t5").first { it is Hearts.State.Pending })
        gate.complete(Unit); job.await()
        assertEquals(Hearts.State.On, hearts.state("t5").first { it !is Hearts.State.Pending })
    }

    // The person, 2026-11-03: hearts failed after a fresh start, because only a refresh had learned who they are.
    @Test fun aPressLearnsWhoThePersonIsThroughItsOwnCall() = runTest {
        var asked: Call? = null
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }
        Hearts(db, fanId = { c -> asked = c; Got.Ok(1L) }).toggle(call, item)
        assertEquals(call, asked)
    }

    /** The audit, 2026-12-14: a press cancelled mid-call (the screen recreated) left the heart "updating" for good and deaf to presses. */
    @Test fun aCancelledPressLeavesTheHeartFree() = runTest {
        val never = CompletableDeferred<Unit>()
        var sent = 0
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        val job = async { hearts.toggle({ sent++; never.await(); Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }, item) }
        hearts.state("t5").first { it is Hearts.State.Pending }
        job.cancel(); job.join()
        assertEquals(Hearts.State.Off, hearts.state("t5").first())
        hearts.toggle({ sent++; Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }, item)
        assertEquals(2, sent)
    }

    /** Not knowing who the person is says why: no connection, not "logged out". */
    @Test fun aPressThatCannotLearnWhoSaysWhy() = runTest {
        assertEquals(Got.Fail(Failure.Network), Hearts(db, fanId = { Got.Fail(Failure.Network) }).toggle({ error("no call") }, item))
    }

    @Test fun twoPressesAtOnceMakeOneCall() = runTest {
        val gate = CompletableDeferred<Unit>()
        var sent = 0
        val call: Call = { sent++; gate.await(); Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        val a = async(kotlinx.coroutines.Dispatchers.Default) { hearts.toggle(call, item) }
        val b = async(kotlinx.coroutines.Dispatchers.Default) { hearts.toggle(call, item) }
        // Both presses land while the first is in flight: one returns at once, seeing it pending (the gate opening first made this flaky).
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { while (!a.isCompleted && !b.isCompleted) kotlinx.coroutines.delay(1) }
        gate.complete(Unit); a.await(); b.await()
        assertEquals(1, sent)
    }

    /** The shared contract: an add to the wishlist is queued for the server's action log; a removal and a failure are not. */
    @Test fun anAddIsQueuedForTheServer() = runTest {
        var ok = true
        val call: Call = { if (ok) Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) else Got.Fail(Failure.Network) }
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        hearts.toggle(call, item)
        assertEquals(listOf("t5" to "wishlist"), db.play().actions().map { it.key to it.kind })
        hearts.toggle(call, item)
        assertEquals(1, db.play().actions().size)
        ok = false; hearts.toggle(call, item.copy(key = "a6", type = "a", id = 6))
        assertEquals(1, db.play().actions().size)
    }

    @Test fun aFailureRevertsAndSaysSo() = runTest {
        val call: Call = { Got.Fail(Failure.Network) }
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        val r = hearts.toggle(call, item)
        assertTrue(r is Got.Fail)
        assertEquals(Hearts.State.Off, hearts.state("t5").first())
    }

    @Test fun pressingAgainRemoves() = runTest {
        val sent = mutableListOf<String>()
        val call: Call = { sent += it.path; Got.Ok(Reply(0, 200, "application/json", body = """{"ok":true}""")) }
        val hearts = Hearts(db, fanId = { Got.Ok(1L) })
        hearts.toggle(call, item); hearts.toggle(call, item)
        assertEquals(listOf("/collect_item_cb", "/uncollect_item_cb"), sent)
        assertEquals(Hearts.State.Off, hearts.state("t5").first())
    }
}
