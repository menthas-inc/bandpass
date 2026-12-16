package dev.bandpass

import dev.bandpass.feed.Like
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Spec 020 S6, live pass 2026-11-19: a second link shared inside the half minute was dropped without a word. */
class SharedTest {
    @Test fun aShareIsAnsweredInOrderAndOneTooSoonSaysSo() {
        val t0 = 5_000_000_000L
        assertEquals(Like.LOGGED_OUT, Shared.answer(lapsed = true, connected = true, isLink = true, now = t0))
        // Spec 037: a guest has no account to like from, token or none.
        assertEquals(Like.LOGGED_OUT, Shared.answer(lapsed = false, connected = true, isLink = true, now = t0, guest = true))
        assertEquals(Like.NOT_CONNECTED, Shared.answer(lapsed = false, connected = false, isLink = true, now = t0))
        assertEquals(Like.NOT_A_LINK, Shared.answer(lapsed = false, connected = true, isLink = false, now = t0))
        assertNull(Shared.answer(lapsed = false, connected = true, isLink = true, now = t0))
        assertEquals(Like.SHARED_SOON, Shared.answer(lapsed = false, connected = true, isLink = true, now = t0 + 28_000))
        assertNull(Shared.answer(lapsed = false, connected = true, isLink = true, now = t0 + 31_000))
    }
}
