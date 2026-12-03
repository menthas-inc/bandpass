package dev.bandpass.feed

import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.data.RecRow
import dev.bandpass.sync.LikeItem
import dev.bandpass.sync.LikePage
import dev.bandpass.sync.Liked
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 020 slice B (AC-8, AC-9, AC-11, AC-22, AC-24 to AC-26): what is asked by, the thin read, the cut on the phone, and the words. */
class LikeTest {
    private fun item(id: Long, band: Long = id, label: Long = 0, k: Long = 3, type: String = "a", track: Long = 5) = LikeItem(type, id, "Album $id", "Artist $band", band, label, 55, track, 10, k)
    private fun page(items: List<LikeItem>, thin: Boolean = false, looked: Long = 37, version: String = "like@020.1") = LikePage(1_700_000_000_000, version, known = looked, looked = looked, thin = thin, items = items)
    private val seed = LikeSeed.release("a", 100, 0, "Colourgrade", "Tirzah")

    // ---- what is asked by ----
    @Test fun aReleaseIsAskedByItsIdAndATrackOfAnAlbumByItsAlbum() {
        assertEquals(listOf("a" to 100L), seed.seeds)
        assertEquals(listOf("t" to 6L), LikeSeed.release("t", 6, 0, "Single", "Tirzah").seeds)
        assertEquals(listOf("a" to 100L), LikeSeed.release("t", 6, 100, "Gravity", "Tirzah").seeds)
        assertEquals("Like Colourgrade by Tirzah", seed.heading)
        assertEquals("Like Colourgrade", LikeSeed.release("a", 100, 0, "Colourgrade", "").heading)
        assertEquals(0L, seed.band)
        // A track playing from inside an album: the album is what is asked by, so the album is what the heading names.
        assertEquals("Like Colourgrade by Tirzah", LikeSeed.release("a", 100, 0, "Gravity", "Tirzah", album = "Colourgrade").heading)
        assertEquals("Like Colourgrade by Tirzah", LikeSeed.release("t", 6, 100, "Gravity", "Tirzah", album = "Colourgrade").heading)
        assertEquals("Like Single by Tirzah", LikeSeed.release("t", 6, 0, "Single", "Tirzah", album = "Somewhere").heading)
    }

    /** 027 AC-12: the heading is the answer's own words for what it answered; with none (an artist, a label, an older server) the phone's own stand. */
    @Test fun theHeadingTakesTheAnswersWordsWhenItHasThem() {
        val track = LikeSeed.release("t", 6, 100, "Gravity", "Tirzah")
        assertEquals("Like Colourgrade by Tirzah", track.named("Colourgrade", "Tirzah").heading)
        assertEquals(track.seeds, track.named("Colourgrade", "Tirzah").seeds)                // what is asked by does not move
        assertEquals("Like Colourgrade", track.named("Colourgrade", "").heading)
        assertEquals(track, track.named("", "Tirzah"))
        val warp = LikeSeed.band(Band(9, "Warp Records", "", 0, Bands.Kind.Label, emptyList(), listOf(BandRelease("a1", "a", 1, "R", "Warp", 0, 9, 1))))
        assertEquals(warp, warp.named("R", "Warp"))                                          // a set's name is the phone's own lookup's
        // The server says what it answered for, and the heading says it as the web's does; when it does not say, the words alone.
        assertEquals("Like the album Colourgrade by Tirzah", track.named("Colourgrade", "Tirzah", "a").heading)
        assertEquals("Like the track Single by Tirzah", track.named("Single", "Tirzah", "t").heading)
        assertEquals("Like the album Colourgrade", track.named("Colourgrade", "", "a").heading)
        assertEquals(warp, warp.named("R", "Warp", "a"))
        // A record opened again before any answer named it has ids and no words.
        assertEquals("Like this", LikeSeed("", "", listOf("a" to 100L)).heading)
    }

