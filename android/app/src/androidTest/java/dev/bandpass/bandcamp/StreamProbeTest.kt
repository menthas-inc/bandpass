package dev.bandpass.bandcamp

import android.net.Uri
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Task A3 (impl-spec, Open call 1): the engine resolves the signed stream redirect to the media host.
 * The page cannot (CORS), so the engine reads it natively without cookies (StreamRedirect).
 */
@RunWith(AndroidJUnit4::class)
class StreamProbeTest {
    @Test fun theEngineResolvesTheRedirectToTheMediaHost() = runBlocking {
        val engine = Engine.get(InstrumentationRegistry.getInstrumentation().targetContext)
        val call: Call = { r -> engine.call(r).let { if (it.status == 0) Got.Fail(Failure.Network) else Got.Ok(it) } }
        // The release the spike used: public, streamable logged out.
        val body = (Releases.fetch(call, "a", 429290614, 858549299) as Got.Ok).value
        val url = Releases.streams(body).values.first()
        // Already on the media host: nothing to resolve, the native player never touches bandcamp.com.
        if (Uri.parse(url).host!!.endsWith(".bcbits.com")) return@runBlocking
        val reply = engine.call(Request(path = url.removePrefix("https://bandcamp.com"), resolve = true))
        val host = Uri.parse(reply.body).host ?: ""
        assertTrue("status=${reply.status} host=$host error=${reply.body.take(200)} from=${Uri.parse(url).host}${Uri.parse(url).path}", reply.status in 200..299 && host.endsWith(".bcbits.com"))
    }
}
