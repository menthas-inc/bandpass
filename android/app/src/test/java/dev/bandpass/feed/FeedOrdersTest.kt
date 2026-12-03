package dev.bandpass.feed

import dev.bandpass.data.FeedItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The feed's orders, range, filters and Who bought (feature spec item 4; AC-9, AC-10), ported from src/feed/ranking.ts's cases. */
class FeedOrdersTest {
    private val now = 1_790_000_000L
    private fun item(
        key: String, date: Long, supporters: Int = 0, kinds: String = "fp", storyFans: String = "", purchasable: Boolean = true,
        albumId: Long = 0,
    ) = FeedItem(
        key = key, type = key.take(1), itemId = key.drop(1).toLong(), bandId = 1, albumId = albumId, title = key, artist = "x", artId = 0,
        featuredTrackId = 1, price = 1.0, currency = "EUR", purchasable = purchasable, preorder = false, supporters = supporters,
        streamableTracks = 1, newestStoryDate = date, kinds = kinds, fans = storyFans, thumbs = "", storyFans = storyFans,
    )
    // Newest first, as the store hands them over: position is the tie-breaker.
    private val items = listOf(
        item("t1", now - 100, supporters = 3, storyFans = "5"),
        item("a2", now - 200, supporters = 9, kinds = "nr"),
        item("t3", now - 300, supporters = 3, storyFans = "5,6", purchasable = false, albumId = 2),
        item("a4", now - 3 * 86_400, supporters = 1, storyFans = "7"),
    )
    private val facts = Facts(nowSeconds = now)
    private fun keys(r: Ranked) = r.items.map { it.key }

    /** 021 AC-10: Not for me leaves the feed: an item in the set, and a track whose album is, are gone from the rows, the total and every count. */
    @Test fun whatIsInNotForMeIsLeftOutOfTheRowsTheTotalAndTheCounts() {
        val r = Ranking.rank(items, Selection(range = Range.All), facts.copy(hidden = setOf("a2", "t9")))
        assertEquals(listOf("t1", "a4"), keys(r))                     // a2 is hidden, and t3 is a track of album 2
        assertEquals(2, r.total); assertEquals(Counts(unheard = 2, releases = 0, notOwned = 2, purchasable = 2, albums = 1), r.counts)
        assertEquals(listOf(5L, 7L), r.fans.map { it.id })            // Who bought counts only what is left
        assertTrue(Ranking.hides(items[2], setOf("a2"))); assertTrue(!Ranking.hides(items[0], setOf("a2")))
        assertEquals(4, Ranking.rank(items, Selection(range = Range.All), facts).total)
    }

    /** 026 AC-1, AC-2: Your taste, both ways; no score sorts last either way, in the feed's own order; a track of an album goes by its album's score. */
    @Test fun yourTasteSortsByTheFansScoreUnscoredLastAndATrackByItsAlbum() {
        val sel = Selection(order = Order.Taste, range = Range.All)
        val scored = facts.copy(taste = mapOf("t1" to 300, "a2" to 900, "t3" to 5))                  // t3 is a track of album 2: its own number is never read
        assertEquals(listOf("a2", "t3", "t1", "a4"), keys(Ranking.rank(items, sel, scored)))        // the album and its track tie, and keep the feed's order
        assertEquals(listOf("t1", "a2", "t3", "a4"), keys(Ranking.rank(items, sel.copy(reversed = true), scored)))
        assertEquals(listOf("t1", "a2", "t3", "a4"), keys(Ranking.rank(items, sel, facts)))         // no score yet: the feed's own order
        assertEquals(listOf("Your taste", "Closest to your taste first", "Furthest from your taste first"), Order.Taste.let { listOf(it.label, it.forward, it.backward) })
        assertEquals(listOf("a2", "t1", "a2"), listOf(Taste.key("t3", "t", 2), Taste.key("t1", "t", 0), Taste.key("a2", "a", 2)))
        // The one comparator every list of taste uses: scored first, the rest after in the list's order, either way.
        assertEquals(listOf("b", "c", "a", "d"), Taste.order(listOf("a", "b", "c", "d"), false) { mapOf("a" to 1, "b" to 9, "c" to 9)[it] })
        assertEquals(listOf("a", "b", "c", "d"), Taste.order(listOf("a", "b", "c", "d"), true) { mapOf("a" to 1, "b" to 9, "c" to 9)[it] })
    }

