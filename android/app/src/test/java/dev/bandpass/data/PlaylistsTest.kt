package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.play.TrackRef
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Feature spec item 15, AC-27, AC-28: Bandpass's own playlists and the top three. */
@RunWith(RobolectricTestRunner::class)
class PlaylistsTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private var now = 1_000L
    private var ids = 0
    private val lists = Playlists(db, clock = { now }, newId = { "p${++ids}" })
    private fun track(id: Long) = TrackRef(7, "a", 100, id, "Song $id", "Artist", 55, "Album")
    private suspend fun names() = lists.all().first().map { it.name }
    private suspend fun top() = lists.topThree().first().map { it.name }

    @Test fun aNewPlaylistTakesItsFirstTrackAndATrackTogglesInAndOut() = runTest {
        val id = lists.create("Road trip", listOf(track(1)))!!
        assertEquals(listOf(1L), lists.tracks(id).first().map { it.trackId })
        assertTrue(lists.toggle(id, listOf(track(2))).isNotEmpty())
        assertTrue(lists.toggle(id, listOf(track(1))).isEmpty())
        assertEquals(listOf(2L), lists.tracks(id).first().map { it.trackId })
        assertEquals(1, lists.all().first().single().count)
    }

    @Test fun anAlbumGoesInWholeAndComesOutWholeOnceAllOfItIsThere() = runTest {
        val id = lists.create("Road trip", listOf(track(2)))!!
        assertEquals(listOf(1L, 3L), lists.toggle(id, listOf(track(1), track(2), track(3))))
        assertEquals(listOf(2L, 1L, 3L), lists.tracks(id).first().map { it.trackId })
        assertEquals(mapOf(id to 3), lists.holding(listOf(1, 2, 3)).first())
        assertTrue(lists.toggle(id, listOf(track(1), track(2), track(3))).isEmpty())
        assertTrue(lists.tracks(id).first().isEmpty())
    }

    @Test fun theTopThreeFollowsRecencyAndAnAddToAFullTopThreeReplacesTheLeastRecent() = runTest {
        val a = lists.create("A")!!; now++
        val b = lists.create("B")!!; now++
        lists.create("C")!!; now++
        val d = lists.create("D")!!; now++
        assertEquals(listOf("B", "C", "D"), top())
        lists.toggle(a, listOf(track(1))); now++
        assertEquals(listOf("A", "C", "D"), top())
        lists.toggle(b, listOf(track(1))); now++
        assertEquals(listOf("A", "B", "D"), top())
        assertEquals(listOf("A", "B", "D", "C"), names())
        // A removal is not an add: the three stay.
        lists.toggle(d, listOf(track(9))); now++
        lists.toggle(a, listOf(track(1))); now++
        assertEquals(listOf("A", "B", "D"), top())
    }

    // The person, 2026-11-04: pressing slot 2 in the car checked slot 1, because the add moved that playlist to the front.
    @Test fun anAddToOneOfTheThreeLeavesEverySlotWhereItWas() = runTest {
        lists.create("A")!!; now++
        val b = lists.create("B")!!; now++
        lists.create("C")!!; now++
        val before = top()
        lists.toggle(b, listOf(track(1))); now++
        assertEquals(before, top())
    }

    @Test fun aDragPinsTheTopThreeAndRecencyNoLongerMovesIt() = runTest {
        val a = lists.create("A")!!; now++
        val b = lists.create("B")!!; now++
        val c = lists.create("C")!!; now++
        val d = lists.create("D")!!; now++
        lists.pin(listOf(a, d, b)); now++
        assertEquals(listOf("A", "D", "B"), top())
        lists.toggle(c, listOf(track(1))); now++
        lists.create("E")!!; now++
        assertEquals(listOf("A", "D", "B"), top())
        // Below the three, the rest still read by recency.
        assertEquals(listOf("A", "D", "B", "E", "C"), names())
        lists.pin(listOf(c, a, d))
        assertEquals(listOf("C", "A", "D"), top())
        assertEquals(c, lists.topThree().first().first().id)
    }

    @Test fun renameReorderAndDelete() = runTest {
        val id = lists.create("Road trip", listOf(track(1), track(2), track(3)))!!
        lists.rename(id, "  Drive  ")
        assertEquals(listOf("Drive"), names())
        lists.moveTrack(id, 0, 2)
        assertEquals(listOf(2L, 3L, 1L), lists.tracks(id).first().map { it.trackId })
        lists.delete(id)
        assertTrue(lists.all().first().isEmpty())
        assertTrue(lists.holding(listOf(1, 2, 3)).first().isEmpty())
    }

    @Test fun aBlankNameIsRefused() = runTest {
        assertEquals(null, lists.create("   "))
        assertTrue(lists.all().first().isEmpty())
    }
}
