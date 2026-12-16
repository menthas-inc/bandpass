package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.Releases
import dev.bandpass.bandcamp.Request
import dev.bandpass.feed.Picks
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
    /** Spec 036: told, from the loader's thread, which track was served when it is not the ref's own: its id, its title (empty if not known) and the word. */
    var served: (TrackRef, Picks.Served, String) -> Unit = { _, _, _ -> },
) {
    private data class Held(val streams: Map<Long, String>, val limit: Int, val at: Long, val tracks: List<dev.bandpass.bandcamp.ReleaseTrack> = emptyList(),
        /** What was served for an item's uri, while the release is held: a source opened again mid-play is the same track. */
        val served: MutableMap<String, Picks.Served> = HashMap())
    private val held = LinkedHashMap<String, Held>()

    /** A new play of [ref]'s item begins (or the old one is over): the next open of it is chosen afresh, by the pick and the limit. */
    fun forget(ref: TrackRef) { synchronized(held) { held[ref.releaseKey]?.served?.remove(ref.uri) } }

    suspend fun url(ref: TrackRef): String {
        val release = synchronized(held) { held[ref.releaseKey]?.takeIf { clock() - it.at < KEEP_MS } } ?: fetch(ref)
        // AC-3: the pick, else the featured track, else the first that streams; one that is used up is passed over as one that does not stream. Never a skip for a pick.
        val again = synchronized(held) { release.served[ref.uri] }
        val tries = if (again != null) listOf(again) else Picks.candidates(ref, release.tracks, release.streams.keys)
        val use = tries.firstOrNull { PlayRules.mayPlay(release.limit, plays(it.id)) } ?: tries.firstOrNull() ?: Picks.Served(ref.trackId, ref.how)
        if (!PlayRules.mayPlay(release.limit, plays(use.id))) throw PlayLimitReached()
        val url = release.streams[use.id] ?: throw IOException("no stream")
        synchronized(held) { release.served[ref.uri] = use }
        if (use.id != ref.trackId || use.how != ref.how) served(ref, use, release.tracks.firstOrNull { it.id == use.id }?.title.orEmpty())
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
        return Held(Releases.streams(body), limit, clock(), parsed?.tracks.orEmpty()).also { h ->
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