    @Test fun newestKeepsTheFeedsOrderAndReversedIsOldestFirst() {
        assertEquals(listOf("t1", "a2", "t3", "a4"), keys(Ranking.rank(items, Selection(), facts)))
        assertEquals(listOf("a4", "t3", "a2", "t1"), keys(Ranking.rank(items, Selection(reversed = true), facts)))
    }

    // The person, 2026-11-06. A shuffle holds still until it is asked again: the queue and the list read it more than once.
    @Test fun randomMixesTheFeedAndHoldsStillUntilTheSeedChanges() {
        val many = (1..30).map { item("a$it", now - it) }
        val first = keys(Ranking.rank(many, Selection(order = Order.Random, seed = 1), facts))
        assertEquals(many.map { it.key }.toSet(), first.toSet())
        assertTrue(first != many.map { it.key })
        assertEquals(first, keys(Ranking.rank(many, Selection(order = Order.Random, seed = 1), facts)))
        assertTrue(first != keys(Ranking.rank(many, Selection(order = Order.Random, seed = 2), facts)))
        // A story arriving doesn't reshuffle what is already there.
        assertEquals(first, keys(Ranking.rank(many + item("a99", now), Selection(order = Order.Random, seed = 1), facts)).filter { it != "a99" })
    }

    @Test fun theRangeHidesOlderItemsAndAllKeepsThem() {
        val day = Ranking.rank(items, Selection(range = Range.Day), facts)
        assertEquals(listOf("t1", "a2", "t3"), keys(day))
        assertEquals(1, day.olderHidden)
        assertEquals(4, Ranking.rank(items, Selection(range = Range.All), facts).items.size)
    }

    @Test fun supportersOrdersByCountTiesByPositionBothWays() {
        assertEquals(listOf("a2", "t1", "t3", "a4"), keys(Ranking.rank(items, Selection(order = Order.Supporters), facts)))
        assertEquals(listOf("a4", "t1", "t3", "a2"), keys(Ranking.rank(items, Selection(order = Order.Supporters, reversed = true), facts)))
    }

    @Test fun fansYouFollowCountsTheItemsBuyersAndItsAlbumsWithUnknownListsLast() {
        val f = facts.copy(followedFans = setOf(5, 6, 8), buyers = mapOf("t1" to listOf(5L), "t3" to listOf(5L), "a2" to listOf(6L, 8L), "a4" to emptyList()))
        val r = Ranking.rank(items, Selection(order = Order.Following), f)
        // t3 is a track of album a2: its count is the union of both lists (5, 6, 8).
        assertEquals(listOf("t3", "a2", "t1", "a4"), keys(r))
        assertEquals(3, r.following["t3"])
        val unknown = Ranking.rank(items, Selection(order = Order.Following), facts.copy(followedFans = setOf(5), buyers = mapOf("t1" to listOf(5L))))
        assertEquals("t1", keys(unknown).first())
        assertEquals(3, unknown.unknownLists)
        // Reversed: fewest first, but what is unknown stays last.
        assertEquals(listOf("t1", "a2", "t3", "a4"), keys(Ranking.rank(items, Selection(order = Order.Following, reversed = true), unknown.let { facts.copy(followedFans = setOf(5), buyers = mapOf("t1" to listOf(5L))) })))
    }

