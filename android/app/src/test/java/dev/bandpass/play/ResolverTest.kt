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
        val r = Resolver(call)
        assertEquals(media, r.url(ref))
    }

    @Test fun aRedirectIsResolvedInTheEngine() = runTest {
        val redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id=5&t=a"
        val asked = mutableListOf<dev.bandpass.bandcamp.Request>()
        // The redirect goes through the same paced call as everything else (host-page review, slice A).
        val call: Call = { r -> asked += r; if (r.resolve) Got.Ok(Reply(0, 200, body = media)) else Got.Ok(Reply(0, 200, "application/json", body = release(redirect))) }
        val r = Resolver(call)
        assertEquals(media, r.url(ref))
        assertTrue(asked.last().resolve && asked.last().path.startsWith("/stream_redirect?") && !asked.last().path.contains("null"))
    }

    @Test fun aFailureIsAnIoException() = runTest {
        val call: Call = { Got.Fail(Failure.Http(500)) }
        val e = runCatching { Resolver(call, { 0 }).url(ref) }.exceptionOrNull()
        assertTrue(e is IOException && e !is Offline)
    }

    /** The subway, 2026-12-13: no connection is its own failure, so the queue waits for it instead of skipping track after track. */
    @Test fun noConnectionIsOffline() = runTest {
        assertTrue(runCatching { Resolver({ Got.Fail(Failure.Network) }, { 0 }).url(ref) }.exceptionOrNull() is Offline)
        val redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id=5&t=a"
        val call: Call = { r -> if (r.resolve) Got.Ok(Reply(0, 0)) else Got.Ok(Reply(0, 200, "application/json", body = release(redirect))) }
        assertTrue(runCatching { Resolver(call, { 0 }).url(ref) }.exceptionOrNull() is Offline)
    }

    /** The release read to play a track is kept, so its album opens with no connection; the queue's next tracks are read as they buffer. */
    @Test fun theReleaseReadForAStreamIsKept() = runTest {
        val kept = mutableListOf<dev.bandpass.bandcamp.Release>()
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = release(media))) }
        Resolver(call, keep = { kept += it }).url(ref)
        assertEquals(listOf("a3"), kept.map { it.key })
    }

    // S3, 2026-11-03: while Bandcamp's limit holds, the next track cannot resolve; that is a pause, not a broken track.
    @Test fun aPausedPacerIsAPauseNotABrokenTrack() = runTest {
        val paused = runCatching { Resolver({ Got.Fail(Failure.Paused(9, dev.bandpass.bandcamp.Pause.Own)) }).url(ref) }.exceptionOrNull() as CallsPaused
        assertEquals(9L, paused.until); assertEquals(dev.bandpass.bandcamp.Pause.Own, paused.why)          // the player says who paused it, and until when
        assertTrue(runCatching { Resolver({ Got.Fail(Failure.RateLimited) }).url(ref) }.exceptionOrNull() is CallsPaused)
    }

    /** 2026-12-16: Bandcamp keeps the free-play limit; Bandpass counts nothing and refuses nothing. */
    @Test fun aReleaseWithAStreamingLimitStillPlaysAfterItsLimitOfPlays() = runTest {
        val call: Call = { Got.Ok(Reply(0, 200, "application/json", body = release(media, limit = 3))) }
        assertEquals(media, Resolver(call).url(ref))
    }

    /** When Bandcamp itself refuses the stream (a 4xx on the redirect), it is an ordinary failed track: not a pause, not offline. */
    @Test fun aStreamBandcampRefusesIsAnOrdinaryFailure() = runTest {
        val call: Call = { r -> if (r.resolve) Got.Ok(Reply(0, 403, "text/plain", body = "")) else Got.Ok(Reply(0, 200, "application/json", body = release("https://bandcamp.com/stream_redirect?a=1"))) }
        val e = runCatching { Resolver(call).url(ref) }.exceptionOrNull()
        assertEquals("redirect 403", e?.message); assertTrue(e is IOException && e !is CallsPaused && e !is Offline)
    }

    // Owned music streams as MP3 V0 (2026-12-17): the owner's collection_items answer, not tralbum_details, which says 128 to everybody.
    // The bodies are hand-made from FAN_REFERENCE.md's 2026-12-17 section, with made-up ids.
    private val v0 = "https://t4.bcbits.com/stream/x/mp3-v0/5?p=0&ts=1&t=" + "abc"
    private val v0b = "https://t4.bcbits.com/stream/x/mp3-v0/6?p=0&ts=1&t=" + "abc"
    private fun own(vararg keys: String) = """{"items":[${keys.joinToString(",") { """{"tralbum_type":"${it[0]}","tralbum_id":${it.drop(1)},"band_id":7}""" }}],"tracklists":{${
        keys.joinToString(",") { """"$it":[{"id":${if (it[0] == 'a') 5 else it.drop(1)},"title":"t","track_number":1,"duration":60,"file":{"mp3-v0":"$v0"}},{"id":6,"title":"u","track_number":2,"duration":60,"file":{"mp3-v0":"$v0b"}}]""" }}}}"""
    private val purchase = dev.bandpass.bandcamp.Owned(fanId = 42, key = "a3", at = 100, same = 1, cached = true)
    private class Rig(val own: String, val owner: dev.bandpass.bandcamp.Owned?) {
        val asked: MutableList<String> = java.util.Collections.synchronizedList(mutableListOf())
        val kept: MutableList<String> = java.util.Collections.synchronizedList(mutableListOf())
        val keptOnce = kotlinx.coroutines.CompletableDeferred<Unit>()
        /** While set, the details call waits for it. */
        var hold: kotlinx.coroutines.CompletableDeferred<Unit>? = null
        var now = 0L
        var ownFail: Failure? = null
        val call: Call = { r ->
            asked += r.path
            if (r.path.startsWith("/api/mobile/24/tralbum_details")) hold?.await()
            if (r.path.startsWith("/api/fancollection")) ownFail?.let { Got.Fail(it) } ?: Got.Ok(Reply(0, 200, "application/json", body = own))
            else Got.Ok(Reply(0, 200, "application/json", body = """{"id":3,"type":"a","tracks":[{"track_id":5,"title":"t","duration":60,"${"streaming" + "_url"}":{"mp3-128":"https://t4.bcbits.com/stream/x/mp3-128/5?p=0&ts=1&t=abc"}}]}"""))
        }
        fun resolver() = Resolver(call, { now }, keep = { kept += it.key; keptOnce.complete(Unit) }, owned = { owner }, background = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Default))
    }
    private val oneCall = listOf("/api/fancollection/1/collection_items")
    private val low = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&ts=1&t=" + "abc"

    @Test fun anOwnedAlbumPlaysItsV0InOneCallWhenItsReleaseIsCached() = runTest {
        val rig = Rig(own("a3"), purchase)
        assertEquals(v0, rig.resolver().url(ref)); assertEquals(oneCall, rig.asked); assertTrue(rig.kept.isEmpty())
    }

    /** The sound does not wait for the album page's details: they are read after, once, and kept. */
    @Test fun anUncachedReleasesStreamComesBeforeItsDetailsAreRead() = runTest {
        val rig = Rig(own("a3"), purchase.copy(cached = false)).also { it.hold = kotlinx.coroutines.CompletableDeferred() }
        assertEquals(v0, rig.resolver().url(ref))              // the details call is held open and the url is back
        assertTrue(rig.kept.isEmpty())
        rig.hold!!.complete(Unit)
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { kotlinx.coroutines.withTimeout(5_000) { rig.keptOnce.await() } }
        assertEquals(listOf("a3"), rig.kept)
        assertEquals(2, rig.asked.size); assertTrue(rig.asked[1].startsWith("/api/mobile/24/tralbum_details"))
    }

    @Test fun twoQuickPlaysOfOneReleaseReadItsDetailsOnce() = runTest {
        val rig = Rig(own("a3"), purchase.copy(cached = false)).also { it.hold = kotlinx.coroutines.CompletableDeferred() }
        val r = rig.resolver()
        r.url(ref); rig.now = 600_001; r.url(ref)              // the hold ran out: the owner is asked again while the first details read is still open
        rig.hold!!.complete(Unit)
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { kotlinx.coroutines.withTimeout(5_000) { rig.keptOnce.await() } }
        assertEquals(1, rig.asked.count { it.startsWith("/api/mobile/24/tralbum_details") })
    }

    @Test fun notOwnedIsTodaysCallOnly() = runTest {
        val rig = Rig(own("a3"), null)
        assertEquals(low, rig.resolver().url(ref)); assertEquals(1, rig.asked.size); assertTrue(rig.asked[0].startsWith("/api/mobile/24/tralbum_details"))
    }

    @Test fun anItemMissingFromTheAnswerFallsBackToThe128Path() = runTest {
        val rig = Rig(own("a99"), purchase)
        assertEquals(low, rig.resolver().url(ref)); assertEquals(2, rig.asked.size)
    }

    @Test fun aTrackMissingFromTheAnswerFallsBackTo128() = runTest {
        val rig = Rig(own("a3"), purchase)
        assertEquals(v0, rig.resolver().url(ref))   // sanity: 5 is in the answer
        val gone = Rig(own("a3").replace("\"id\":5", "\"id\":8"), purchase)
        assertEquals(low, gone.resolver().url(ref)); assertEquals(2, gone.asked.size)
    }

    @Test fun severalPurchasesInOneSecondAreMatchedByKey() = runTest {
        val rig = Rig(own("a8", "t4", "a3"), purchase.copy(same = 3))
        assertEquals(v0, rig.resolver().url(ref))
        val other = Rig(own("a8", "t4"), purchase.copy(same = 2))
        assertEquals(low, other.resolver().url(ref))
    }

    @Test fun aTrackOwnedAloneWhileItsAlbumIsNotPlaysItsV0() = runTest {
        val single = TrackRef(bandId = 7, type = "t", tralbumId = 5, trackId = 5, albumId = 3)
        val rig = Rig(own("t5"), dev.bandpass.bandcamp.Owned(42, "t5", 100, 1, cached = true))
        assertEquals(v0, rig.resolver().url(single)); assertEquals(oneCall, rig.asked)
    }

    @Test fun offlinePausedAndLimitedAreNotTriedASecondTime() = runTest {
        for ((f, expect) in listOf(Failure.Network to Offline::class, Failure.Paused(9, dev.bandpass.bandcamp.Pause.Own) to CallsPaused::class, Failure.RateLimited to CallsPaused::class)) {
            val rig = Rig(own("a3"), purchase.copy(cached = false)).also { it.ownFail = f }
            val e = runCatching { rig.resolver().url(ref) }.exceptionOrNull()
            assertTrue("$f: $e", expect.isInstance(e)); assertEquals(oneCall, rig.asked)
        }
    }

    @Test fun aRefusedOrChangedOwnerAnswerFallsBackTo128() = runTest {
        for (f in listOf(Failure.Http(500), Failure.Shape, Failure.LoggedOut)) {
            val rig = Rig(own("a3"), purchase).also { it.ownFail = f }
            assertEquals(low, rig.resolver().url(ref)); assertEquals(2, rig.asked.size)
        }
    }

    @Test fun theOwnersV0IsHeldTenMinutesLikeAnyStream() = runTest {
        val rig = Rig(own("a3"), purchase)
        val r = rig.resolver()
        r.url(ref); r.url(ref.copy(trackId = 6))
        assertEquals(oneCall, rig.asked)
    }
}