    @Test fun theListCarriesTheAnswersWordsForTheSeed() = runTest {
        val a = Asks(listOf(Liked.Ok(page(listOf(item(1))).copy(seedTitle = "Colourgrade", seedArtist = "Tirzah"))))
        val got = a.run(seed) as LikeOutcome.Listed
        assertEquals("Colourgrade" to "Tirzah", got.title to got.artist); assertEquals("", got.what)
        assertEquals(listOf("a1"), got.page?.items?.map { it.key })                          // 026: the whole answer comes with the list, for its orders
        val typed = Asks(listOf(Liked.Ok(page(listOf(item(1))).copy(seedTitle = "Colourgrade", seedType = "a"))))
        assertEquals("a", (typed.run(seed) as LikeOutcome.Listed).what)
        // A thin seed: the words of the answer whose list is drawn.
        val thin = Asks(listOf(Liked.Ok(page(listOf(item(1)), thin = true).copy(seedTitle = "First")), Liked.Ok(page(listOf(item(2))).copy(seedTitle = "Second"))), mapOf(100L to listOf(7L, 8L)))
        assertEquals("Second", (thin.run(seed) as LikeOutcome.Listed).title)
    }

    /** 027 AC-11: a screen draws the list in memory only when it is its own; a link's screen whose seed had a record already moves to that record's. */
    @Test fun aScreenKnowsWhetherTheListInMemoryIsItsOwn() {
        val list = LikeList(seed.heading, seed, id = "x")
        assertEquals(LikeShown.Mine, Like.shown(list, "x"))
        assertEquals(LikeShown.Other, Like.shown(list, "y")); assertEquals(LikeShown.Other, Like.shown(null, "x"))
        val moved = list.copy(from = "m")
        assertEquals(LikeShown.Moved("x"), Like.shown(moved, "m")); assertEquals(LikeShown.Mine, Like.shown(moved, "x")); assertEquals(LikeShown.Other, Like.shown(moved, "y"))
    }

    // ---- what stands over the list (AC-25, AC-26) ----
    @Test fun whatStandsOverTheListFollowsThePress() {
        val utc = java.time.ZoneOffset.UTC; val day = 86_400_000L
        val now = java.time.LocalDateTime.of(2026, 11, 19, 12, 0).toInstant(utc).toEpochMilli()
        val row = RecRow(1, 1, 1, "Album", "Artist", 0, 5, "", false)
        val open = LikeList(seed.heading, seed)
        assertEquals(RecStanding("Finding similar…", list = false), Like.standing(open, 0, now, utc))
        assertEquals(RecStanding("This one is new to Bandpass. Reading who bought it…", list = false), Like.standing(open.copy(asking = Like.THIN), 0, now, utc))
        val listed = open.copy(asking = null, rows = listOf(row), builtAt = now - day)
        assertEquals(RecStanding(null, list = true), Like.standing(listed, 1, now, utc))
        assertEquals(RecStanding("Last built 15 Nov", list = true), Like.standing(listed.copy(builtAt = now - 4 * day), 1, now, utc))
        // The server away: the line with Retry, over that seed's last list when there is one, alone when there is not.
        val away = Like.line(LikeOutcome.None.Away)
        assertEquals(RecStanding(away, list = true, retry = true), Like.standing(listed.copy(line = away, retry = true), 1, now, utc))
        assertEquals(RecStanding(away, list = false, retry = true), Like.standing(open.copy(asking = null, line = away, retry = true), 0, now, utc))
        assertEquals(RecStanding("Finding similar…", list = true), Like.standing(listed.copy(asking = Like.ASKING), 1, now, utc))   // Retry, pressed
        // Every row hidden since the list was drawn.
        assertEquals(RecStanding("Everything similar is already yours or hidden.", list = false), Like.standing(listed, 0, now, utc))
    }

    @Test fun anArtistOrLabelIsAskedByItsTwentyNewestReleasesAndReadsThree() {
        val releases = (1..25L).map { BandRelease("a$it", "a", it, "R$it", "Warp", 0, 9, releasedAt = it * 100) } + BandRelease("t99", "t", 99, "Newest", "Warp", 0, 9, releasedAt = 9_000)
        val s = LikeSeed.band(Band(9, "Warp Records", "", 0, Bands.Kind.Label, emptyList(), releases.shuffled(java.util.Random(1))))
        assertEquals(20, s.seeds.size); assertEquals(listOf("t" to 99L, "a" to 25L, "a" to 24L), s.seeds.take(3))
        assertEquals(s.seeds.take(3), s.readable)                                           // three buyer lists at most (AC-9)
        assertEquals("Like Warp Records", s.heading); assertEquals(9L, s.band)
        assertEquals(listOf("a" to 100L), seed.readable)
    }

