package dev.bandpass.feed

import dev.bandpass.play.TrackRef
import dev.bandpass.sync.PickPage
import dev.bandpass.sync.Picked
import dev.bandpass.sync.Wire
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 036 A7: the asks, the answers' shape, the choice and what a list says. */
class PicksTest {
    private val ask = PickAsk("taste")
    private fun keys(vararg n: Int) = n.map { "a$it" }

    @Test fun theBodyIsKeysAndTheMethodAndNothingOfTheFan() {
        assertEquals("""{"keys":["a1","a2"],"by":"taste"}""", Wire.picksBody(keys(1, 2, 1), ask))
        assertEquals("""{"keys":["a1"],"by":"like","seeds":["a9","t4"]}""", Wire.picksBody(keys(1), PickAsk("like", listOf("a9", "t4"))))
        assertEquals("""{"keys":["a1"],"by":"second","radio":0}""", Wire.picksBody(keys(1), PickAsk("second", radio = 0)))     // a radio's id starts at 0
        assertEquals("""{"keys":["a1"],"by":"popular"}""", Wire.picksBody(keys(1), PickAsk("popular", radio = 12)))
        // Refused before it is sent: no keys, a track key, 2,001 keys, like with no seed or eleven, second with no radio, another method.
        assertNull(Wire.picksBody(emptyList(), ask)); assertNull(Wire.picksBody(listOf("t1"), ask)); assertNull(Wire.picksBody((1..2001).map { "a$it" }, ask))
        assertNull(Wire.picksBody(keys(1), PickAsk("like"))); assertNull(Wire.picksBody(keys(1), PickAsk("like", (1..11).map { "a$it" })))
        assertNull(Wire.picksBody(keys(1), PickAsk("second"))); assertNull(Wire.picksBody(keys(1), PickAsk("random")))
        assertEquals(2000, Wire.picksBody((1..2000).map { "a$it" }, ask)!!.let { Regex("\"a\\d+\"").findAll(it).count() })
    }

    @Test fun anAnswerIsCheckedWholeAndAnAlbumNotAskedForIsDropped() {
        val asked = setOf("a1", "a2")
        assertEquals(PickPage(100, mapOf("a1" to 11L)), Wire.picksPage("""{"built_at":100,"picks":[["a1",11],["a3",12]]}""", asked))   // a3 was not asked: dropped
        assertEquals(PickPage(100, emptyMap()), Wire.picksPage("""{"built_at":100,"picks":[]}""", asked))
        assertEquals(PickPage(100, mapOf("a1" to 11L)), Wire.picksPage("""{"built_at":100,"picks":[["a1",11],["a1",12]]}""", asked))
        // Malformed is no answer at all, whatever else in it is sound.
        for (bad in listOf("""{"picks":[]}""", """{"built_at":0,"picks":[]}""", """{"built_at":100}""", """{"built_at":100,"picks":[["a1","11"]]}""", """{"built_at":100,"picks":[["a1",0]]}""",
            """{"built_at":100,"picks":[["a1",1.5]]}""", """{"built_at":100,"picks":[["a1"]]}""", """{"built_at":100,"picks":[["t1",11]]}""", """{"built_at":100,"picks":[["a1",11],"x"]}""",
            """{"built_at":"100","picks":[]}""", "[]", "not json"))
            assertNull(bad, Wire.picksPage(bad, asked))
    }

    @Test fun theListenRowCarriesANinthWordOnlyWhenThereIsOne() {
        val body = Wire.listensBody(listOf(dev.bandpass.data.Listen("t5", 9, 30, "ended", "feed", "a1", 200), dev.bandpass.data.Listen("t6", 10, 30, "ended", "feed", "a1", 200, how = "fit")))
        assertEquals("""{"rows":[["t5",9,30,"ended","feed","phone","a1",200],["t6",10,30,"ended","feed","phone","a1",200,"fit"]]}""", body)
        assertTrue(Wire.sendable(dev.bandpass.data.Listen("t6", 10, 30, "ended", how = "close"), now = 20))
        assertTrue(!Wire.sendable(dev.bandpass.data.Listen("t6", 10, 30, "ended", how = "Ava's radio"), now = 20))        // a name cannot pass as the word
    }