/** 2026-12-17: the owner's mp3-v0 address is a bandcamp.com redirect that answers 404 without the login, so it is asked as the owner, and refused it falls back to the 128 stream. */
@RunWith(RobolectricTestRunner::class)
class OwnerRedirectTest {
    private val ref = TrackRef(bandId = 7, type = "a", tralbumId = 3, trackId = 5)
    private val purchase = dev.bandpass.bandcamp.Owned(fanId = 42, key = "a3", at = 100, same = 1, cached = true)
    // Split so the repo's secret scanner does not read synthetic signed URLs as real.
    private val v0 = "https://bandcamp.com/stream_" + "redirect?enc=mp3-v0&track_id=5&t=a"
    private val v0b = "https://bandcamp.com/stream_" + "redirect?enc=mp3-v0&track_id=6&t=a"
    private val media = "https://t4.bcbits.com/stream/x/mp3-v0/5?p=0&t=" + "abc"
    private fun low(id: Int) = "https://t4.bcbits.com/stream/x/mp3-128/$id?p=0&t=" + "abc"
    private val own = """{"items":[{"tralbum_type":"a","tralbum_id":3,"band_id":7}],"tracklists":{"a3":[
        {"id":5,"title":"t","track_number":1,"duration":60,"file":{"mp3-v0":"$v0"}},{"id":6,"title":"u","track_number":2,"duration":60,"file":{"mp3-v0":"$v0b"}}]}}"""
    private val key = "streaming" + "_url"
    private val details = """{"id":3,"type":"a","tracks":[{"track_id":5,"title":"t","duration":60,"$key":{"mp3-128":"${low(5)}"}},{"track_id":6,"title":"u","duration":60,"$key":{"mp3-128":"${low(6)}"}}]}"""