    // ---- the ask and the thin read ----
    private class Asks(var answers: List<Liked>, val lists: Map<Long, List<Long>?> = emptyMap(), val fails: Map<Long, Failure> = emptyMap()) {
        val asked = ArrayList<Pair<List<Pair<String, Long>>, List<Long>>>(); val read = ArrayList<Pair<String, Long>>(); val said = ArrayList<String>()
        suspend fun run(seed: LikeSeed, me: Long? = null, cut: (LikePage) -> List<RecRow> = { p -> Like.rows(p, seed, emptySet(), emptySet()) }) = Like.ask(seed, me,
            like = { s, b -> asked += s to b; answers[minOf(asked.size - 1, answers.lastIndex)] }, buyers = { t, id -> read += t to id; fails[id]?.let { Got.Fail(it) } ?: lists[id]?.let { Got.Ok(it) } ?: Got.Fail(Failure.Network) }, cut = cut, onThin = { said += "thin" })
    }

    @Test fun aSeedTheServerKnowsIsOneAskAndNoBuyerListIsRead() = runTest {
        val a = Asks(listOf(Liked.Ok(page(listOf(item(1), item(2))))))
        val got = a.run(seed) as LikeOutcome.Listed
        assertEquals(listOf(1L, 2L), got.rows.map { it.albumId }); assertEquals(1_700_000_000_000, got.builtAt); assertEquals("like@020.1", got.origin)
        assertEquals(listOf(listOf("a" to 100L) to emptyList<Long>()), a.asked); assertTrue(a.read.isEmpty()); assertTrue(a.said.isEmpty())
    }

    @Test fun aThinSeedReadsOneBuyerListAndAsksOnceMoreWithItsFirstTwoHundredIds() = runTest {
        val buyers = (1..500L).toList()
        val a = Asks(listOf(Liked.Ok(page(listOf(item(1)), thin = true)), Liked.Ok(page(listOf(item(2).copy(k = 0)), looked = 0))), mapOf(100L to buyers))
        val got = a.run(seed, me = 3) as LikeOutcome.Listed
        assertEquals(listOf("a" to 100L), a.read)                                           // one call, for the id that was sent
        assertEquals(2, a.asked.size); assertEquals(listOf("thin"), a.said)
        assertEquals(200, a.asked[1].second.size); assertEquals(listOf(1L, 2L, 4L, 5L), a.asked[1].second.take(4))   // Bandcamp's order, never the person's own id
        assertEquals(listOf(2L), got.rows.map { it.albumId })                                // the second answer's list
        assertEquals("Fans who bought it also bought this", got.rows[0].reason)
    }

    @Test fun anArtistsThinSeedReadsThreeBuyerListsAndNoMore() = runTest {
        val band = LikeSeed.band(Band(9, "Warp", "", 0, Bands.Kind.Label, emptyList(), (1..25L).map { BandRelease("a$it", "a", it, "R$it", "Warp", 0, 9, it) }))
        val a = Asks(listOf(Liked.Ok(page(emptyList(), thin = true)), Liked.Ok(page(listOf(item(2))))), mapOf(25L to listOf(1L, 2L), 24L to listOf(2L, 3L), 23L to null))
        assertTrue(a.run(band) is LikeOutcome.Listed)
        assertEquals(listOf("a" to 25L, "a" to 24L, "a" to 23L), a.read)
        assertEquals(listOf(1L, 2L, 3L), a.asked[1].second)
    }

    @Test fun theFirstAnswerStandsWhenTheSecondHasNoListOrDidNotComeOrTheBuyerListCouldNotBeRead() = runTest {
        val first = Liked.Ok(page(listOf(item(1)), thin = true))
        for (second in listOf(Liked.Ok(page(emptyList(), thin = true)), Liked.TooMany, Liked.Away)) {
            val a = Asks(listOf(first, second), mapOf(100L to listOf(7L, 8L)))
            assertEquals(listOf(1L), (a.run(seed) as LikeOutcome.Listed).rows.map { it.albumId }); assertEquals(2, a.asked.size)
        }
        val unread = Asks(listOf(first), mapOf(100L to null))
        assertEquals(listOf(1L), (unread.run(seed) as LikeOutcome.Listed).rows.map { it.albumId }); assertEquals(1, unread.asked.size)   // nothing to send: no second ask
        val mineOnly = Asks(listOf(first), mapOf(100L to listOf(3L)))
        mineOnly.run(seed, me = 3); assertEquals(1, mineOnly.asked.size)
    }

