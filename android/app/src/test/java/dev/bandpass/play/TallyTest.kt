package dev.bandpass.play

import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertTrue

/** 038 AC-11: the moved track is logged once between the two devices. */
class TallyTest {
    @Test fun theMovedTracksSecondsAndMarkAreSetAfterTheChangeHasClearedThem() {
        val t = Tally()
        t.bring(2, Moved(30, true))
        t.transition(2)                                        // the track change clears what the last track earned, then what came along is set
        assertTrue(t.heardFor == 2L && t.playedS == 30)
        t.transition(3); assertTrue(t.heardFor == -1L && t.playedS == 0)
    }

    @Test fun aMoveForAnotherTrackBringsNothingNorDoesOneNotHeardThere() {
        val t = Tally(); t.bring(9, Moved(30, true))
        t.transition(2); assertTrue(t.heardFor == -1L && t.playedS == 0)
        t.bring(2, Moved(0, false)); t.transition(2); assertEquals(-1L, t.heardFor)
    }

    @Test fun carryGivesWhatThisDeviceEarnedAndHandedOverTakesItOutOfTheListenRow() {
        val t = Tally(); t.transition(2); t.heardFor = 2; t.playedS = 34
        assertEquals(Moved(34, true), t.carry(2))
        assertEquals(Moved(0, false), t.carry(null))
        t.handedOver()
        val row = dev.bandpass.play.PlayRules.listen(ref(2), t.heardFor == 2L, t.playedS, true, 1L, 200)
        assertNull(row)                                          // what played went along: no listen row is written here
    }
}