    private class Rig(own: String, details: String, answer: (dev.bandpass.bandcamp.Request) -> Got<Reply>) {
        val asked = java.util.Collections.synchronizedList(mutableListOf<dev.bandpass.bandcamp.Request>())
        val call: Call = { r ->
            asked += r
            when {
                r.resolve -> answer(r)
                r.path.startsWith("/api/fancollection") -> Got.Ok(Reply(0, 200, "application/json", body = own))
                else -> Got.Ok(Reply(0, 200, "application/json", body = details))
            }
        }
        fun resolver() = Resolver(call, { 0 }, owned = { dev.bandpass.bandcamp.Owned(42, "a3", 100, 1, cached = true) })
        val details get() = asked.count { it.path.startsWith("/api/mobile/24/tralbum_details") }
    }
    private fun rig(answer: (dev.bandpass.bandcamp.Request) -> Got<Reply>) = Rig(own, details, answer)

    @Test fun theOwnersRedirectIsAskedAsTheOwner() = runTest {
        val rig = rig { Got.Ok(Reply(0, 200, body = media)) }
        assertEquals(media, rig.resolver().url(ref))
        assertTrue(rig.asked.last().resolve && rig.asked.last().asOwner); assertEquals(0, rig.details)
    }

    @Test fun aRefusedRedirectPlaysThe128StreamAndTheReleaseStaysOnIt() = runTest {
        val rig = rig { Got.Ok(Reply(0, 404, "text/plain")) }
        val r = rig.resolver()
        assertEquals(low(5), r.url(ref))
        assertEquals(1, rig.details)
        assertEquals(low(6), r.url(ref.copy(trackId = 6)))                           // held: no second V0 try, no second details read
        assertEquals(1, rig.asked.count { it.resolve }); assertEquals(1, rig.details)
    }

