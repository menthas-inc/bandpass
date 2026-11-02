package dev.bandpass.play

import androidx.media3.common.MediaItem
import dev.bandpass.data.PlaylistSummary
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** AC-31: four tabs, Playlists first; each opens to playable tracks, at most a hundred items a level. */
@RunWith(RobolectricTestRunner::class)
class BrowseTreeTest {
    private fun ref(id: Long, release: Long = 100) = TrackRef(7, "a", release, id, "Song $id", "Artist", 55, "Album $release")
    private var searches = 0
    private val releases = (1..150L).map { Library.Release("a", it, 7, "Album $it", "Artist", 55) }
    private val sources = object : Library.Sources {
        override suspend fun playlists() = listOf(PlaylistSummary("p1", "Road trip", 2, 0, 0, null))
        override suspend fun playlistTracks(id: String) = if (id == "p1") listOf(ref(1), ref(2)) else emptyList()
        override suspend fun feed() = releases
        override suspend fun owned() = releases.take(3)
        override suspend fun wishlist() = emptyList<Library.Release>()
        override suspend fun releaseTracks(type: String, id: Long, bandId: Long) = listOf(ref(10, id), ref(11, id))
        override suspend fun search(query: String) = listOf(ref(42)).also { searches++ }
    }
    private val library = Library(sources)
    private suspend fun ids(parent: String, page: Int = 0, size: Int = 500) = library.children(parent, page, size).map(MediaItem::mediaId)

    @Test fun theRootHasFourTabsInOrder() = runTest {
        assertEquals(listOf("playlists", "feed", "wishlist", "owned"), ids(Library.ROOT))
        assertEquals(listOf("Playlists", "Feed", "Wishlist", "Owned"), library.children(Library.ROOT, 0, 10).map { it.mediaMetadata.title.toString() })
        assertTrue(library.children(Library.ROOT, 0, 10).all { it.mediaMetadata.isBrowsable == true && it.mediaMetadata.isPlayable == false })
    }

    @Test fun aLevelHoldsAtMostAHundredAndPagesWithinThem() = runTest {
        assertEquals(100, ids("feed").size)
        assertEquals(10, ids("feed", page = 3, size = 30).size)
        assertTrue(ids("feed", page = 4, size = 30).isEmpty())
    }

    @Test fun aReleaseOpensToPlayableTracksThatKnowWhereTheyCameFrom() = runTest {
        val release = library.children("owned", 0, 10).first()
        assertTrue(release.mediaMetadata.isBrowsable == true)
        val tracks = library.children(release.mediaId, 0, 10)
        assertEquals(listOf(10L, 11L), tracks.map { PlaybackService.refOf(it)!!.trackId })
        assertTrue(tracks.all { it.mediaMetadata.isPlayable == true })
        // A press on one queues its siblings from there, with their words.
        val (queue, start) = library.queueFor(tracks[1].mediaId)!!
        assertEquals(1, start)
        assertEquals("Song 11", queue[1].mediaMetadata.title.toString())
    }

    @Test fun aPlaylistOpensToItsTracks() = runTest {
        val p = library.children("playlists", 0, 10).single()
        assertEquals("Road trip", p.mediaMetadata.title.toString())
        assertEquals(listOf(1L, 2L), library.children(p.mediaId, 0, 10).map { PlaybackService.refOf(it)!!.trackId })
    }

    @Test fun anEmptyListSaysWhyInsteadOfShowingNothing() = runTest {
        val note = library.children("wishlist", 0, 10).single()
        assertEquals("Nothing here yet. Open it on your phone to read it.", note.mediaMetadata.title.toString())
        assertTrue(note.mediaMetadata.isPlayable == false && note.mediaMetadata.isBrowsable == false)
    }

    @Test fun noPlaylistsSaysHowToMakeOne() = runTest {
        val none = Library(object : Library.Sources by sources { override suspend fun playlists() = emptyList<PlaylistSummary>() })
        assertEquals("No playlists yet. Make one on your phone.", none.children("playlists", 0, 10).single().mediaMetadata.title.toString())
    }

    @Test fun aHugePageAsksForNothingRatherThanFailing() = runTest {
        assertTrue(ids("feed", page = Int.MAX_VALUE, size = Int.MAX_VALUE).isEmpty())
    }

    @Test fun anUnknownParentHasNothingAndAVoiceSearchPlaysTheBestMatch() = runTest {
        assertTrue(ids("release:x").isEmpty())
        assertTrue(ids("nonsense").isEmpty())
        assertEquals(listOf(42L), library.search("anything").map { PlaybackService.refOf(it)!!.trackId })
        assertFalse(library.search("anything").first().mediaMetadata.isBrowsable == true)
    }

    @Test fun oneSearchIsOneCallHoweverManyTimesTheCarAsksAndTooShortIsNone() = runTest {
        // onSearch counts, onGetSearchResult pages: the same query is asked once (host-page review).
        library.search("four tet"); library.search("four tet"); library.search(" four tet ")
        assertEquals(1, searches)
        assertTrue(library.search("f").isEmpty())
        assertEquals(1, searches)
    }

    @Test fun aReleaseThatCannotBeReadSaysSoRatherThanLookingEmpty() = runTest {
        val failing = Library(object : Library.Sources by sources { override suspend fun releaseTracks(type: String, id: Long, bandId: Long): List<TrackRef>? = null })
        assertEquals(null, failing.childrenOrNull("release:a:1:7", 0, 10))
        assertEquals(2, library.childrenOrNull("release:a:1:7", 0, 10)?.size)
    }
}
