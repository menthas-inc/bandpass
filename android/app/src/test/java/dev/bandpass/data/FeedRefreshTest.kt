package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import kotlinx.coroutines.async
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The feed kept on the phone (feature spec item 5, AC-6; impl-spec, the refresh's stop rule). */
@RunWith(RobolectricTestRunner::class)
class FeedRefreshTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private var now = 1_790_000_000L // seconds
    private data class S(val type: String, val id: Long, val date: Long, val kind: String = "nr", val fan: Long = 0)
    /** Bandcamp's feed, newest first. */
    private var server = mutableListOf<S>()
    private val calls: MutableList<String> = java.util.Collections.synchronizedList(mutableListOf())
    private var failPage: Int? = null
    private var releaseStatus = 200
    private var pages = 0

    private val fmt = DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm:ss 'GMT'", Locale.ENGLISH).withZone(ZoneOffset.UTC)
    private fun entry(s: S) = """{"story_type":"${s.kind}","story_date":"${fmt.format(Instant.ofEpochSecond(s.date))}","fan_id":${s.fan},"item_type":"${s.type}","item_id":${s.id},"tralbum_type":"${s.type}","tralbum_id":${s.id},"band_id":7,"item_title":"x","band_name":"y"}"""

    private val call: Call = { r ->
        calls += r.path.substringBefore('?')
        when {
            r.path == "/fan_dash_feed_updates" -> {
                pages++
                if (pages == failPage) Got.Fail(Failure.RateLimited) else {
                    val before = r.form!!["older_than"]!!.toLong()
                    val page = server.sortedByDescending { it.date }.filter { it.date < before }.take(20)
                    val fans = page.filter { it.fan > 0 }.joinToString(",") { """"${it.fan}":{"fan_id":${it.fan},"name":"Fan ${it.fan}","image_id":${it.fan * 10}}""" }
                    val body = """{"ok":true,"stories":{"entries":[${page.joinToString(",") { entry(it) }}],"oldest_story_date":${page.minOfOrNull { it.date } ?: 0},"newest_story_date":${page.maxOfOrNull { it.date } ?: 0}},"fan_info":{$fans}}"""
                    Got.Ok(Reply(0, 200, "application/json", body = body))
                }
            }
            r.path.startsWith("/api/mobile/24/tralbum_details") ->
                Got.Ok(Reply(0, releaseStatus, "application/json", body = """{"id":1,"type":"a","tracks":[{"track_id":5,"title":"t","duration":60}]}"""))
            r.path.startsWith("/api/tralbumcollectors/2/initial") ->
                Got.Ok(Reply(0, 200, "application/json", body = """{"thumbs":[{"fan_id":11},{"fan_id":12}],"more_thumbs_available":false}"""))
            else -> error("unexpected ${r.path}")
        }
    }

    private val store = FeedStore(db, clock = { now * 1000 })
    private fun releaseCalls() = calls.count { it == "/api/mobile/24/tralbum_details" }
    private fun buyerCalls() = calls.count { it == "/api/tralbumcollectors/2/initial" }
    private suspend fun keys() = db.feed().all().first().map { it.key }.toSet()

    @Test fun nHeldAndMNewCostsExactlyMEnrichments() = runTest {
        server = (1..30).map { S("a", it.toLong(), now - it * 600) }.toMutableList()
        store.refresh(call, fanId = 1)
        assertEquals(30, keys().size)
        assertEquals(30, releaseCalls())
        calls.clear()
        server.addAll(listOf(S("a", 101, now + 10), S("t", 102, now + 20), S("a", 103, now + 30)))
        now += 60
        store.refresh(call, fanId = 1)
        assertEquals(33, keys().size)
        assertEquals(3, releaseCalls())
        assertEquals(3, buyerCalls())
    }

    @Test fun aNewStoryAboutAHeldReleaseNeitherStopsTheWalkNorCosts() = runTest {
        server = (1..30).map { S("a", it.toLong(), now - it * 600) }.toMutableList()
        store.refresh(call, fanId = 1)
        calls.clear()
        // Newest first: a new item, a new story about held a5, another new item below it.
        server.addAll(listOf(S("a", 201, now + 30), S("a", 5, now + 20, kind = "fp", fan = 99), S("a", 202, now + 10)))
        now += 60
        store.refresh(call, fanId = 1)
        assertTrue(keys().containsAll(setOf("a201", "a202")))
        assertEquals(2, releaseCalls())
        val a5 = db.feed().items(listOf("a5")).single()
        assertEquals(now - 40, a5.newestStoryDate)
        assertTrue(a5.kinds.contains("fp") && a5.fans.contains("99"))
    }

    @Test fun storyFansAreKeptApartFromSupportersAndNamedForWhoBought() = runTest {
        server = mutableListOf(S("a", 1, now - 10, "fp", fan = 3), S("a", 1, now - 20, "fp", fan = 4), S("t", 2, now - 30))
        store.refresh(call, fanId = 1)
        assertEquals("3,4", db.feed().items(listOf("a1")).single().storyFans)
        assertEquals("", db.feed().items(listOf("t2")).single().storyFans)
        assertEquals(listOf("Fan 3", "Fan 4"), db.feed().fans(listOf(3, 4)).sortedBy { it.fanId }.map { it.name })
        // A name no held story uses any more goes with the refresh's trim (security review, slice B).
        db.feed().putFans(listOf(Fan(99, "Gone", 0)))
        store.refresh(call, fanId = 1)
        assertEquals(emptyList<Fan>(), db.feed().fans(listOf(99)))
    }

    @Test fun theSameItemInTwoStoriesIsOneEntry() = runTest {
        server = mutableListOf(S("a", 1, now - 10, "fp", fan = 3), S("a", 1, now - 20, "nr"), S("t", 2, now - 30))
        store.refresh(call, fanId = 1)
        assertEquals(setOf("a1", "t2"), keys())
        assertEquals(2, releaseCalls())
    }

    @Test fun noOverlapWithinTheCapLeavesTwoRunsAndLoadFillsTheGap() = runTest {
        server = (1..20).map { S("a", it.toLong(), now - 100_000 - it * 600) }.toMutableList()
        store.refresh(call, fanId = 1)
        server.addAll((1..100).map { S("t", 1000L + it, now - it * 60) })
        store.refresh(call, fanId = 1, cap = 3)
        val runs = db.feed().runs()
        assertEquals(2, runs.size)
        store.load(call, fanId = 1, gapBelow = runs[0])
        assertEquals(1, db.feed().runs().size)
        assertEquals(120, keys().size)
    }

    @Test fun a429MidRunKeepsWhatLanded() = runTest {
        server = (1..60).map { S("a", it.toLong(), now - it * 600) }.toMutableList()
        failPage = 2
        val r = store.refresh(call, fanId = 1)
        assertEquals(Failure.RateLimited, r.failure)
        assertEquals(20, keys().size)
        assertEquals(1, db.feed().runs().size)
    }

    // ---- Backfill: every held story's details in the background (the person, 2026-11-03) ----

    @Test fun aBackfillReadsEveryMissingDetailPastARunsCap() = runTest {
        server = (1..120L).map { S("a", it, now - it) }.toMutableList()
        store.refresh(call, fanId = 1) // 120 new items, 150 calls: the run's cap leaves most unread
        assertTrue(db.feed().unenriched(500).isNotEmpty())
        calls.clear()
        assertEquals(null, store.backfill(call))
        assertTrue(db.feed().unenriched(500).isEmpty())
        assertEquals(releaseCalls(), buyerCalls())
    }

    @Test fun aBackfillStopsAtARefusalAndKeepsWhatLanded() = runTest {
        server = (1..20L).map { S("a", it, now - it) }.toMutableList()
        store.refresh(call, fanId = 1, cap = 4)
        val before = db.feed().unenriched(500).size
        var n = 0
        val refusing: Call = { r -> if (++n > 6) Got.Fail(Failure.RateLimited) else call(r) }
        assertEquals(Failure.RateLimited, store.backfill(refusing))
        assertEquals(before - 3, db.feed().unenriched(500).size) // six calls: three stories, release and buyers each
    }

    @Test fun twoReadersNeverReadTheSameStoryTwice() = runTest {
        server = (1..30L).map { S("a", it, now - it) }.toMutableList()
        store.refresh(call, fanId = 1, cap = 1)
        calls.clear()
        val slow: Call = { r -> kotlinx.coroutines.delay(1); call(r) }
        val a = async(kotlinx.coroutines.Dispatchers.Default) { FeedStore(db).backfill(slow) }
        val b = async(kotlinx.coroutines.Dispatchers.Default) { FeedStore(db).backfill(slow) }
        a.await(); b.await()
        assertTrue(db.feed().unenriched(500).isEmpty())
        assertEquals(db.feed().count(), releaseCalls()) // each held story read once, by one reader or the other
    }

    @Test fun aFailedEnrichmentIsTriedAgainAndGivenUpAfterThree() = runTest {
        server = mutableListOf(S("a", 1, now - 10))
        releaseStatus = 500
        store.refresh(call, fanId = 1)
        assertEquals(false, db.feed().items(listOf("a1")).single().enriched)
        store.refresh(call, fanId = 1); store.refresh(call, fanId = 1)
        assertEquals(true, db.feed().items(listOf("a1")).single().enriched)
        calls.clear()
        store.refresh(call, fanId = 1)
        assertEquals(0, releaseCalls())
    }

    @Test fun theFirstCursorIsNowNotTomorrow() = runTest {
        server = mutableListOf(S("a", 1, now - 10))
        val seen = mutableListOf<String>()
        store.refresh({ r -> r.form?.get("older_than")?.let(seen::add); call(r) }, fanId = 1)
        assertEquals(now.toString(), seen.first())
    }

    @Test fun theFirstFillStopsAtThirtyDays() = runTest {
        server = (1..100).map { S("a", it.toLong(), now - it * 86_400L / 2) }.toMutableList() // every 12 h, 50 days back
        store.refresh(call, fanId = 1)
        val oldest = db.feed().runs().minOf { it.oldest }
        assertTrue(oldest >= now - 31 * 86_400L)
        assertTrue(keys().size in 59..62)
    }

    // ---- Slice B: the range, Rebuild and Stop (AC-10) ----

    @Test fun aRangePastWhatIsHeldWalksBackToItsStartWithProgress() = runTest {
        server = (1..100).map { S("a", it.toLong(), now - it * 86_400L / 2) }.toMutableList() // every 12 h, 50 days back
        store.refresh(call, fanId = 1) // the first fill: thirty days
        val seen = mutableListOf<Pair<Long, Long>>()
        store.reach(call, fanId = 1, until = now - 45 * 86_400L) { done, of -> seen += done to of }
        val runs = db.feed().runs()
        assertEquals(1, runs.size)
        assertTrue(runs.single().oldest <= now - 44 * 86_400L)
        assertTrue(keys().size in 88..91)
        assertTrue(seen.isNotEmpty() && seen.all { (d, of) -> d in 0..of })
        calls.clear()
        store.reach(call, fanId = 1, until = now - 10 * 86_400L) // already held: no call
        assertEquals(0, calls.size)
    }

    @Test fun rebuildReadsFromTheNewestPageAndClosesAGap() = runTest {
        server = (1..20).map { S("a", it.toLong(), now - 100_000 - it * 600) }.toMutableList()
        store.refresh(call, fanId = 1)
        server.addAll((1..100).map { S("t", 1000L + it, now - it * 60) })
        store.refresh(call, fanId = 1, cap = 3)
        assertEquals(2, db.feed().runs().size)
        store.rebuild(call, fanId = 1, floor = now - 200_000)
        assertEquals(1, db.feed().runs().size)
        assertEquals(120, keys().size)
    }

    @Test fun aStoppedWalkKeepsWhatLandedAsAHeldRun() = runTest {
        server = (1..100).map { S("a", it.toLong(), now - it * 600) }.toMutableList()
        var pagesLeft = 2
        val stopping: Call = { r -> if (r.path == "/fan_dash_feed_updates" && pagesLeft-- == 0) throw kotlinx.coroutines.CancellationException("Stop") else call(r) }
        runCatching { store.rebuild(stopping, fanId = 1, floor = now - 100 * 600) }
        assertEquals(40, keys().size)
        val run = db.feed().runs().single()
        assertEquals(now - 600, run.newest)
        assertEquals(now - 40 * 600, run.oldest)
    }
}