    @Test fun releaseDateNewestFirstUnknownAfterATrackFallsBackToItsAlbum() {
        val f = facts.copy(releaseDates = mapOf("t1" to 10L, "a2" to 30L, "a4" to 20L))
        assertEquals(listOf("a2", "t3", "a4", "t1"), keys(Ranking.rank(items, Selection(order = Order.Released), f)))
        assertEquals(listOf("t1", "a4", "a2", "t3"), keys(Ranking.rank(items, Selection(order = Order.Released, reversed = true), f)))
        val none = Ranking.rank(items, Selection(order = Order.Released), facts)
        assertEquals(4, none.unknownDates)
        assertEquals(listOf("t1", "a2", "t3", "a4"), keys(none))
    }

    @Test fun eachFilterHidesWhatItSaysAndCountsWhatItAloneKeeps() {
        val f = facts.copy(owned = setOf("a2"), heard = setOf("t1"))
        assertEquals(listOf("a2", "t3", "a4"), keys(Ranking.rank(items, Selection(unheardOnly = true), f)))
        assertEquals(listOf("a2"), keys(Ranking.rank(items, Selection(releasesOnly = true), f)))
        assertEquals(listOf("t1", "t3", "a4"), keys(Ranking.rank(items, Selection(notOwned = true), f)))
        assertEquals(listOf("t1", "a2", "a4"), keys(Ranking.rank(items, Selection(purchasable = true), f)))
        assertEquals(listOf("a2", "a4"), keys(Ranking.rank(items, Selection(albumsOnly = true), f)))
        assertEquals(Counts(unheard = 3, releases = 1, notOwned = 3, purchasable = 3, albums = 2), Ranking.rank(items, Selection(), f).counts)
        // They combine.
        assertEquals(listOf("a4"), keys(Ranking.rank(items, Selection(albumsOnly = true, notOwned = true), f)))
    }

    /** The shared contract: a track whose album was heard reads heard, as the album does. */
    @Test fun aTrackOfAHeardAlbumReadsHeard() {
        val f = facts.copy(heard = setOf("a2"))
        assertEquals(listOf("t1", "a4"), keys(Ranking.rank(items, Selection(unheardOnly = true, range = Range.All), f)))
        assertEquals(2, Ranking.rank(items, Selection(), f).counts.unheard)
        assertTrue(Ranking.heard("t3", 2, setOf("a2"))); assertTrue(!Ranking.heard("t3", 0, setOf("a0")))
    }

    @Test fun unheardOnlyNeverHidesWhatIsPlaying() {
        val f = facts.copy(heard = setOf("t1"), playing = "t1")
        assertTrue("t1" in keys(Ranking.rank(items, Selection(unheardOnly = true), f)))
    }

    @Test fun whoBoughtListsStoryFansByCountAndAFanOffHidesWhatOnlyTheyBrought() {
        val r = Ranking.rank(items, Selection(), facts)
        assertEquals(listOf(FanRow(5, 2, true), FanRow(6, 1, true), FanRow(7, 1, true)), r.fans)
        // t3 was also brought by 6, so 5 off hides t1 only; a release story is never a fan's.
        assertEquals(listOf("a2", "t3", "a4"), keys(Ranking.rank(items, Selection(fansOff = setOf(5)), facts)))
        assertEquals(listOf("a2"), keys(Ranking.rank(items, Selection(fansOff = setOf(5, 6, 7)), facts)))
    }

    @Test fun everyoneElseFoldsTheTailPastTheCut() {
        val many = (1..25).map { item("t${100 + it}", now - 1000 - it, storyFans = "${1000 + it}") }
        val r = Ranking.rank(items + many, Selection(), facts, fanCut = 20)
        assertEquals(20, r.fans.size)
        assertEquals(FanRow(5, 2, true), r.fans.first())
        assertEquals(8, r.otherFans) // 3 fans + 25, minus 20
        assertEquals(8, r.otherCount)
        val off = Ranking.rank(items + many, Selection(otherOff = true), facts, fanCut = 20)
        assertEquals(29 - 8, off.items.size)
    }
}
