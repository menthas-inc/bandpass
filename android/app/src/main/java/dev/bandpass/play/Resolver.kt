package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Releases
import dev.bandpass.bandcamp.Request
import java.io.IOException

class PlayLimitReached : IOException("free plays used up")
class CallsPaused : IOException("calls paused")

/**
 * A track's stream at load time (impl-spec, the stream): the release's details through the pacer, the track's signed URL,
 * the redirect read without cookies, every call through the pacer. Held in memory for minutes, never stored or logged (AC-2).
 */
class Resolver(
    private val call: Call,
    private val plays: suspend (trackId: Long) -> Int,
    private val clock: () -> Long = System::currentTimeMillis,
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
            is Got.Ok -> r.value.body.takeIf { r.value.status in 200..299 } ?: throw IOException("redirect ${r.value.status}")
            is Got.Fail -> throw failed(r.failure)
        }
        if (Uri.parse(target).let { it.scheme != "https" || it.host?.endsWith(".bcbits.com") != true }) throw IOException("redirect off the media host")
        return target
    }

    private suspend fun fetch(ref: TrackRef): Held {
        val body = when (val r = Releases.fetch(call, ref.type, ref.tralbumId, ref.bandId)) { is Got.Ok -> r.value; is Got.Fail -> throw failed(r.failure) }
        val limit = (Releases.parse(body) as? Got.Ok)?.value?.streamingLimit ?: 0
        return Held(Releases.streams(body), limit, clock()).also { h ->
            synchronized(held) { held[ref.releaseKey] = h; while (held.size > 20) held.remove(held.keys.first()) }
        }
    }

    private fun failed(f: Failure) = if (f is Failure.Paused || f == Failure.RateLimited) CallsPaused() else IOException(f.toString())

    private companion object { const val KEEP_MS = 10 * 60_000L }
}