    private class Fake(var answer: (PickAsk, List<String>) -> Picked) { val asked = ArrayList<Pair<PickAsk, List<String>>>(); suspend fun ask(a: PickAsk, k: List<String>): Picked { asked += a to k; return answer(a, k) } }
    private fun ok(vararg p: Pair<String, Long>) = Picked.Ok(PickPage(100, p.toMap()))

    @Test fun picksAreAskedOnceAndAPressBeforeThemStartsOnTheFeaturedTrack() = runTest {
        val f = Fake { _, k -> ok(*k.map { it to it.drop(1).toLong() * 10 }.toTypedArray()) }; val book = PickBook(f::ask)
        // Before the answer: nothing held, so the lead starts on the featured track (AC-6).
        val lead = TrackRef(7, "a", 3, 6, lead = true)
        assertNull(book.of(ask)); assertEquals(lead.copy(how = "featured"), Picks.lead(lead, "taste", book.of(ask)))
        assertEquals(PickNote(), book.load(9, ask, keys(3, 4)))
        assertEquals(30L, book.of(ask)!!["a3"]); assertEquals(TrackRef(7, "a", 3, 6, lead = true, pick = 30, how = "taste"), Picks.lead(lead, "taste", book.of(ask)))
        book.load(9, ask, keys(3, 4, 5)); book.load(9, ask, keys(3, 4, 5))
        assertEquals(listOf(keys(3, 4), keys(5)), f.asked.map { it.second })                // a key held is not asked again
        // Another ask (another list's, or the choice changed) has its own; another fan starts empty.
        book.load(9, PickAsk("like", listOf("a1")), keys(3)); assertEquals(3, f.asked.size); assertNull(book.of(PickAsk("like", listOf("a2"))))
        book.load(10, ask, keys(3)); assertEquals(listOf(30L), listOf(book.of(ask)!!["a3"])); assertEquals(1, book.of(ask)!!.size)
    }

    @Test fun noPicksSaysSoAndTheListKeepsTheFeaturedTrack() = runTest {
        val f = Fake { _, _ -> Picked.Away }; val book = PickBook(f::ask)
        assertEquals(PickNote(Picks.NONE_YET), book.load(9, ask, keys(1)))
        assertEquals(PickNote(Picks.NONE_YET), book.load(null, ask, keys(1)))             // not connected: nobody is asked
        assertEquals(1, f.asked.size)
        f.answer = { _, _ -> Picked.None }; assertEquals(PickNote(Picks.NONE_YET), book.load(9, ask, keys(1)))
        f.answer = { _, _ -> ok() }; assertEquals(PickNote(Picks.NONE_YET), book.load(9, ask, keys(2)))                         // answered, no album with evidence
        assertEquals("No picks yet. Albums start on their featured track.", Picks.NONE_YET)
        f.answer = { _, _ -> ok("a3" to 5) }; assertEquals(PickNote(), book.load(9, ask, keys(3)))
    }

    /** Review 3 and 4: no fan clears what the last fan's was; a later page that fails keeps the picks held and does not say there are none. */
    @Test fun noFanClearsTheOldFansPicksAndAFailedLaterPageKeepsWhatIsHeld() = runTest {
        val f = Fake { _, k -> ok(*k.map { it to 5L }.toTypedArray()) }; val book = PickBook(f::ask)
        book.load(9, ask, keys(3)); assertEquals(5L, book.of(ask)!!["a3"])
        book.load(null, ask, keys(3)); assertNull(book.of(ask))
        book.load(9, ask, keys(3)); assertEquals(2, f.asked.size)                           // asked again: nothing was kept
        val two = Fake { _, k -> if (k.size == Wire.MAX_TASTE) ok(*k.map { it to 5L }.toTypedArray()) else Picked.Away }
        val b2 = PickBook(two::ask)
        assertEquals(PickNote(), b2.load(9, ask, (1..Wire.MAX_TASTE + 1).map { "a$it" }))      // the first page held, the second failed: picks in use, no note
        assertEquals(5L, b2.of(ask)!!["a1"])
    }

