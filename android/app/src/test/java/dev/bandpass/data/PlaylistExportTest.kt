package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.play.TrackRef
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-29: playlists exist nowhere else, so they go out to a file and come back from one. */
@RunWith(RobolectricTestRunner::class)
class PlaylistExportTest {
    private fun db() = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    private val here = db()
    private val there = db()
    @After fun close() { here.close(); there.close() }

    private fun track(id: Long) = TrackRef(7, "a", 100, id, "Song $id", "Artist", 55, "Album")

    @Test fun aRoundTripKeepsNamesOrderAndWords() = runTest {
        val mine = Playlists(here)
        val id = mine.create("Road trip", listOf(track(3), track(1)))!!
        mine.create("Empty")
        val file = mine.export()

        val theirs = Playlists(there)
        assertEquals(2, theirs.import(file))
        val back = theirs.all().first().first { it.name == "Road trip" }
        // The id travels with it, so a later sync can match the same playlist on both sides.
        assertEquals(id, back.id)
        assertEquals(listOf(3L, 1L), theirs.tracks(back.id).first().map { it.trackId })
        assertEquals("Song 3", theirs.tracks(back.id).first().first().title)
    }

    @Test fun anImportAddsOnlyNamesNotPresent() = runTest {
        val mine = Playlists(here)
        mine.create("Road trip", listOf(track(1)))
        mine.create("Night", listOf(track(2)))
        val file = mine.export()

        val theirs = Playlists(there)
        theirs.create("Road trip", listOf(track(9)))
        assertEquals(1, theirs.import(file))
        assertEquals(setOf("Road trip", "Night"), theirs.all().first().map { it.name }.toSet())
        val road = theirs.all().first().first { it.name == "Road trip" }
        assertEquals(listOf(9L), theirs.tracks(road.id).first().map { it.trackId })
    }

    @Test fun aFileThatIsNotOursAddsNothing() = runTest {
        val theirs = Playlists(there)
        assertEquals(null, theirs.import("not json"))
        assertEquals(null, theirs.import("""{"something":"else"}"""))
        // Rows that are not tracks are dropped; a name is cleaned as a typed one is.
        assertEquals(1, theirs.import("""{"version":1,"playlists":[{"id":"x","name":"  Ok  ","tracks":[{"trackId":-1},{"bandId":7,"type":"a","tralbumId":100,"trackId":5,"title":"T"}]},{"id":"y","name":"   ","tracks":[]}]}"""))
        val ok = theirs.all().first().single()
        assertEquals("Ok", ok.name)
        // A name reaches the lock screen and the car: no control or direction-override characters (security review).
        assertEquals("Ab", Playlists.clean("A\u202E\u0007b"))
        assertEquals(listOf(5L), theirs.tracks(ok.id).first().map { it.trackId })
    }
}
