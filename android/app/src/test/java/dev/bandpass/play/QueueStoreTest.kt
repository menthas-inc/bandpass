package dev.bandpass.play

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/** AC-22: the queue survives a kill as ids and words only, never a URL. */
class QueueStoreTest {
    private val q = SavedQueue(
        source = "Your feed",
        items = listOf(TrackRef(7, "a", 3, 5, "One", "Band", 9), TrackRef(8, "t", 6, 6, "Two", "Other", 10)),
        index = 1, positionMs = 42_000,
    )

    @Test fun roundTrips() = assertEquals(q, SavedQueue.decode(q.encode()))

    @Test fun holdsNoUrl() = assertFalse(q.encode().contains("http"))
}
