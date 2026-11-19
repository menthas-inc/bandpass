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

    /** 021: a queue saved before a ref had an origin still decodes, and one saved with it keeps it. */
    @Test fun anOriginIsKeptAndAnOlderQueueStillReads() {
        val old = SavedQueue.decode("""{"source":"Playing from your feed","items":[{"bandId":7,"type":"a","tralbumId":3,"trackId":5}],"index":0,"positionMs":0}""")!!
        assertEquals("", old.items.single().origin)
        val withOrigin = q.copy(items = q.items.map { it.copy(origin = Origins.FOR_YOU) })
        assertEquals(Origins.FOR_YOU, SavedQueue.decode(withOrigin.encode())!!.items.first().origin)
    }

    @Test fun holdsNoUrl() = assertFalse(q.encode().contains("http"))
}
