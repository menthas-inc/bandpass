package dev.bandpass.play

import android.net.Uri
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Collections
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.Releases
import dev.bandpass.bandcamp.Request
import dev.bandpass.feed.Picks
import kotlinx.coroutines.launch
import java.io.IOException

/** Calls are paused until [until] (0: not known), by [why]. */
class CallsPaused(val until: Long, val why: dev.bandpass.bandcamp.Pause) : IOException("calls paused")
/** No connection, or one too slow to answer: the queue waits for the network rather than skipping (the subway, 2026-12-13). */
class Offline : IOException("offline")

/**
 * A track's stream at load time (impl-spec, the stream): the release's details through the pacer (owned music: the owner's purchase, at MP3 V0), the track's signed URL,
 * the redirect read without cookies (the owner's with the login's, falling back to 128 if refused), every call through the pacer. Held in memory for minutes, never stored or logged (AC-2).
 */
class Resolver(
    private val call: Call,
    private val clock: () -> Long = System::currentTimeMillis,
    /** Where a release read for its stream is kept, so its album opens from the cache. */
    private val keep: suspend (Release) -> Unit = {},
    /** The owned purchase to ask [TrackRef]'s streams of (they come as MP3 V0), or null: not owned, a guest, or the owned list never read. */
    private val owned: suspend (TrackRef) -> dev.bandpass.bandcamp.Owned? = { null },
    /** Where the album page's details are read after the stream is out (owned music), so the sound never waits for them. */
    private val background: kotlinx.coroutines.CoroutineScope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO),
    /** Spec 036: told, from the loader's thread, which track was served when it is not the ref's own: its id, its title (empty if not known) and the word. */
    var served: (TrackRef, Picks.Served, String) -> Unit = { _, _, _ -> },
) {
    private data class Held(val streams: Map<Long, String>, val at: Long, val tracks: List<dev.bandpass.bandcamp.ReleaseTrack> = emptyList(),
        /** The streams are the owner's (MP3 V0): their redirect needs the login's cookies, and a refusal falls back to the 128 ones. */
        val owner: Boolean = false,
        /** What was served for an item's uri, while the release is held: a source opened again mid-play is the same track. */
        val served: MutableMap<String, Picks.Served> = HashMap())
    private val held = LinkedHashMap<String, Held>()

    /** A new play of [ref]'s item begins (or the old one is over): the next open of it is chosen afresh, by the pick. */
    fun forget(ref: TrackRef) { synchronized(held) { held[ref.releaseKey]?.served?.remove(ref.uri) } }

    suspend fun url(ref: TrackRef): String {
        val release = synchronized(held) { held[ref.releaseKey]?.takeIf { clock() - it.at < KEEP_MS } } ?: fetch(ref)
        // AC-3: the pick, else the featured track, else the first that streams. Never a skip for a pick.
        val again = synchronized(held) { release.served[ref.uri] }
        val tries = if (again != null) listOf(again) else Picks.candidates(ref, release.tracks, release.streams.keys)
        val use = tries.firstOrNull() ?: Picks.Served(ref.trackId, ref.how)
        val url = release.streams[use.id] ?: throw IOException("no stream")
        synchronized(held) { release.served[ref.uri] = use }
        if (use.id != ref.trackId || use.how != ref.how) served(ref, use, release.tracks.firstOrNull { it.id == use.id }?.title.orEmpty())
        val u = Uri.parse(url)
        if (u.scheme == "https" && u.host?.endsWith(".bcbits.com") == true) return url
        // A signed redirect on bandcamp.com: read natively (the page cannot, CORS), so the player only meets the media host.
        // The owner's own redirect is asked with the login's cookies; refused (or landing off the media host) the release plays its 128 streams instead.
        val path = u.encodedPath + (u.encodedQuery?.let { "?$it" } ?: "")
        val target = when (val r = call(Request(path, resolve = true, asOwner = release.owner))) {
            is Got.Ok -> r.value.body.takeIf { r.value.status in 200..299 } ?: if (r.value.status == 0) throw Offline() else if (release.owner) null else throw IOException("redirect ${r.value.status}")
            is Got.Fail -> if (release.owner && r.failure.let { it is Failure.Http || it == Failure.Shape || it == Failure.LoggedOut }) null else throw failed(r.failure)
        }
        if (target == null || Uri.parse(target).let { it.scheme != "https" || it.host?.endsWith(".bcbits.com") != true }) {
            if (release.owner) { fetch(ref, ownerFirst = false); return url(ref) }
            throw IOException("redirect off the media host")
        }
        return target
    }

    private suspend fun fetch(ref: TrackRef, ownerFirst: Boolean = true): Held {
        // Music the person owns streams as MP3 V0 from their own collection call; tralbum_details says 128 to everybody. Anything but "offline or paused" falls back to it.
        if (ownerFirst) owned(ref)?.let { o ->
            when (val r = Collections.fetchOwn(call, o)) {
                is Got.Fail -> if (r.failure == Failure.Network || r.failure == Failure.RateLimited || r.failure is Failure.Paused) throw failed(r.failure)
                is Got.Ok -> if (Picks.candidates(ref, r.value.tracks, r.value.streams.keys).firstOrNull()?.let { it.id in r.value.streams } == true) {
                    if (!o.cached) keepDetails(ref)
                    return Held(r.value.streams, clock(), r.value.tracks, owner = true).also { h -> hold(ref, h) }
                }
            }
        }
        val body = when (val r = Releases.fetch(call, ref.type, ref.tralbumId, ref.bandId)) { is Got.Ok -> r.value; is Got.Fail -> throw failed(r.failure) }
        val parsed = (Releases.parse(body) as? Got.Ok)?.value
        parsed?.let { keep(it) }
        return Held(Releases.streams(body), clock(), parsed?.tracks.orEmpty()).also { h -> hold(ref, h) }
    }

    private val detailing = HashSet<String>()

    /** The album page still opens with no connection: its details are read after the stream is out, once a release, and kept. A failure here is silent. */
    private fun keepDetails(ref: TrackRef) {
        if (!synchronized(detailing) { detailing.add(ref.releaseKey) }) return
        background.launch {
            try { (Releases.fetch(call, ref.type, ref.tralbumId, ref.bandId) as? Got.Ok)?.let { b -> (Releases.parse(b.value) as? Got.Ok)?.let { keep(it.value) } } }
            finally { synchronized(detailing) { detailing.remove(ref.releaseKey) } }
        }
    }

    private fun hold(ref: TrackRef, h: Held) = synchronized(held) { held[ref.releaseKey] = h; while (held.size > 20) held.remove(held.keys.first()) }

    private fun failed(f: Failure) = when {
        f is Failure.Paused -> CallsPaused(f.until, f.why)
        f == Failure.RateLimited -> CallsPaused(0, dev.bandpass.bandcamp.Pause.Limit)
        f == Failure.Network -> Offline()
        else -> IOException(f.toString())
    }

    private companion object { const val KEEP_MS = 10 * 60_000L }
}