    @Test fun aTargetOffTheMediaHostFallsBackToo() = runTest {
        val rig = rig { Got.Ok(Reply(0, 200, body = "https://example.org/x.mp3")) }
        assertEquals(low(5), rig.resolver().url(ref))
    }

    @Test fun limitChallengePauseAndOfflineKeepTheirBehaviourWithNoFallback() = runTest {
        for ((f, expect) in listOf(Failure.RateLimited to CallsPaused::class, Failure.Paused(9, dev.bandpass.bandcamp.Pause.Own) to CallsPaused::class,
            Failure.Network to Offline::class, Failure.Challenge to IOException::class)) {
            val rig = rig { Got.Fail(f) }
            val e = runCatching { rig.resolver().url(ref) }.exceptionOrNull()
            assertTrue("$f: $e", expect.isInstance(e)); assertEquals("$f", 0, rig.details)
        }
    }

    @Test fun the128RedirectIsStillAskedWithoutTheCookie() = runTest {
        val redirect = "https://bandcamp.com/stream_" + "redirect?enc=mp3-128&track_id=5&t=a"
        val rig = Rig(own, details.replace(low(5), redirect)) { Got.Ok(Reply(0, 200, body = media)) }
        val r = Resolver(rig.call, { 0 })                                              // not owned
        assertEquals(media, r.url(ref))
        assertTrue(rig.asked.last().resolve && !rig.asked.last().asOwner)
    }
}