    /** The code review: a seed the archive barely knows, its second ask refused, read as "not enough fans" with no Retry. */
    @Test fun whenTheFirstAnswerHasNoListTheSecondAsksOwnFailureIsWhatIsSaid() = runTest {
        val empty = Liked.Ok(page(emptyList(), thin = true))
        for ((second, why) in listOf(Liked.TooMany to LikeOutcome.None.TooMany, Liked.Away to LikeOutcome.None.Away, Liked.Busy to LikeOutcome.None.Busy))
            assertEquals(why, Asks(listOf(empty, second), mapOf(100L to listOf(7L, 8L))).run(seed))
    }

    /** The UX review: a buyer list Bandcamp would not give is said as that, not as Bandpass's data being short. */
    @Test fun aBuyerListThatCouldNotBeReadIsSaidWhenNothingElseCame() = runTest {
        val empty = Liked.Ok(page(emptyList(), thin = true))
        assertEquals(LikeOutcome.Unread(Failure.Shape), Asks(listOf(empty), fails = mapOf(100L to Failure.Shape)).run(seed))
        assertEquals(LikeOutcome.Unread(Failure.Paused(9)), Asks(listOf(empty), fails = mapOf(100L to Failure.Paused(9))).run(seed))
        // A first answer with a list stands over a failed read, as before.
        assertTrue(Asks(listOf(Liked.Ok(page(listOf(item(1)), thin = true))), fails = mapOf(100L to Failure.Shape)).run(seed) is LikeOutcome.Listed)
        assertEquals("Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.", Like.BUYERS_CHANGED)
    }

    @Test fun eachWayOfHavingNoListIsToldApart() = runTest {
        for ((answer, why) in listOf(Liked.Away to LikeOutcome.None.Away, Liked.Refused to LikeOutcome.None.Refused, Liked.TooMany to LikeOutcome.None.TooMany, Liked.NoData to LikeOutcome.None.NoData, Liked.Busy to LikeOutcome.None.Busy))
            assertEquals(why, Asks(listOf(answer)).run(seed))
        // Under five buyers known after the read: not enough; everything owned or hidden: said as that.
        assertEquals(LikeOutcome.None.NotEnough, Asks(listOf(Liked.Ok(page(emptyList(), thin = true))), mapOf(100L to listOf(1L))).run(seed))
        assertEquals(LikeOutcome.None.AllYours, Asks(listOf(Liked.Ok(page(listOf(item(1)))))).run(seed) { p -> Like.rows(p, seed, mine = setOf("a1"), hidden = emptySet()) })
        // A version the play log would not take is no code at all, and the list still stands.
        assertEquals("", (Asks(listOf(Liked.Ok(page(listOf(item(1)), version = "like@1.2.3")))).run(seed) as LikeOutcome.Listed).origin)
    }

    // ---- the cut (AC-11, AC-8) ----
    @Test fun ownedAndHiddenGoBeforeTheCapsAndARowNeedsItsBandAndItsLeadTrack() {
        val p = page(listOf(item(1), item(2), item(3), item(4, band = 0), item(5, track = 0), item(6, type = "t"), item(7)))
        val rows = Like.rows(p, seed, mine = setOf("a2"), hidden = setOf("a3"))
        assertEquals(listOf(1L, 7L), rows.map { it.albumId }); assertEquals(listOf(1, 2), rows.map { it.rank })
        assertTrue(rows.all { it.drawable })
        assertEquals(RecRow(1, 1, 1, "Album 1", "Artist 1", 55, 5, "3 of 37 fans who bought it also bought this", false), rows[0])
    }

    /** 026 AC-8: Your taste sorts the whole answer, before the caps and the cut to what is shown. */
    @Test fun yourTasteSortsTheWholeAnswerBeforeTheCapsAndTheCut() {
        val p = page((1..300L).map { item(it) })
        val taste = mapOf("a300" to 900, "a250" to 950, "a1" to 10)
        val rows = Like.rows(p, seed, emptySet(), emptySet(), taste = taste)
        assertEquals(listOf(250L, 300L, 1L, 2L, 3L), rows.take(5).map { it.albumId })                 // two from past the 200 the list's own order would keep
        assertEquals(200, rows.size); assertEquals((1..200).toList(), rows.map { it.rank })
        assertEquals(listOf(1L, 300L, 250L, 2L), Like.rows(p, seed, emptySet(), emptySet(), taste = taste, reversed = true).take(4).map { it.albumId })
        assertEquals(listOf(1L, 2L, 3L), Like.rows(p, seed, emptySet(), emptySet()).take(3).map { it.albumId })
        // The caps hold in taste order too: a band at the top of taste still shows three a page.
        val crowd = page((1..40L).map { item(it, band = if (it > 30) 9 else it) })
        assertEquals(3, Like.rows(crowd, seed, emptySet(), emptySet(), taste = (31..40L).associate { "a$it" to 900 }).take(20).count { it.bandId == 9L })
        assertEquals(listOf(31L, 32L, 33L), Like.rows(crowd, seed, emptySet(), emptySet(), taste = (31..40L).associate { "a$it" to 900 }).take(3).map { it.albumId })
    }

