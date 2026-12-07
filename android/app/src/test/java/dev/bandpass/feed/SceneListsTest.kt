package dev.bandpass.feed

import dev.bandpass.data.FeedItem
import dev.bandpass.data.RecRow
import org.junit.Assert.assertEquals
import org.junit.Test

/** Spec 033 P3: a scene on narrows every list the phone ranks, by taste key, and leaves the other filters' counts as they were. */
class SceneListsTest {
    private val cuts = mapOf("a1" to 100, "a2" to 101, "a3" to 0)
    private val on = SceneOn(cuts, setOf("s100"))

    private data class I(override val key: String, override val albumId: Long = 0) : Rankable {
        override val type get() = key.take(1); override val supporters = -1; override val purchasable = true
    }

    @Test fun aListKeepsWhatItsScenesKeepATrackByItsAlbum() {
        val items = listOf(I("a1"), I("a2"), I("a3"), I("t9", albumId = 1), I("a4"))
        val r = ListRanking.rank(items, ListSelection(), Known(scenes = on))
        assertEquals(listOf("a1", "t9", "a4"), r.items.map { it.key })         // a4 has no answer: kept
        assertEquals(4, r.counts.albums)                                       // the other filters count the whole list
        assertEquals(5, ListRanking.rank(items, ListSelection(), Known()).items.size)
    }

    @Test fun theFeedAndARecListKeepWhatTheirScenesKeep() {
        fun item(key: String) = FeedItem(key = key, type = "a", itemId = key.drop(1).toLong(), bandId = 1, albumId = 0, title = key, artist = "x", artId = 0,
            featuredTrackId = 1, price = 1.0, currency = "EUR", purchasable = true, preorder = false, supporters = 0, streamableTracks = 1, newestStoryDate = 1_790_000_000L,
            kinds = "nr", fans = "", thumbs = "", storyFans = "")
        val feed = Ranking.rank(listOf(item("a1"), item("a2"), item("a3")), Selection(range = Range.All), Facts(nowSeconds = 1_790_000_000L, scenes = on))
        assertEquals(listOf("a1"), feed.items.map { it.key })
        val rows = (1..3).map { RecRow(it, it.toLong(), it.toLong(), "T$it", "A", 55, 5, "r", false) }
        assertEquals(listOf("a1"), Recs.view(rows, RecSelection(), RecFacts(scenes = on)).rows.map { it.row.key })
    }
}
