package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.Releases
import dev.bandpass.bandcamp.Request
import java.io.IOException

class PlayLimitReached : IOException("free plays used up")
/** Calls are paused until [until] (0: not known), by [why]. */
class CallsPaused(val until: Long, val why: dev.bandpass.bandcamp.Pause) : IOException("calls paused")
/** No connection, or one too slow to answer: the queue waits for the network rather than skipping (the subway, 2026-12-13). */
class Offline : IOException("offline")

/**
 * A track's stream at load time (impl-spec, the stream): the release's details through the pacer, the track's signed URL,
 * the redirect read without cookies, every call through the pacer. Held in memory for minutes, never stored or logged (AC-2).
 */
class Resolver(
    private val call: Call,
    private val plays: suspend (trackId: Long) -> Int,
    private val clock: () -> Long = System::currentTimeMillis,
    /** Where a release read for its stream is kept, so its album opens from the cache. */
    private val keep: suspend (Release) -> Unit = {},
) {
    private data class Held(val streams: Map<Long, String>, val limit: Int, val at: Long)
    private val held = LinkedHashMap<String, Held>()

    suspend fun url(ref: TrackRef): String {
        val release = synchronized(held) { held[ref.releaseKey]?.takeIf { clock() - it.at < KEEP_MS } } ?: fetch(ref)
        if (!PlayRules.mayPlay(release.limit, plays(ref.trackId))) throw PlayLimitReached()
        val url = release.streams[ref.trackId] ?: throw IOException("no stream")
        val u = Uri.parse(url)
        if (u.scheme == "https" && u.host?.endsWith(".bcbits.com") == true) return url
        // A signed redirect on bandcamp.com: read natively without cookies (the page cannot, CORS), so the player only meets the media host.
        val path = u.encodedPath + (u.encodedQuery?.let { "?$it" } ?: "")
        val target = when (val r = call(Request(path, resolve = true))) {
            is Got.Ok -> r.value.body.takeIf { r.value.status in 200..299 } ?: throw if (r.value.status == 0) Offline() else IOException("redirect ${r.value.status}")
            is Got.Fail -> throw failed(r.failure)
        }
        if (Uri.parse(target).let { it.scheme != "https" || it.host?.endsWith(".bcbits.com") != true }) throw IOException("redirect off the media host")
        return target
    }

    private suspend fun fetch(ref: TrackRef): Held {
        val body = when (val r = Releases.fetch(call, ref.type, ref.tralbumId, ref.bandId)) { is Got.Ok -> r.value; is Got.Fail -> throw failed(r.failure) }
        val parsed = (Releases.parse(body) as? Got.Ok)?.value
        parsed?.let { keep(it) }
        val limit = parsed?.streamingLimit ?: 0
        return Held(Releases.streams(body), limit, clock()).also { h ->
            synchronized(held) { held[ref.releaseKey] = h; while (held.size > 20) held.remove(held.keys.first()) }
        }
    }

    private fun failed(f: Failure) = when {
        f is Failure.Paused -> CallsPaused(f.until, f.why)
        f == Failure.RateLimited -> CallsPaused(0, dev.bandpass.bandcamp.Pause.Limit)
        f == Failure.Network -> Offline()
        else -> IOException(f.toString())
    }

    private companion object { const val KEEP_MS = 10 * 60_000L }
}
