package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Artist and label pages (feature spec item 7, AC-13): one band_details read, kept by 010's freshness rule. */
@RunWith(RobolectricTestRunner::class)
class ArtistLabelTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()
    private fun fixture(name: String) = javaClass.classLoader!!.getResource(name)!!.readText()

    private var now = 1_790_000_000_000L
    private var calls = 0
    private val call: Call = { calls++; Got.Ok(Reply(0, 200, "application/json", body = fixture("band-details.json"))) }
    private val store = BandStore(db, clock = { now })
    private val artist = 1349082205L

    @Test fun aBandIsReadOnceAndKeptWhileFresh() = runTest {
        val b = store.band(call, artist).band!!
        assertEquals(artist, b.id)
        assertEquals(1, calls)
        now += 3_600_000
        store.band(call, artist)
        assertEquals(1, calls)
    }

    @Test fun aBandWithARecentReleaseIsFreshForADayAnOlderOneForAWeek() = runTest {
        store.band(call, artist)
        // The fixture's newest release is 2026-09-04; at 2026-09-20 it is recent: a day.
        now = 1_790_000_000_000L + 86_400_000 + 1
        store.band(call, artist)
        assertEquals(2, calls)
        assertTrue(BandStore.freshFor(newestRelease = 0, now = now) == BandStore.WEEK_MS)
    }

    @Test fun aFailedReadKeepsTheHeldPage() = runTest {
        store.band(call, artist)
        now += 8 * 86_400_000L
        val r = store.band({ Got.Fail(Failure.Network) }, artist)
        // Stale but held: drawn with the failure line, not lost.
        assertTrue(r.band != null)
        assertEquals(Failure.Network, r.failure)
    }
}
