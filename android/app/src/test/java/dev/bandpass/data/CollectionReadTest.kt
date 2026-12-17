package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Collections
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Owned and Wishlist (feature spec item 10, AC-16): read on open, a hundred a call, whole the first time, then newest back. */
@RunWith(RobolectricTestRunner::class)
class CollectionReadTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private var now = 1_790_000_000_000L
    /** Bandcamp's list, newest first: item ids. */
    private var server = (1..250L).map { 10_000 - it }.toMutableList()
    private val cursors = mutableListOf<String>()
    private fun row(id: Long) = """{"tralbum_id":$id,"tralbum_type":"a","band_id":7,"item_title":"x","band_name":"y","is_private":false,"also_collected_count":${id % 5},"token":"${1_700_000_000 + id}:$id:a::"}"""
    private val call: Call = { r ->
        val cursor = r.json!!["older_than_token"].toString().trim('"')
        cursors += cursor
        // A cursor is "<seconds>:<id>:a::"; the first, from the clock, has no id.
        val after = cursor.split(':')[1].toLongOrNull()
        val page = server.dropWhile { after != null && it != after }.drop(if (after != null) 1 else 0).take(100)
        val more = server.indexOf(page.lastOrNull() ?: -1) < server.size - 1 && page.isNotEmpty()
        Got.Ok(Reply(0, 200, "application/json", body = """{"items":[${page.joinToString(",") { row(it) }}],"more_available":$more,"last_token":null}"""))
    }
    private val store = CollectionStore(db, clock = { now })
    private suspend fun keys() = db.collection().list("wishlist").map { it.key }

    @Test fun theFirstReadTakesTheWholeListWithProgressAndMarksItComplete() = runTest {
        val seen = mutableListOf<Int>()
        assertEquals(null, store.read(call, Collections.Kind.Wishlist, fanId = 1) { seen += it })
        assertEquals(3, cursors.size)
        assertEquals(listOf(100, 200, 250), seen)
        assertEquals(server.map { "a$it" }, keys())
        assertTrue(db.collection().read("wishlist")!!.complete)
    }

    @Test fun aSecondOpenWithTwoNewItemsMakesOneCallAndPutsThemFirst() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        cursors.clear()
        server.addAll(0, listOf(20_002L, 20_001L))
        now += 60_000
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        assertEquals(1, cursors.size)
        assertEquals(listOf("a20002", "a20001", "a9999"), keys().take(3))
        assertEquals(252, keys().size)
    }

    @Test fun stopKeepsWhatLandedAndTheNextOpenReadsOnFromWhereItStopped() = runTest {
        var pages = 0
        val stopping: Call = { r -> if (++pages == 2) throw CancellationException("Stop") else call(r) }
        runCatching { store.read(stopping, Collections.Kind.Wishlist, fanId = 1) }
        assertEquals(100, keys().size)
        assertEquals(false, db.collection().read("wishlist")?.complete ?: false)
        cursors.clear()
        now += 60_000
        val seen = mutableListOf<Int>()
        store.read(call, Collections.Kind.Wishlist, fanId = 1) { seen += it }
        // Pages two and three, then one newest-first call for what arrived meanwhile; page one is not read again (Nima, 2026-12-14).
        assertEquals(3, cursors.size)
        assertEquals("${1_700_000_000 + 9_900}:9900:a::", cursors.first())
        assertEquals(listOf(200, 250), seen)
        assertEquals(server.map { "a$it" }, keys())
        assertTrue(db.collection().read("wishlist")!!.complete)
    }

    @Test fun aResumedReadDropsWhatLeftTheListButKeepsThePagesItAlreadyRead() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 31 * 86_400_000L
        var pages = 0
        val stopping: Call = { r -> if (++pages == 2) throw CancellationException("Stop") else call(r) }
        runCatching { store.read(stopping, Collections.Kind.Wishlist, fanId = 1) }
        server.remove(9_800L)
        server.addAll(0, listOf(20_001L))
        now += 60_000
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        assertEquals(server.map { "a$it" }, keys())
    }

    @Test fun aStoppedCatchUpThatLandedNothingLeavesTheListComplete() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 60_000
        runCatching { store.read({ throw CancellationException("Stop") }, Collections.Kind.Wishlist, fanId = 1) }
        cursors.clear()
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        assertEquals(1, cursors.size)
    }

    @Test fun afterThirtyDaysTheWholeListIsReadAgainAndWhatLeftItGoes() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        server.remove(9_990L)
        now += 31 * 86_400_000L
        cursors.clear()
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        assertEquals(3, cursors.size)
        assertTrue("a9990" !in keys())
        assertEquals(249, keys().size)
    }

    @Test fun aListThatDiffersFromTheSummaryIsReadWholeAtMostOnceADay() = runTest {
        // Live pass 2026-12-03: the wishlist held 66 against the summary's 65; something had left it elsewhere.
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        server.remove(9_990L)
        now += 86_400_000L + 60_000
        cursors.clear()
        store.read(call, Collections.Kind.Wishlist, fanId = 1, listed = 249)
        assertEquals(3, cursors.size)
        assertTrue("a9990" !in keys())

        // Still differing the same day: newest first only, and nothing is dropped.
        server.remove(9_991L)
        now += 60_000
        cursors.clear()
        store.read(call, Collections.Kind.Wishlist, fanId = 1, listed = 248)
        assertEquals(1, cursors.size)
        assertTrue("a9991" in keys())
    }

    /** 2026-12-17: rows read before then hold the day a record was wished for, and its streams are asked by the second it was bought. */
    @Test fun anOwnedListReadBeforeItHeldPurchaseDatesIsReadWholeOnceMore() = runTest {
        now = 1_797_000_000_000L                                    // 2026-12-11
        store.read(call, Collections.Kind.Owned, fanId = 1); store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now = 1_797_600_000_000L                                    // 2026-12-18
        cursors.clear(); store.read(call, Collections.Kind.Owned, fanId = 1)
        assertEquals(3, cursors.size)
        cursors.clear(); now += 60_000; store.read(call, Collections.Kind.Owned, fanId = 1)
        assertEquals(1, cursors.size)
        cursors.clear(); store.read(call, Collections.Kind.Wishlist, fanId = 1)
        assertEquals(1, cursors.size)                               // a wishlist row's date was right
    }

    @Test fun aListThatAgreesWithTheSummaryIsReadNewestFirstAsBefore() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 2 * 86_400_000L
        cursors.clear()
        store.read(call, Collections.Kind.Wishlist, fanId = 1, listed = 250)
        assertEquals(1, cursors.size)
    }

    @Test fun aRefusalStopsTheReadAndKeepsTheList() = runTest {
        store.read(call, Collections.Kind.Owned, fanId = 1)
        now += 31 * 86_400_000L
        assertEquals(Failure.RateLimited, store.read({ Got.Fail(Failure.RateLimited) }, Collections.Kind.Owned, fanId = 1))
        assertEquals(250, db.collection().list("owned").size)
    }

    // ---- Host-page review, slice B ----

    @Test fun aLapsedSessionsErrorAnswerKeepsTheList() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 31 * 86_400_000L
        val lapsed: Call = { Got.Ok(Reply(0, 200, "application/json", body = """{"error":true,"error_message":"fan not found"}""")) }
        assertEquals(Failure.LoggedOut, store.read(lapsed, Collections.Kind.Wishlist, fanId = 1))
        assertEquals(250, keys().size)
    }

    @Test fun aPageThatRepeatsWhatThisReadSawStopsAsShapeAndKeepsTheList() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 31 * 86_400_000L
        var n = 0
        // The cursor moves but the page never does.
        val stuck: Call = { Got.Ok(Reply(0, 200, "application/json", body = """{"items":[${row(9_999)}],"more_available":true,"last_token":null}""".replace("${1_700_000_000 + 9_999}:9999", "${1_700_000_000 + n++}:9999"))) }
        assertEquals(Failure.Shape, store.read(stuck, Collections.Kind.Wishlist, fanId = 1))
        assertTrue(n < 5)
        assertEquals(250, keys().size)
        assertEquals(null, db.collection().read("wishlist")!!.cursor)   // a stuck walk is not resumed: the next read starts over
    }

    @Test fun aCatchUpShowsProgressAndAStopKeepsWhatLanded() = runTest {
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        server.addAll(0, (1..150L).map { 30_000 - it })
        now += 60_000
        var pages = 0
        val stopping: Call = { r -> if (++pages == 2) throw CancellationException("Stop") else call(r) }
        val seen = mutableListOf<Int>()
        runCatching { store.read(stopping, Collections.Kind.Wishlist, fanId = 1) { seen += it } }
        assertEquals(listOf(100), seen)
        assertEquals("a29999", keys().first())
        assertEquals(350, keys().size)
    }

    // ---- spec 030 AC-8: a fan's purchases, downloaded whole on the first open and kept on the device for a week ----
    @Test fun aFansListIsDownloadedWholeOnTheFirstOpenThenReadNewestBack() = runTest {
        val list = CollectionStore.fanList(5)
        val seen = mutableListOf<Int>()
        assertEquals(null, store.openFan(call, 5) { seen += it })
        assertEquals(listOf(0, 100, 200, 250), seen)   // 0 first: the loading page shows before the first page lands
        assertEquals(server.map { "a$it" }, db.collection().list(list).map { it.key })
        assertTrue(db.collection().read(list)!!.complete)
        assertEquals(emptyList<String>(), keys())                                           // never the person's own lists
        cursors.clear(); now += 6 * 86_400_000L
        assertEquals(null, store.openFan(call, 5))                                          // within the week: newest back, one call
        assertEquals(1, cursors.size); assertEquals(250, db.collection().list(list).size)
    }

    @Test fun aFansListGoesAWeekAfterItsDownloadWhateverItsLaterReads() = runTest {
        store.openFan(call, 5)
        store.read(call, Collections.Kind.Wishlist, fanId = 1)
        now += 6 * 86_400_000L; store.openFan(call, 5)                                       // a later open refreshes it, not its download
        now += 86_400_000L + 1
        store.sweepFans()
        assertEquals(0, db.collection().list(CollectionStore.fanList(5)).size)
        assertEquals(null, db.collection().read(CollectionStore.fanList(5)))
        assertEquals(250, keys().size)                                                       // the person's own lists stay
        cursors.clear(); store.openFan(call, 5); assertEquals(3, cursors.size)               // the next open downloads it again
    }
}
