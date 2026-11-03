package dev.bandpass.session

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

/** The person, 2026-11-03: Following stayed empty after a fresh start, because only a feed refresh learned who they are. */
class WhoTest {
    private val summary = javaClass.classLoader!!.getResource("collection-summary.json")!!.readText()
    private var asked = 0
    private val call: Call = { asked++; Got.Ok(Reply(0, 200, "application/json", body = summary)) }

    @Test fun anUnknownSessionAsksOnceAndRemembers() = runTest {
        Session.forget()
        val id = Who.fanId(call)
        assertEquals((Session.current.value as Session.State.In).fanId, id)
        assertEquals(id, Who.fanId(call))
        assertEquals(1, asked)
    }

    @Test fun aLapsedAnswerMarksTheSessionLapsed() = runTest {
        Session.forget()
        assertEquals(null, Who.fanId { Got.Ok(Reply(0, 200, "application/json", body = """{"error":true}""")) })
        assertEquals(Session.State.Lapsed, Session.current.value)
    }

    @Test fun aRefusalLeavesItUnknown() = runTest {
        Session.forget()
        assertEquals(null, Who.fanId { Got.Fail(Failure.RateLimited) })
        assertEquals(Session.State.Unknown, Session.current.value)
    }
}
