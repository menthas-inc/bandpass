package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.Rankable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Slow orders (feature spec item 11, AC-17): read only on choosing the order, 800 a press, kept, known first. */
@RunWith(RobolectricTestRunner::class)
class SlowOrderTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private data class I(override val key: String, override val supporters: Int = -1) : Rankable {
        override val type get() = key.take(1)
        override val albumId get() = 0L
        override val purchasable get() = true
    }
    private val asked = mutableListOf<String>()
    private val call: Call = { r -> asked += r.path; Got.Ok(Reply(0, 200, "application/json", body = """{"thumbs":[{"fan_id":11}],"more_thumbs_available":false}""")) }

    // The person, 2026-11-19: the cover's back counts the buyers; a held list answers, else one read kept for the orders too.
    @Test fun oneItemsBuyersAreReadOnceAndKept() = runTest {
        db.cache().putBuyers(BuyersRow("a2", "", complete = false, fetchedAt = 0)) // a 404 before: not asked again
        assertEquals(listOf(11L), SlowOrder.buyersOf(call, db, "a", 1)?.fanIds)
        assertEquals(listOf(11L), SlowOrder.buyersOf(call, db, "a", 1)?.fanIds)
        assertEquals(null, SlowOrder.buyersOf(call, db, "a", 2))
        assertEquals(1, asked.size)
    }

    @Test fun anOrderThatNeedsNoCallMakesNone() {
        val items = listOf(I("a1", supporters = 3), I("a2", supporters = 0))
        assertTrue(SlowOrder.missing(items, ListOrder.Position, emptySet()).isEmpty())
        assertTrue(SlowOrder.missing(items, ListOrder.Supporters, emptySet()).isEmpty()) // the list carries the count
        assertEquals(2, SlowOrder.missing(items, ListOrder.Following, emptySet()).size)
        assertEquals(listOf("a2"), SlowOrder.missing(items, ListOrder.Following, setOf("a1")).map { it.key })
    }

    @Test fun eightHundredAndOneMissingReadsEightHundredAndSaysOneIsLeft() = runTest {
        val items = (1..801).map { I("a$it") }
        val seen = mutableListOf<Int>()
        val r = SlowOrder.read(call, db, SlowOrder.missing(items, ListOrder.Following, emptySet())) { seen += it }
        assertEquals(null, r.failure)
        assertEquals(1, r.left)
        assertEquals(800, asked.size)
        assertEquals(800, seen.last())
        assertEquals(800, db.cache().buyers(items.map { it.key }).size)
    }

    @Test fun stopKeepsWhatWasRead() = runTest {
        val items = (1..10).map { I("t$it") }
        var n = 0
        val stopping: Call = { r -> if (++n == 4) throw CancellationException("Stop") else call(r) }
        runCatching { SlowOrder.read(stopping, db, items) {} }
        assertEquals(3, db.cache().buyers(items.map { it.key }).size)
    }

    @Test fun aRefusalStopsTheRead() = runTest {
        val r = SlowOrder.read({ Got.Fail(Failure.RateLimited) }, db, listOf(I("a1"), I("a2"))) {}
        assertEquals(Failure.RateLimited, r.failure)
    }

    @Test fun anItemThatAnswers404IsNotAskedAgainAndIsNoCountOfZero() = runTest {
        val gone: Call = { Got.Ok(Reply(0, 404, "application/json", body = "{}")) }
        SlowOrder.read(gone, db, listOf(I("a1"))) {}
        val rows = db.cache().buyers(listOf("a1"))
        assertEquals(1, rows.size)
        assertTrue(SlowOrder.missing(listOf(I("a1")), ListOrder.Following, rows.map { it.key }.toSet()).isEmpty())
        assertEquals(emptyMap<String, List<Long>>(), SlowOrder.known(rows))
    }

    @Test fun aKeyThatIsNotAnItemIsSkippedNotACrash() = runTest {
        val r = SlowOrder.read(call, db, listOf(I("x"), I("a2"))) {}
        assertEquals(null, r.failure)
        assertEquals(1, asked.size)
    }
}
