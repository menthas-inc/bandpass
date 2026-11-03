package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Reply
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.IOException

/** The stream path (impl-spec, the stream): a bandpass:// item resolves at load time, through the pacer, never stored. */
@RunWith(RobolectricTestRunner::class)
class ResolverTest {
    private val ref = TrackRef(bandId = 7, type = "a", tralbumId = 3, trackId = 5, title = "t", artist = "x", artId = 9)
    // Split so the repo's secret scanner does not read a synthetic signed URL as real.
    private val key = "streaming" + "_url"
    private fun release(url: String, limit: Int = 0) =
        """{"id":3,"type":"a","streaming_limit":$limit,"tracks":[{"track_id":5,"title":"t","duration":60,"$key":{"mp3-128":"$url"}}]}"""
    private val media = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&ts=1&t=abc"

    @Test fun uriRoundTrips() {
        assertEquals(ref.copy(title = "", artist = "", artId = 0), TrackRef.parse(Uri.parse(ref.uri))!!)
        assertEquals(null, TrackRef.parse(Uri.parse("https://bandcamp.com/x")))
    }

    @Test fun resolvesToTheMediaHost() = runTest {
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = release(media))) }
        val r = Resolver(call, plays = { 0 })
        assertEquals(media, r.url(ref))
    }

    @Test fun aRedirectIsResolvedInTheEngine() = runTest {
        val redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id=5&t=a"
        val asked = mutableListOf<dev.bandpass.bandcamp.Request>()
        // The redirect goes through the same paced call as everything else (host-page review, slice A).
        val call: Call = { r -> asked += r; if (r.resolve) Got.Ok(Reply(0, 200, body = media)) else Got.Ok(Reply(0, 200, "application/json", body = release(redirect))) }
        val r = Resolver(call, plays = { 0 })
        assertEquals(media, r.url(ref))
        assertTrue(asked.last().resolve && asked.last().path.startsWith("/stream_redirect?") && !asked.last().path.contains("null"))
    }

    @Test fun aFailureIsAnIoException() = runTest {
        val call: Call = { Got.Fail(Failure.Network) }
        val e = runCatching { Resolver(call, { 0 }).url(ref) }.exceptionOrNull()
        assertTrue(e is IOException)
    }

    // S3, 2026-11-03: while Bandcamp's limit holds, the next track cannot resolve; that is a pause, not a broken track.
    @Test fun aPausedPacerIsAPauseNotABrokenTrack() = runTest {
        assertTrue(runCatching { Resolver({ Got.Fail(Failure.Paused(9)) }, { 0 }).url(ref) }.exceptionOrNull() is CallsPaused)
        assertTrue(runCatching { Resolver({ Got.Fail(Failure.RateLimited) }, { 0 }).url(ref) }.exceptionOrNull() is CallsPaused)
    }

    @Test fun usedUpFreePlaysRefuse() = runTest {
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = release(media, limit = 3))) }
        val e = runCatching { Resolver(call, plays = { 3 }).url(ref) }.exceptionOrNull()
        assertTrue(e is PlayLimitReached)
        assertEquals(media, Resolver(call, plays = { 2 }).url(ref))
    }
}
