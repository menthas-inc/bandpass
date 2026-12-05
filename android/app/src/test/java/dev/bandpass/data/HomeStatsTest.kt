package dev.bandpass.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Home's week line (heard, hearted, bought) and History's rows, read from what the phone holds. */
@RunWith(RobolectricTestRunner::class)
class HomeStatsTest {
    private val db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), Db::class.java).allowMainThreadQueries().build()
    @After fun close() = db.close()

    private val week = 1_790_000_000_000L
    private val weekS = week / 1000

    private fun row(list: String, key: String, added: Long, title: String = "C$key") = CollectionRow(
        list = list, key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 70, albumId = 0, artId = 9, featuredTrackId = 0,
        title = title, artist = "Band", supporters = 0, purchasable = true, preorder = false, trackCount = 1, price = 0.0, currency = "",
        added = added, position = 0, fetchedAt = 0,
    )

    @Test fun heardCountsAlbumsOnlyFromTheWindow() = runTest {
        db.play().heard(listOf(Heard("a1", week + 5), Heard("t5", week + 5), Heard("a2", week - 1)))
        assertEquals(listOf(week + 5), db.play().heardAlbumTimes(week).first())
        assertEquals(2, db.play().heardAlbumCount().first())
    }

    @Test fun heartedIsTheWishlistsOwnDatesPlusWhatWasWishedSinceItsRead() = runTest {
        db.collection().upsert(listOf(row("wishlist", "a1", weekS + 10), row("wishlist", "a2", weekS - 10), row("wishlist", "a3", weekS + 10)))
        db.mine().putAll(listOf(Mine("a1", false), Mine("a2", false), Mine("a9", false), Mine("a4", true)))
        // a3 is no longer wished; a9 was wished after the list was read. Never read: only Bandcamp's dates count.
        assertEquals(1, db.collection().heartedSince(weekS).first())
        db.collection().putRead(CollectionRead("wishlist", complete = true, readAt = 1))
        assertEquals(2, db.collection().heartedSince(weekS).first())
    }

    @Test fun boughtIsTheOwnedListsOwnDatesForWhatIsStillOwned() = runTest {
        db.collection().upsert(listOf(row("owned", "a4", weekS + 10), row("owned", "a5", weekS + 10), row("owned", "a6", weekS - 10)))
        db.mine().putAll(listOf(Mine("a4", true), Mine("a6", true), Mine("a7", true)))
        db.collection().putRead(CollectionRead("owned", complete = true, readAt = 1))
        // a7 is not in the list: hidden and private items never are, so the summary alone counts for nothing here.
        assertEquals(1, db.collection().boughtSince(weekS).first())
    }

    @Test fun historyNamesEachHeardAlbumFromWhatThePhoneHolds() = runTest {
        db.play().heard(listOf(Heard("a1", 400), Heard("a2", 300), Heard("a3", 200), Heard("a4", 100), Heard("t9", 500)))
        db.feed().upsert(listOf(feedItem("a1")))
        db.collection().upsert(listOf(row("owned", "a2", 0, title = "Owned two"), row("wishlist", "a2", 0, title = "Owned two")))
        db.recs().replace(listOf(RecRow(0, albumId = 3, bandId = 30, title = "Rec three", artist = "R", artId = 33, trackId = 1, reason = "", isNew = false)))
        val rows = db.play().history().first()
        assertEquals(listOf("a1", "a2", "a3", "a4"), rows.map { it.key })
        assertEquals(listOf("Feed one", "Owned two", "Rec three", null), rows.map { it.title })
        assertEquals(listOf(7L, 70L, 30L, null), rows.map { it.bandId })
        assertEquals(400L, rows.first().at)
    }

    private fun feedItem(key: String) = FeedItem(
        key = key, type = "a", itemId = key.drop(1).toLong(), bandId = 7, albumId = key.drop(1).toLong(), title = "Feed one", artist = "F", artId = 1,
        featuredTrackId = 0, price = 0.0, currency = "", purchasable = true, preorder = false, supporters = 0, streamableTracks = 1,
        newestStoryDate = 0, kinds = "nr", fans = "", thumbs = "",
    )
}
