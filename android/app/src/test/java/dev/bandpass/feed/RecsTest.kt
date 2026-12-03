package dev.bandpass.feed

import dev.bandpass.data.RecRow
import dev.bandpass.sync.SyncState
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Spec 021 (AC-2, AC-5, AC-6): what a list of recommendations draws, its three filters and its lines. */
class RecsTest {
    private fun row(rank: Int, band: Long = rank.toLong(), new: Boolean = false, title: String = "T$rank", track: Long = 5) =
        RecRow(rank, 100L + rank, band, title, "A", 55, track, "a reason", new)
    private val rows = listOf(row(1), row(2, new = true), row(3), row(4, new = true), row(5))

    @Test fun onlyAnAlbumWithItsTitleBandAndLeadTrackIsDrawnOrCounted() {
        val v = Recs.view(listOf(row(1), row(2, title = ""), row(3, band = 0), row(4, track = 0)), RecSelection(), RecFacts())
        assertEquals(listOf("a101"), v.rows.map { it.row.key }); assertEquals(1, v.total); assertEquals(1, v.drawable)
    }

    @Test fun ownedWishedAndHiddenAlbumsAreLeftOutWhateverTheFilters() {
        val v = Recs.view(rows, RecSelection(), RecFacts(mine = setOf("a101"), hidden = setOf("a102", "t9")))
        assertEquals(listOf("a103", "a104", "a105"), v.rows.map { it.row.key })
        assertEquals(3, v.shown); assertEquals(3, v.total); assertEquals(5, v.drawable)
        assertEquals(RecCounts(unheard = 3, newToMe = 3, newOnly = 1), v.counts)        // each filter alone, over what is left
    }

    @Test fun eachFilterAloneAndTogetherAndThePlayingRowStaysUnderUnheardOnly() {
        val facts = RecFacts(heard = setOf("a101", "a102"), bands = setOf(3L), playing = "a102")
        assertEquals(listOf("a102", "a103", "a104", "a105"), Recs.view(rows, RecSelection(unheardOnly = true), facts).rows.map { it.row.key })
        assertEquals(listOf("a101", "a102", "a104", "a105"), Recs.view(rows, RecSelection(newToMe = true), facts).rows.map { it.row.key })
        assertEquals(listOf("a102", "a104"), Recs.view(rows, RecSelection(newOnly = true), facts).rows.map { it.row.key })
        val all = Recs.view(rows, RecSelection(true, true, true), facts.copy(playing = null))
        assertEquals(listOf("a104"), all.rows.map { it.row.key }); assertEquals(1, all.shown); assertEquals(5, all.total)
        assertEquals(RecCounts(unheard = 3, newToMe = 4, newOnly = 2), all.counts)
        assertEquals(listOf(true, false), Recs.view(rows, RecSelection(), facts).rows.take(3).map { it.heard }.distinct())
        // With no band known as the person's, New to me keeps everything it is given.
        assertEquals(5, Recs.view(rows, RecSelection(newToMe = true), RecFacts()).shown)
    }

    /** 025 AC-19: a track sold on its own is heard, hidden and played by its own key, as a track anywhere else is. */
    @Test fun aTrackRowIsLeftOutHeardHiddenAndPlayedAsATrack() {
        val album = RecRow(1, 9, 7, "Album", "A", 55, 90, "a reason", false)
        val single = RecRow(2, 0, 8, "Single", "B", 56, 9, "a reason", false)
        val both = listOf(album, single)
        assertEquals(listOf("a9", "t9"), Recs.view(both, RecSelection(), RecFacts()).rows.map { it.row.key })
        assertEquals(listOf("a9"), Recs.view(both, RecSelection(), RecFacts(hidden = setOf("t9"))).rows.map { it.row.key })     // Not for me, by the track's key
        assertEquals(listOf("a9"), Recs.view(both, RecSelection(), RecFacts(mine = setOf("t9"))).rows.map { it.row.key })
        assertEquals(listOf(false, true), Recs.view(both, RecSelection(), RecFacts(heard = setOf("t9"))).rows.map { it.heard })
        assertTrue(dev.bandpass.sync.Wire.sendable(dev.bandpass.sync.Hidden("item", single.key)))                              // the set takes it
        val refs = Recs.refs(both, "local@1")
        assertEquals(dev.bandpass.play.TrackRef(7, "a", 9, 90, "Album", "A", 55, lead = true, origin = "local@1"), refs[0])
        assertEquals(dev.bandpass.play.TrackRef(8, "t", 9, 9, "Single", "B", 56, lead = true, origin = "local@1"), refs[1])
        assertEquals(listOf("a9", "t9"), refs.map { it.releaseKey })                                                            // what the heard mark and the playing row go by
    }

    @Test fun theThreeEmptyStatesAreToldApart() {
        assertEquals(RecEmpty.NoList, Recs.view(listOf(row(1, title = "")), RecSelection(), RecFacts()).empty)
        assertEquals(RecEmpty.NothingLeft, Recs.view(listOf(row(1)), RecSelection(), RecFacts(hidden = setOf("a101"))).empty)
        assertEquals(RecEmpty.Filtered, Recs.view(listOf(row(1)), RecSelection(newOnly = true), RecFacts()).empty)
        assertNull(Recs.view(listOf(row(1)), RecSelection(), RecFacts()).empty)
    }

    @Test fun theNoteSaysWhichLineOfTheSpecApplies() {
        val now = 1_800_000_000_000L; val day = 86_400_000L
        val state = SyncState(9, syncedAt = now, recsTag = "t", recsBuiltAt = now - day, recsTriedAt = now)
        fun standing(s: SyncState, drawable: Int) = Recs.standing(s, drawable, now, ZoneOffset.UTC)
        assertEquals(RecStanding(note = null, list = true), standing(state, 3))                                               // fresh
        assertTrue(standing(state.copy(recsBuiltAt = now - 5 * day), 3).note!!.matches(Regex("Last built \\d{1,2} [A-Z][a-z]{2}")))
        val kept = standing(state.copy(recsStanding = SyncState.UNREACHABLE), 3)
        assertTrue(kept.list); assertTrue(kept.note!!.endsWith(", the server did not answer")); assertFalse(kept.retry)
        assertEquals(RecStanding("No list yet.", list = false), standing(state.copy(recsStanding = SyncState.NONE, recsTag = ""), 0))
        assertEquals(RecStanding("No list yet.", list = false), standing(state, 0))                                         // a list, and no album of it can be drawn
        assertEquals(RecStanding("The server did not answer", list = false, retry = true), standing(state.copy(recsStanding = SyncState.UNREACHABLE, recsTag = ""), 0))
        assertEquals(RecStanding(null, list = false, loading = true), standing(SyncState(9), 0))                           // never asked yet
        assertEquals(RecStanding("Not connected. That token no longer works.", list = true), standing(state.copy(error = SyncState.REFUSED), 3))
        assertEquals(RecStanding("This token belongs to another Bandcamp account.", list = false), standing(state.copy(error = SyncState.OTHER), 3))
    }
}