    @Test fun aLargeCountReadsWithItsSeparatorAsTheWebWritesIt() {   // S6 live pass 2026-11-19: "117 of 1696"
        val rows = Like.rows(page(listOf(item(1).copy(k = 1117)), looked = 21696), seed, mine = emptySet(), hidden = emptySet())
        assertEquals("1,117 of 21,696 fans who bought it also bought this", rows[0].reason)
    }

    @Test fun anArtistsOrLabelsOwnReleasesAreLeftOut() {
        val warp = LikeSeed.band(Band(9, "Warp", "", 0, Bands.Kind.Label, emptyList(), listOf(BandRelease("a100", "a", 100, "R", "Warp", 0, 9, 1))))
        val rows = Like.rows(page(listOf(item(1, band = 9), item(2, band = 4, label = 9), item(3, band = 4, label = 8))), warp, emptySet(), emptySet())
        assertEquals(listOf(3L), rows.map { it.albumId })
        assertEquals(3, Like.rows(page(listOf(item(1, band = 9), item(2, band = 4, label = 9), item(3))), seed, emptySet(), emptySet()).size)   // a release seed leaves no band out
    }

    @Test fun threeABandAndThreeALabelAPageOfTwentyAndTwoHundredKept() {
        // Thirty by one band first, then others: the first page holds three of the band, the rest wait for later pages.
        val crowd = (1..30L).map { item(it, band = 9) } + (101..400L).map { item(it, band = it, label = if (it <= 110) 8 else 0) }
        val rows = Like.rows(page(crowd), seed, emptySet(), emptySet())
        assertEquals(200, rows.size); assertEquals((1..200).toList(), rows.map { it.rank })
        val firstPage = rows.take(20)
        assertEquals(3, firstPage.count { it.bandId == 9L }); assertEquals(listOf(1L, 2L, 3L), firstPage.filter { it.bandId == 9L }.map { it.albumId })
        assertEquals(3, firstPage.count { it.albumId in 101..110 })                          // three of the label's ten
        assertEquals(4L, rows.drop(20).first { it.bandId == 9L }.albumId)                     // what a page turned away leads the band's place on the next
        assertTrue(rows.chunked(20).all { pageOf -> pageOf.count { it.bandId == 9L } <= 3 })
        // A list of one band alone still fills its pages: the caps order a list, they do not empty it.
        assertEquals(30, Like.rows(page((1..30L).map { item(it, band = 9) }), seed, emptySet(), emptySet()).size)
    }

    // ---- the words (AC-25, AC-26, the States) ----
    @Test fun eachStateHasItsOwnSentence() {
        assertEquals("The server did not answer.", Like.line(LikeOutcome.None.Away))
        assertEquals("Too many requests just now. Try again in a minute.", Like.line(LikeOutcome.None.TooMany))
        assertEquals("No data yet. The server builds it overnight.", Like.line(LikeOutcome.None.NoData))
        assertEquals("A Like this is already running.", Like.line(LikeOutcome.None.Busy))   // the phone has no Find similar
        assertEquals("Not enough fans who bought this are in Bandpass's data yet.", Like.line(LikeOutcome.None.NotEnough))
        assertEquals("Everything similar is already yours or hidden.", Like.line(LikeOutcome.None.AllYours))
        assertEquals("Not connected. That token no longer works.", Like.line(LikeOutcome.None.Refused))   // the Sync section's own line
        assertEquals(setOf(LikeOutcome.None.Away, LikeOutcome.None.TooMany, LikeOutcome.None.NoData, LikeOutcome.None.Busy), LikeOutcome.None.entries.filter { it.retry }.toSet())
        assertNull(Like.line(null))
    }
}
