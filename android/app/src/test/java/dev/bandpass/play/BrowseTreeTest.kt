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
    private val releases = (1..150L).map { Library.Release("a", it, 7, "Album $it", "Artist", 55, lead = it * 1000) }
    private var reading = false
    private val sources = object : Library.Sources {
        override suspend fun playlists() = listOf(PlaylistSummary("p1", "Road trip", 2, 0, 0, null))
        override suspend fun playlistTracks(id: String) = if (id == "p1") listOf(ref(1), ref(2)) else emptyList()
        override suspend fun feed(order: dev.bandpass.feed.Order?) = if (order == null) releases else releases.reversed()
        override suspend fun owned() = releases.take(3)
        override suspend fun wishlist() = emptyList<Library.Release>()
        override suspend fun releaseTracks(type: String, id: Long, bandId: Long) = listOf(ref(10, id), ref(11, id))
        override suspend fun search(query: String) = listOf(ref(42)).also { searches++ }
        override fun reading(tab: String) = reading
    }
    private val library = Library(sources)
    private suspend fun ids(parent: String, page: Int = 0, size: Int = 500) = library.children(parent, page, size).map(MediaItem::mediaId)

    /** The audit, 2026-12-14: a search lost to the connection answers nothing, and the same words asked again search again. */
    @Test fun anEmptySearchIsNotKept() = kotlinx.coroutines.test.runTest {
        var answers = 0
        val flaky = Library(object : Library.Sources by sources { override suspend fun search(query: String) = (if (answers++ == 0) emptyList() else listOf(ref(42))) })
        assertEquals(0, flaky.search("four tet").size)
        assertEquals(1, flaky.search("four tet").size)
        assertEquals(2, answers)
    }

    // The person, 2026-11-04: an add in the car left the old counts on the car's playlist page.
    @Test fun aPlaylistChangeRefreshesTheListAndEachPlaylist() {
        assertEquals(listOf("playlists" to 2, "playlist:p1" to 3, "playlist:p2" to 0),
            Library.changed(listOf(PlaylistSummary("p1", "A", 3, 0, 0, null), PlaylistSummary("p2", "B", 0, 0, 0, null))))
    }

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
        val release = library.children("owned", 0, 10)[1]
        assertTrue(release.mediaMetadata.isBrowsable == true)
        val tracks = library.children(release.mediaId, 0, 10).drop(1) // after Play from here
        assertEquals(listOf(10L, 11L), tracks.map { PlaybackService.refOf(it)!!.trackId })
        assertEquals(listOf(Origins.CAR, Origins.CAR), tracks.map { PlaybackService.refOf(it)!!.origin })   // a play started in the car says so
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

    // ---- The person's car feedback, 2026-11-03 ----

    @Test fun theFeedOffersPlayAllThenItsOtherOrdersAndEachOpensTheFeedThatWay() = runTest {
        val top = library.children("feed", 0, 5)
        assertEquals(listOf("Play all", "By fans you follow", "By supporters", "By release date", "Random"), top.take(5).map { it.mediaMetadata.title.toString() })
        assertTrue(top[0].mediaMetadata.isPlayable == true && top[0].mediaMetadata.isBrowsable == false)
        assertTrue(top.drop(1).take(3).all { it.mediaMetadata.isBrowsable == true })
        val bySupporters = library.children(top[2].mediaId, 0, 3)
        assertEquals("Play all", bySupporters.first().mediaMetadata.title.toString())
        assertEquals("Album 150", bySupporters[1].mediaMetadata.title.toString())
    }

    // The person, 2026-11-03: a row that plays on a tap can no longer open; the arrow opens the album, play has rows of its own.
    @Test fun aReleaseOpensToPlayFromHereThenItsTracks() = runTest {
        val r = library.children("owned", 0, 10)[2]
        assertEquals("Album 2", r.mediaMetadata.title.toString())
        assertTrue(r.mediaMetadata.isBrowsable == true && r.mediaMetadata.isPlayable == false)
        val inside = library.children(r.mediaId, 0, 10)
        assertEquals("Play from here", inside.first().mediaMetadata.title.toString())
        assertEquals(listOf(10L, 11L), inside.drop(1).map { PlaybackService.refOf(it)!!.trackId })
        val (queue, start) = library.queueFor(inside.first().mediaId)!!
        assertEquals(0, start)
        assertEquals(listOf(2000L, 3000L), queue.map { PlaybackService.refOf(it)!!.trackId })
        assertEquals("Album 2", queue.first().mediaMetadata.title.toString())
    }

    @Test fun playAllPlaysTheListFromTheTopInItsOrder() = runTest {
        val all = library.children("feed:Supporters", 0, 1).single()
        assertEquals(150_000L, PlaybackService.refOf(library.queueFor(all.mediaId)!!.first.first())!!.trackId)
        assertEquals(listOf(1000L, 2000L, 3000L), library.queueFor(library.children("owned", 0, 1).single().mediaId)!!.first.map { PlaybackService.refOf(it)!!.trackId })
    }

    // On the head unit a release's play failed: naming its queue parsed "release:…" as a URL and threw.
    @Test fun aQueueIsNamedByItsList() = runTest {
        assertEquals("Playing from your collection", library.sourceOf(library.children("owned", 0, 1).single().mediaId))
        assertEquals("Playing from your feed", library.sourceOf(library.children("feed:Supporters", 0, 1).single().mediaId))
        val inside = library.children(library.children("owned", 0, 2)[1].mediaId, 0, 1).single()
        assertEquals("Playing from your collection", library.sourceOf(inside.mediaId))
    }

    @Test fun anEmptyListBeingReadSaysSo() = runTest {
        reading = true
        assertEquals("Reading your wishlist…", library.children("wishlist", 0, 10).single().mediaMetadata.title.toString())
    }

    @Test fun anEmptyListSaysWhyInsteadOfShowingNothing() = runTest {
        val note = library.children("wishlist", 0, 10).single()
        assertEquals("Nothing here yet.", note.mediaMetadata.title.toString())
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
