package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Following (feature spec item 8, AC-14): read on open, Name and follow order need no call, Most recent release is slow. */
@RunWith(RobolectricTestRunner::class)
class FollowingTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private var now = 1_790_000_000_000L
    private val bands = (1..150L).map { it to "Band $it" }
    private var calls = 0
    private val call: Call = { r ->
        calls++
        val token = r.json!!["older_than_token"].toString().trim('"')
        val from = if (token.contains("::")) 0 else token.substringAfter(':').toInt()
        val page = bands.drop(from).take(100)
        val more = from + page.size < bands.size
        val rows = page.mapIndexed { i, (id, name) -> """{"band_id":$id,"name":"$name","image_id":$id,"date_followed":"05 Sep 2026 23:20:25 GMT","token":"1:${from + i + 1}"}""" }
        Got.Ok(Reply(0, 200, "application/json", body = """{"followeers":[${rows.joinToString(",")}],"more_available":$more,"last_token":"1:${from + page.size}"}"""))
    }
    private val store = FollowingStore(db, clock = { now })

    @Test fun theWholeListIsReadInFollowOrderAndKeptForADay() = runTest {
        assertEquals(null, store.read(call, fanId = 1))
        assertEquals(2, calls)
        val held = db.following().all()
        assertEquals(150, held.size)
        assertEquals((1..150L).toList(), held.map { it.bandId })
        now += 3_600_000
        store.read(call, fanId = 1)
        assertEquals(2, calls)
    }

    @Test fun nameAndFollowOrderNeedNoCallMostRecentReleaseNeedsTheBandsNotHeld() = runTest {
        store.read(call, fanId = 1)
        val held = db.following().all()
        assertTrue(FollowingStore.missing(held, FollowOrder.Name, emptySet()).isEmpty())
        assertTrue(FollowingStore.missing(held, FollowOrder.Followed, emptySet()).isEmpty())
        assertEquals(149, FollowingStore.missing(held, FollowOrder.Release, setOf(1L)).size)
    }

    @Test fun ordersRunBothWaysWithUnknownReleasesLast() {
        val held = listOf(FollowedBandRow(1, "beta", 0, 10, 0), FollowedBandRow(2, "Alpha", 0, 20, 1), FollowedBandRow(3, "gamma", 0, 30, 2))
        assertEquals(listOf(2L, 1L, 3L), FollowingStore.order(held, FollowOrder.Name, false, emptyMap()).map { it.bandId })
        assertEquals(listOf(3L, 1L, 2L), FollowingStore.order(held, FollowOrder.Name, true, emptyMap()).map { it.bandId })
        assertEquals(listOf(1L, 2L, 3L), FollowingStore.order(held, FollowOrder.Followed, false, emptyMap()).map { it.bandId })
        val newest = mapOf(1L to 100L, 3L to 300L)
        assertEquals(listOf(3L, 1L, 2L), FollowingStore.order(held, FollowOrder.Release, false, newest).map { it.bandId })
        assertEquals(listOf(1L, 3L, 2L), FollowingStore.order(held, FollowOrder.Release, true, newest).map { it.bandId })
    }

    @Test fun aStoppedReadKeepsTheListHeldBefore() = runTest {
        store.read(call, fanId = 1)
        now += 2 * 86_400_000L
        var n = 0
        val stopping: Call = { r -> if (++n == 2) throw kotlinx.coroutines.CancellationException("Stop") else call(r) }
        runCatching { store.read(stopping, fanId = 1) }
        assertEquals(150, db.following().all().size)
    }

    @Test fun pagingFollowsTheLastRowsOwnTokenNotLastToken() = runTest {
        // last_token points at the twentieth row, as 013 found on the same endpoint family (host-page review).
        val lying: Call = { r ->
            val body = (call(r) as Got.Ok).value.body
            Got.Ok(Reply(0, 200, "application/json", body = body.replace(Regex("\"last_token\":\"1:(\\d+)\""), "\"last_token\":\"1:20\"")))
        }
        assertEquals(null, store.read(lying, fanId = 1))
        assertEquals(150, db.following().all().size)
        assertEquals(2, calls)
    }
}
