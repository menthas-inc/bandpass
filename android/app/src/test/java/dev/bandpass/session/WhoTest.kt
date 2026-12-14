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
        val id = (Who.fanId(call) as Got.Ok).value
        assertEquals((Session.current.value as Session.State.In).fanId, id)
        assertEquals(Got.Ok(id), Who.fanId(call))
        assertEquals(1, asked)
    }

    @Test fun aLapsedAnswerMarksTheSessionLapsed() = runTest {
        Session.forget()
        assertEquals(Got.Fail(Failure.LoggedOut), Who.fanId { Got.Ok(Reply(0, 200, "application/json", body = """{"error":true}""")) })
        assertEquals(Got.Fail(Failure.LoggedOut), Who.fanId { Got.Fail(Failure.Network) })                  // lapsed stays lapsed, asking nothing
        assertEquals(Session.State.Lapsed, Session.current.value)
    }

    @Test fun aRefusalLeavesItUnknown() = runTest {
        Session.forget()
        assertEquals(Got.Fail(Failure.RateLimited), Who.fanId { Got.Fail(Failure.RateLimited) })
        assertEquals(Session.State.Unknown, Session.current.value)
        // The audit, 2026-12-14: no connection is said as that, where a press used to end with no word at all.
        assertEquals(Got.Fail(Failure.Network), Who.fanId { Got.Fail(Failure.Network) })
    }
}
