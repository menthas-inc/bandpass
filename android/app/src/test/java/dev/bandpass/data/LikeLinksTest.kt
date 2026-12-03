package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.feed.LikeSeed
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Spec 027 (AC-10, AC-11): the links to the last twenty Like this requests made on this phone. */
@RunWith(RobolectricTestRunner::class)
class LikeLinksTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()
    private var now = 1_000L
    private val links = LikeLinks(db) { now++ }
    private fun album(id: Long) = LikeSeed.release("a", id, 0, "Album $id", "Artist")
    private fun label(releases: List<Long>) = LikeSeed.band(Band(9, "Warp Records", "", 0, Bands.Kind.Label, emptyList(), releases.map { BandRelease("a$it", "a", it, "R$it", "Warp", 0, 9, it) }))
    private suspend fun listed() = links.listed.first().map { it.title }

    @Test fun aRecordIsAnAddressAtThePressAndALinkOnceAnAnswerNamedIt() = runTest {
        val id = links.asked(album(1))
        assertTrue(id, Regex("[0-9a-f]{16}").matches(id))
        assertEquals(LikeLink(id, "a1", "", 0, "", "", 1_000), links.one(id))
        assertEquals(emptyList<String>(), listed())                                  // no words yet: not drawn (the web's rule)
        links.named(id, "Album one", "The Artist", "a")
        assertEquals(listOf("Album one"), listed())
        assertEquals(LikeLink(id, "a1", "a", 0, "Album one", "The Artist", 1_000), links.one(id))   // and what the server said it answered for
        assertEquals(id, links.asked(album(1))); assertEquals("a", links.one(id)!!.kind)            // asked again: that is kept with the words
        assertNull(links.one("0123456789abcdef"))
    }

    @Test fun twentyAreKeptNewestFirstAndASeedAskedAgainMovesUpWithItsIdAndItsWords() = runTest {
        val ids = (1..22L).map { n -> links.asked(album(n)).also { links.named(it, "Album $n", "Artist") } }
        assertEquals((22 downTo 3).map { "Album $it" }, listed())
        assertNull(links.one(ids[0])); assertNull(links.one(ids[1]))                 // the oldest two are gone
        assertEquals(ids[4], links.asked(album(5)))                                  // asked again: the same record
        assertEquals("Album 5", listed().first()); assertEquals(20, listed().size)   // at the top, still named while the server is asked
        assertNotEquals(ids[4], ids[5])
    }

    @Test fun aTrackOfAnAlbumIsItsAlbumsRecordAndASingleIsItsOwn() = runTest {
        val a = links.asked(LikeSeed.release("a", 100, 0, "Colourgrade", "Tirzah"))
        assertEquals(a, links.asked(LikeSeed.release("t", 6, 100, "Gravity", "Tirzah")))
        val single = links.asked(LikeSeed.release("t", 6, 0, "Single", "Tirzah"))
        assertNotEquals(a, single); assertEquals("t6", links.one(single)!!.seeds)
    }

    @Test fun anArtistOrALabelIsOneSeedByItsOwnIdAndIsNamedByThePhone() = runTest {
        val id = links.asked(label(listOf(1, 2, 3)))
        assertEquals(LikeLink(id, "a3,a2,a1", "b", 9, "Warp Records", "", 1_000), links.one(id))
        links.named(id, "Warp Records", "", "a"); assertEquals("b", links.one(id)!!.kind)   // an answer names nothing of a set
        assertEquals(listOf("Warp Records"), listed())                               // the phone's own lookup names it: the answer has no words for a set
        assertEquals(id, links.asked(label(listOf(1, 2, 3, 4))))                     // a new release since: the same link, asked by what is newest now
        assertEquals("a4,a3,a2,a1", links.one(id)!!.seeds); assertEquals(1, listed().size)
    }

    /**
     * A shared or pasted link opens its screen before Bandcamp's search has named the seed. A seed with no record takes that
     * screen's id; one already listed keeps its own record and id, and the screen moves to it: a record is never dropped
     * from under a screen further down the back stack (the lead's review, 2026-12-03).
     */
    @Test fun aLinksScreenIdIsTakenOnlyByASeedWithNoRecordYet() = runTest {
        assertEquals("feedfacefeedface", links.asked(album(1), id = "feedfacefeedface"))
        val old = links.asked(album(2)); links.named(old, "Album two", "Artist")
        assertEquals(old, links.asked(album(2), id = "0123456789abcdef"))
        assertNull(links.one("0123456789abcdef"))
        assertEquals(LikeLink(old, "a2", "", 0, "Album two", "Artist", 1_002), links.one(old))
        assertEquals(1, listed().size)
    }

    @Test fun aRecordReadsBackAsTheSeedItWasAskedBy() = runTest {
        val warp = label(listOf(1, 2, 3))
        assertEquals(warp, LikeLinks.seed(links.one(links.asked(warp))!!))
        val id = links.asked(LikeSeed.release("t", 6, 100, "Gravity", "Tirzah")); links.named(id, "Colourgrade", "Tirzah")
        val back = LikeLinks.seed(links.one(id)!!)
        assertEquals(LikeSeed("Colourgrade", "Tirzah", listOf("a" to 100L)), back); assertEquals("Like Colourgrade by Tirzah", back.heading)
        links.named(id, "Colourgrade", "Tirzah", "a")
        assertEquals("Like the album Colourgrade by Tirzah", LikeLinks.seed(links.one(id)!!).heading)   // opened again, it is headed as it was answered
        // A row of another shape (only this app writes the table) gives nothing to ask by.
        assertEquals(emptyList<Pair<String, Long>>(), LikeLinks.seed(LikeLink("x", "nonsense,a,7", "a", 0, "T", "", 1)).seeds)
    }
}
