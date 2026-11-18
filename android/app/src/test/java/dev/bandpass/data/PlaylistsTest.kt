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

    // ---- 006 slice D (AC-27): a delete and a removal are kept as marks for the sync, and nothing the app draws shows them. ----

    @Test fun aDeleteAndARemovalLeaveMarks_andNothingShowsThem() = runTest {
        val a = lists.create("A", listOf(track(1), track(2)))!!; val b = lists.create("B", listOf(track(1)))!!
        now = 2_000
        lists.toggle(a, listOf(track(2))); lists.delete(b)
        assertEquals(listOf("A"), names()); assertEquals(listOf(1L), lists.tracks(a).first().map { it.trackId })
        assertEquals(1, lists.all().first().single().count); assertEquals(mapOf(a to 1), lists.holding(listOf(1, 2)).first())
        assertFalse(lists.export().contains("\"B\"")); assertFalse(lists.export().contains("Song 2"))
        val (ps, ts) = lists.changedSince(1_500)
        assertEquals(listOf(a to false, b to true), ps.sortedBy { it.id }.map { it.id to it.deleted })
        assertEquals(listOf(Triple(a, 2L, true)), ts.map { Triple(it.playlistId, it.trackId, it.removed) })
        // A deleted playlist takes no name and no track, and its id is not handed to an import.
        lists.rename(b, "Back"); assertTrue(lists.toggle(b, listOf(track(9))).isEmpty()); assertEquals(listOf("A"), names())
        assertEquals(1, lists.import("""{"version":1,"playlists":[{"id":"$b","name":"B again","tracks":[]}]}"""))
        assertEquals(1, lists.changedSince(0).first.count { it.id == b }); assertEquals(listOf("A", "B again"), names().sorted())
        // Added again: the mark goes.
        now = 3_000; lists.toggle(a, listOf(track(2)))
        assertEquals(listOf(1L, 2L), lists.tracks(a).first().map { it.trackId })
        assertEquals(listOf(false), lists.changedSince(2_500).second.map { it.removed })
    }

    @Test fun onlyWhatChangedIsStampedForTheSync() = runTest {
        val a = lists.create("A", listOf(track(1), track(2), track(3)))!!; val b = lists.create("B")!!; val c = lists.create("C")!!
        now = 2_000; lists.moveTrack(a, 2, 1)
        assertEquals(listOf(2L, 3L), lists.changedSince(1_500).second.map { it.trackId }.sorted())
        now = 3_000; lists.pin(listOf(b))
        assertEquals(listOf(b), lists.changedSince(2_500).first.map { it.id })
        now = 4_000; lists.pin(listOf(b, c))
        assertEquals(listOf(c), lists.changedSince(3_500).first.map { it.id })
    }

    private fun theirs(id: String, name: String, deleted: Boolean = false) = Playlist(id, name, 5, 0, 5, null, deleted)
    private fun theirTrack(list: String, id: Long, removed: Boolean = false) = PlaylistTrack(list, id, 7, "a", 100, "Song $id", "Artist", "Album", 55, id.toInt(), 5, removed)

    @Test fun rowsFromAnotherDeviceAreTakenAndNeverSentBack() = runTest {
        now = 9_000
        lists.merge(listOf(theirs("x", "Theirs\u202E"), theirs("gone", "Gone", deleted = true)), listOf(theirTrack("x", 1).copy(title = "Song\u202E 1\n"), theirTrack("x", 2, removed = true), theirTrack("nowhere", 3), theirTrack("gone", 4)), startedAt = 9_000)
        assertEquals(listOf("Theirs"), names()); assertEquals(listOf(1L to "Song 1"), lists.tracks("x").first().map { it.trackId to it.title })
        assertEquals(emptyList<Playlist>() to emptyList<PlaylistTrack>(), lists.changedSince(0).let { (p, t) -> p.filter { it.updatedAt > 0 } to t.filter { it.changedAt > 0 } })
        assertEquals(0, lists.changedSince(1).first.size + lists.changedSince(1).second.size)
    }

    @Test fun aRowChangedHereSinceTheSyncBeganIsLeft_butADeleteAlwaysLands() = runTest {
        val a = lists.create("Mine", listOf(track(1)))!!; val b = lists.create("Other", listOf(track(1)))!!
        now = 5_000; lists.rename(a, "Mine, renamed"); lists.toggle(a, listOf(track(2)))
        lists.merge(listOf(theirs(a, "Theirs"), theirs(b, "Other", deleted = true)), listOf(theirTrack(a, 2, removed = true), theirTrack(a, 1, removed = true), theirTrack(b, 7)), startedAt = 4_000)
        assertEquals(listOf("Mine, renamed"), names())                                  // changed at 5,000, after the sync began at 4,000
        assertEquals(listOf(2L), lists.tracks(a).first().map { it.trackId })             // track 2 was added here since; track 1 was not touched and is removed
        lists.merge(listOf(theirs(a, "Theirs")), emptyList(), startedAt = 6_000)
        assertEquals(listOf("Theirs"), names())
        // Deleted here stays deleted, whatever arrives for it.
        now = 7_000; lists.delete(a); lists.merge(listOf(theirs(a, "Back")), listOf(theirTrack(a, 9)), startedAt = 8_000)
        assertEquals(emptyList<String>(), names()); assertTrue(lists.tracks(a).first().isEmpty())
    }
}