    /** A radio played from its tile waits for its picks at most a second (the coordinator's amendment of AC-6); a later answer still serves the next press. */
    @Test fun aPressWaitsForPicksAtMostASecondAndALateAnswerStillLands() = runTest {
        val f = Fake { _, k -> ok(*k.map { it to 5L }.toTypedArray()) }
        val slow = PickBook { a, k -> kotlinx.coroutines.delay(5_000); f.ask(a, k) }
        val a = PickAsk("popular", radio = 0)
        assertNull(slow.loadWithin(this, 1_000, 9, a, keys(3)))
        assertEquals(1_000L, testScheduler.currentTime); assertNull(slow.of(a))           // started with what there was: nothing
        testScheduler.advanceTimeBy(5_000); testScheduler.runCurrent()
        assertEquals(5L, slow.of(a)!!["a3"])                                              // the next press has it
        assertEquals(PickNote(), PickBook(f::ask).loadWithin(this, 1_000, 9, a, keys(3)))  // in time: the note
    }

    @Test fun theStartRulesPerChoice() {
        val lead = TrackRef(7, "a", 3, 6, lead = true)
        assertEquals(lead.copy(pick = TrackRef.FIRST, how = "first"), Picks.lead(lead, "first", null))
        assertEquals(lead.copy(how = "featured"), Picks.lead(lead, "featured", mapOf("a3" to 7L)))
        assertEquals(lead.copy(pick = 7, how = "fit"), Picks.lead(lead, "fit", mapOf("a3" to 7L)))
        assertEquals(lead.copy(pick = 7, how = "close"), Picks.lead(lead, "close", mapOf("a3" to 7L)))
        assertEquals(lead.copy(how = "featured"), Picks.lead(lead, "bought", mapOf("a9" to 7L)))   // no evidence for this album: featured
    }

    @Test fun defaultsAndWhatEachListOffers() {
        assertEquals(Start.Fit, PickList.Like.default); assertEquals(Start.Taste, PickList.ForYou.default)
        assertEquals(listOf(Start.Featured), listOf(PickList.Feed, PickList.Owned, PickList.Wishlist, PickList.Fan, PickList.Artist).map { it.default }.distinct())
        assertEquals(listOf(Start.First, Start.Featured, Start.Taste, Start.Fit), PickList.Like.offers)
        assertTrue(Start.Fit !in PickList.ForYou.offers)                                  // For you has the best fit once, as Your taste
        assertEquals(listOf("taste", "like", null, null), listOf(Start.Taste, Start.Fit, Start.First, Start.Featured).map { it.by })
        assertEquals(listOf(null, "popular", "second"), RadioStart.entries.map { it.by })
        assertEquals(RadioStart.Default, RadioStart.entries.first())
        assertEquals("Closest to the radio", RadioStart.Close.label)
        assertEquals(setOf("fit", "taste", "bought", "featured", "first", "close"), Picks.WORDS)
        assertEquals(Picks.WORDS, (Start.entries.map { it.how } + RadioStart.entries.map { it.how }).toSet())
    }

    @Test fun onlyADebugBuildTakesPlainHttpAndOnlyToTheMacAndLocalhost() {
        val ok = dev.bandpass.Bandpass::serverAllowed
        assertTrue(ok("https://x.example", false)); assertTrue(ok("https://x.example", true))
        for (u in listOf("http://10.0.2.2:8787", "http://localhost:8787", "http://10.0.2.2", "http://localhost/x")) { assertTrue(u, ok(u, true)); assertTrue(u, !ok(u, false)) }
        for (u in listOf("http://example.com", "http://10.0.2.20:1", "http://localhost.evil.com", "http://10.0.2.2.evil.com", "http://127.0.0.1:8787", "ftp://localhost", ""))
            assertTrue(u, !ok(u, true))
    }
}
