package dev.bandpass.play

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.bandcamp.Reply
import dev.bandpass.data.Db
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The person, 2026-11-03: a track's page showed "2" and nothing else; a track on an album opens the album. */
@RunWith(RobolectricTestRunner::class)
class TracksTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private fun track(albumId: Long) = Release("t5", "t", 5, albumId, 7, "Song", "Artist", "", 0, 0, 0, listOf(ReleaseTrack(5, "Song", 60.0, 2, true)), 5, 0, null, null, true, false)
    private val album = """{"id":9,"type":"a","title":"The Album","tracks":[{"track_id":4,"title":"One","track_num":1},{"track_id":5,"title":"Song","track_num":2}]}"""
    private val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = album)) }

    // A feed queue runs to hundreds of tracks: an add goes next, behind earlier adds, not at the far end (2026-11-04).
    @Test fun anAddGoesAfterThePlayingTrackAndAfterEarlierAdds() {
        val plain = TrackRef(7, "a", 1, 1)
        val added = plain.copy(queued = true)
        assertEquals(1, Tracks.queueAt(listOf(plain), 0))
        assertEquals(1, Tracks.queueAt(listOf(plain, plain, plain), 0))
        assertEquals(3, Tracks.queueAt(listOf(plain, added, added, plain), 0))
        assertEquals(2, Tracks.queueAt(listOf(added, plain, plain), 1))
    }

    // The person, 2026-11-17: a track pressed in an album goes into the queue, and the list it came from carries on after it.
    private fun lead(album: Long) = TrackRef(7, "a", album, album * 10, lead = true)
    private fun album(album: Long, vararg tracks: Long) = tracks.map { TrackRef(7, "a", album, it) }

    @Test fun anAlbumPressGoesAfterThePlayingItemAndTheRestOfTheListStays() {
        val feed = listOf(lead(1), lead(2), lead(3))
        val (q, start) = Tracks.insertAlbum(feed, 1, album(2, 22, 23, 24))
        assertEquals(listOf(lead(1), lead(2)) + album(2, 22, 23, 24) + lead(3), q)
        assertEquals(2, start)
    }

    @Test fun aSecondPressInTheSameAlbumReplacesTheFirstWithoutDuplicates() {
        val once = Tracks.insertAlbum(listOf(lead(1), lead(2), lead(3)), 1, album(2, 22, 23, 24)).first
        val (q, start) = Tracks.insertAlbum(once, 3, album(2, 21, 22, 23, 24)) // playing 23, pressed track 1
        assertEquals(listOf(lead(1), lead(2)) + album(2, 21, 22, 23, 24) + lead(3), q)
        assertEquals(2, start)
    }

    @Test fun withNothingQueuedTheAlbumIsTheQueue() {
        assertEquals(album(2, 22, 23) to 0, Tracks.insertAlbum(emptyList(), -1, album(2, 22, 23)))
    }

    // The person, 2026-11-03: share what is playing.
    private val pages = dev.bandpass.bandcamp.Pages("https://artist.bandcamp.com/album/the-album", mapOf(5L to "https://artist.bandcamp.com/track/song"))

    @Test fun aLeadTrackSharesItsAlbumAndAChosenTrackItself() {
        val ref = TrackRef(7, "a", 9, 5, "Song", "Artist")
        assertEquals("The Album by Artist\nhttps://artist.bandcamp.com/album/the-album", Tracks.shareText(ref.copy(lead = true), "The Album", pages))
        assertEquals("Song by Artist\nhttps://artist.bandcamp.com/track/song", Tracks.shareText(ref, "The Album", pages))
    }

    @Test fun aTrackWithNoLinkOfItsOwnFallsBackAndNoLinkAtAllSharesNothing() {
        val ref = TrackRef(7, "a", 9, 6, "Other", "Artist")
        assertEquals("Other by Artist\nhttps://artist.bandcamp.com/album/the-album", Tracks.shareText(ref, "The Album", pages))
        assertEquals(null, Tracks.shareText(ref, "The Album", dev.bandpass.bandcamp.Pages("", emptyMap())))
    }

    @Test fun aTrackOnAnAlbumOpensTheWholeAlbum() = runTest {
        val whole = Tracks.wholeOf(db, call, track(albumId = 9), bandId = 7)
        assertEquals("The Album", whole.title)
        assertEquals(listOf(4L, 5L), whole.tracks.map { it.id })
    }

    @Test fun aSingleTrackAndAnAlbumStayAsTheyAre() = runTest {
        val single = track(albumId = 0)
        assertEquals(single, Tracks.wholeOf(db, call, single, bandId = 7))
        val already = single.copy(type = "a", id = 9, albumId = 9)
        assertEquals(already, Tracks.wholeOf(db, call, already, bandId = 7))
    }

    @Test fun anAlbumThatCannotBeReadLeavesTheTrack() = runTest {
        val t = track(albumId = 9)
        assertEquals(t, Tracks.wholeOf(db, { Got.Fail(Failure.Network) }, t, bandId = 7))
    }
}
