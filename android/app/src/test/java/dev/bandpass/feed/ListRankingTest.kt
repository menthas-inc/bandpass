package dev.bandpass.feed

import org.junit.Assert.assertEquals
import org.junit.Test

/** Owned, Wishlist, artist and label lists (feature spec items 7 and 10), ported from src/collection/rank.ts's cases. */
class ListRankingTest {
    private data class I(override val key: String, override val albumId: Long = 0, override val supporters: Int = -1, override val purchasable: Boolean = true, override val hidden: Boolean = false) : Rankable {
        override val type get() = key.take(1)
    }
    // In the list's own order (purchase, date added, newest release).
    private val items = listOf(I("a1", supporters = 4), I("t2", albumId = 1, supporters = 9, purchasable = false), I("a3"), I("a4", supporters = 4))
    private fun keys(r: ListRanked<I>) = r.items.map { it.key }
    private val none = Known()

    @Test fun positionKeepsTheListsOrderAndReversedTurnsIt() {
        assertEquals(listOf("a1", "t2", "a3", "a4"), keys(ListRanking.rank(items, ListSelection(), none)))
        assertEquals(listOf("a4", "a3", "t2", "a1"), keys(ListRanking.rank(items, ListSelection(reversed = true), none)))
    }

    @Test fun supportersMostFirstUnknownLastEitherWayTiesByPosition() {
        assertEquals(listOf("t2", "a1", "a4", "a3"), keys(ListRanking.rank(items, ListSelection(ListOrder.Supporters), none)))
        assertEquals(listOf("a1", "a4", "t2", "a3"), keys(ListRanking.rank(items, ListSelection(ListOrder.Supporters, reversed = true), none)))
        // A buyer list read for a slow order stands in where the list itself has no count (artist and label pages).
        val read = Known(buyers = mapOf("a3" to listOf(1L, 2L, 3L, 4L, 5L, 6L)))
        assertEquals(listOf("t2", "a3", "a1", "a4"), keys(ListRanking.rank(items, ListSelection(ListOrder.Supporters), read)))
    }

    @Test fun fansYouFollowCountsAlbumBuyersForATrackUnknownLast() {
        val k = Known(followedFans = setOf(1, 2), buyers = mapOf("a1" to listOf(1L), "t2" to listOf(2L), "a4" to emptyList()))
        val r = ListRanking.rank(items, ListSelection(ListOrder.Following), k)
        assertEquals(listOf("t2", "a1", "a4", "a3"), keys(r))
        assertEquals(2, r.following["t2"])
        assertEquals(1, r.unknown)
    }

    /** 026 AC-2: Your taste on Owned, Wishlist and a band's list: both ways, unscored last, a track by its album. */
    @Test fun yourTasteBothWaysUnscoredLastAndATrackByItsAlbum() {
        val k = Known(taste = mapOf("a1" to 200, "a4" to 800, "t2" to 999))                          // t2 is a track of album 1
        assertEquals(listOf("a4", "a1", "t2", "a3"), keys(ListRanking.rank(items, ListSelection(ListOrder.Taste), k)))
        assertEquals(listOf("a1", "t2", "a4", "a3"), keys(ListRanking.rank(items, ListSelection(ListOrder.Taste, reversed = true), k)))
        assertEquals(listOf("a1", "t2", "a3", "a4"), keys(ListRanking.rank(items, ListSelection(ListOrder.Taste), none)))
        assertEquals(1, ListRanking.rank(items, ListSelection(ListOrder.Taste), k).unknown)
    }

    /** The person, 2026-12-05: "add random sort to all feed as well". One shuffle a seed, every item kept; a new seed, a new shuffle. */
    @Test fun randomShufflesBySeedAndKeepsEveryItem() {
        val many = (1..30).map { I("a$it") }
        val one = keys(ListRanking.rank(many, ListSelection(ListOrder.Random, seed = 7), none))
        assertEquals(one, keys(ListRanking.rank(many, ListSelection(ListOrder.Random, seed = 7), none)))
        assertEquals(many.map { it.key }.sorted(), one.sorted())
        assert(one != many.map { it.key }) { one }
        assert(one != keys(ListRanking.rank(many, ListSelection(ListOrder.Random, seed = 8), none))) { one }
    }

    @Test fun filtersCombineAndCountAlone() {
        val k = Known(owned = setOf("a1"), heard = setOf("a3"))
        assertEquals(listOf("a1", "a3", "a4"), keys(ListRanking.rank(items, ListSelection(albumsOnly = true), k)))
        assertEquals(listOf("a1", "a3", "a4"), keys(ListRanking.rank(items, ListSelection(purchasable = true), k)))
        assertEquals(listOf("t2", "a3", "a4"), keys(ListRanking.rank(items, ListSelection(notOwned = true), k)))
        assertEquals(listOf("a1", "t2", "a4"), keys(ListRanking.rank(items, ListSelection(unheardOnly = true), k)))
        assertEquals(listOf("a4"), keys(ListRanking.rank(items, ListSelection(albumsOnly = true, notOwned = true, unheardOnly = true), k)))
        assertEquals(ListCounts(albums = 3, purchasable = 3, notOwned = 3, unheard = 3), ListRanking.rank(items, ListSelection(), k).counts)
    }

    @Test fun privateOnlyKeepsWhatTheFanKeepsPrivateOrHidden() {
        val mixed = items + I("a5", hidden = true)
        assertEquals(listOf("a5"), keys(ListRanking.rank(mixed, ListSelection(hiddenOnly = true), none)))
        assertEquals(1, ListRanking.rank(mixed, ListSelection(), none).counts.hidden)
    }

    /** The shared contract: a track whose album was heard reads heard. */
    @Test fun aTrackOfAHeardAlbumReadsHeard() {
        val k = Known(heard = setOf("a1"))
        assertEquals(listOf("a3", "a4"), keys(ListRanking.rank(items, ListSelection(unheardOnly = true), k)))
        assertEquals(2, ListRanking.rank(items, ListSelection(), k).counts.unheard)
    }
}
