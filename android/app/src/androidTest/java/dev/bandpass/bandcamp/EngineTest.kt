package dev.bandpass.bandcamp

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/** On the phone, against bandcamp.com (logged out is enough): the bridge round-trips, from any thread. */
@RunWith(AndroidJUnit4::class)
class EngineTest {
    private val engine = Engine.get(InstrumentationRegistry.getInstrumentation().targetContext)

    @Test fun roundTripsJsonFromABackgroundThread(): Unit = runBlocking {
        val r = withContext(Dispatchers.IO) { engine.call(Request(path = "/api/fan/2/collection_summary")) }
        assertEquals(200, r.status)
        Json.parseToJsonElement(r.body) // logged out answers an error object, still JSON
    }

    @Test fun aHostileStringReachesFetchAsData(): Unit = runBlocking {
        val r = engine.call(Request(path = "/api/fan/2/collection_summary?q=\"); alert(1); (\""))
        assertTrue("the call came back, so the script parsed: ${r.status}", r.status > 0)
    }

    @Test fun aReplyThatNeverComesTimesOut(): Unit = runBlocking {
        // The page answers in well over a millisecond, so a 1 ms limit is a reply that never comes.
        val r = engine.call(Request(path = "/api/fan/2/collection_summary"), timeoutMs = 1)
        assertEquals(0, r.status)
        assertEquals(200, engine.call(Request(path = "/api/fan/2/collection_summary")).status) // and the engine still works
    }

    // Seen 2026-11-03: after logging in, the login check reloads a page that had closed for idling; the call timed out.
    @Test fun aReloadAfterThePageClosedStillAnswers(): Unit = runBlocking {
        engine.call(Request(path = "/api/fan/2/collection_summary"))
        withContext(Dispatchers.Main) { engine.closeIdle() }
        engine.reload()
        assertEquals(200, engine.call(Request(path = "/api/fan/2/collection_summary")).status)
    }
}
