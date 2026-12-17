package dev.bandpass.play

import org.junit.Test
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.assertTrue
import kotlinx.coroutines.test.runTest

/** 038 AC-11: the moved track is counted once and logged once between the two devices. */
class TallyTest {
    @Test fun theMovedTracksCountSecondsAndMarkAreSetAfterTheChangeHasClearedThem() {
        val t = Tally()
        t.bring(2, Moved(1, 30, true))
        assertEquals(1, t.transition(2))                       // the track change clears what the last track earned, then what came along is set
        assertTrue(t.countedFor == 2L && t.heardFor == 2L && t.playedS == 30)    // so the sound starting counts nothing more
        assertEquals(0, t.transition(3)); assertTrue(t.countedFor == -1L && t.heardFor == -1L && t.playedS == 0)
    }

    @Test fun aMoveForAnotherTrackBringsNothingAndOneNotCountedThereIsCountedHere() {
        val t = Tally(); t.bring(9, Moved(1, 30, true))
        assertEquals(0, t.transition(2)); assertEquals(-1L, t.countedFor)
        t.bring(2, Moved(0, 0, false)); assertEquals(0, t.transition(2)); assertTrue(t.countedFor == -1L && t.heardFor == -1L)
    }

    @Test fun carryGivesWhatThisDeviceEarnedAndHandedOverTakesItOutOfTheListenRow() = runTest {
        val t = Tally(); t.transition(2); t.countedFor = 2; t.heardFor = 2; t.playedS = 34
        assertEquals(Moved(3, 34, true), t.carry(2) { 3 })
        assertEquals(Moved(0, 0, false), t.carry(null) { 3 })
        t.handedOver()
        val row = dev.bandpass.play.PlayRules.listen(ref(2), t.heardFor == 2L, t.playedS, true, 1L, 200)
        assertNull(row)                                          // what played went along: no listen row is written here
    }
}
