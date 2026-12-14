package dev.bandpass.play

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.Releases
import dev.bandpass.data.Db
import dev.bandpass.data.FeedItem
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.ReleaseRow
import dev.bandpass.data.Settings
import dev.bandpass.data.SlowOrder
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Order
import dev.bandpass.ui.FeedEntry
import dev.bandpass.ui.FeedModel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json

/** What the app and the car both need to turn releases into tracks, and the feed into the phone's own order. */
object Tracks {
    private val reading = Mutex()

    /** A release's tracks, or null; [read] says why not. */
    suspend fun releaseOf(db: Db, call: Call, type: String, id: Long, bandId: Long): Release? = (read(db, call, type, id, bandId) as? Got.Ok)?.value

    /** A release's tracks, from a cache under thirty days old, else one call that fills it; asks for the same release share that call. */
    suspend fun read(db: Db, call: Call, type: String, id: Long, bandId: Long): Got<Release> = reading.withLock {
        // One at a time is the pacer's rule anyway; holding the lock means a car's retried ask finds the first answer cached (host-page review).
        db.cache().release("$type$id")?.let { row ->
            val age = System.currentTimeMillis() - row.fetchedAt
            // A track that could not play may since have come out (a preorder's): such a copy holds for a day, not thirty.
            runCatching { Json.decodeFromString(Release.serializer(), row.projection) }.getOrNull()
                ?.takeIf { age < KEEP_MS && (age < DAY_MS || it.tracks.all { t -> t.streamable }) }?.let { return@withLock Got.Ok(it) }
        }
        val body = when (val r = Releases.fetch(call, type, id, bandId)) { is Got.Ok -> r.value; is Got.Fail -> return@withLock r }
        val rel = when (val r = Releases.parse(body)) { is Got.Ok -> r.value; is Got.Fail -> return@withLock r }
        db.cache().putRelease(ReleaseRow(rel.key, Json.encodeToString(Release.serializer(), rel), System.currentTimeMillis()))
        Got.Ok(rel)
    }
    private const val KEEP_MS = 30 * 86_400_000L
    private const val DAY_MS = 86_400_000L

    /** Track id to why it cannot play, from the held releases; a release not held yet says nothing. */
    fun unplayable(tracks: List<PlaylistTrack>, releases: Map<String, Release>, plays: Map<Long, Int>): Map<Long, String> = tracks.mapNotNull { t ->
        val rel = releases["${t.type}${t.tralbumId}"] ?: return@mapNotNull null
        val held = rel.tracks.firstOrNull { it.id == t.trackId }
        when {
            held == null || !held.streamable -> t.trackId to "Unavailable"
            rel.streamingLimit > 0 && (plays[t.trackId] ?: 0) >= rel.streamingLimit -> t.trackId to "Play limit reached"
            else -> null
        }
    }.toMap()

    /** The held releases behind some playlist tracks, by key. */
    suspend fun heldReleases(db: Db, tracks: List<PlaylistTrack>): Map<String, Release> =
        db.cache().releasesFor(tracks.map { "${it.type}${it.tralbumId}" }.distinct())
            .mapNotNull { row -> runCatching { Json.decodeFromString(Release.serializer(), row.projection) }.getOrNull()?.let { row.key to it } }.toMap()

    /** A lead track stands for its album, so the album is shared; a track chosen for itself, or a single, shares that track. */
    fun shareText(ref: TrackRef, releaseTitle: String, pages: dev.bandpass.bandcamp.Pages): String? {
        val album = ref.lead && ref.type == "a"
        val link = (if (album) null else pages.tracks[ref.trackId]) ?: pages.release.ifEmpty { null } ?: return null
        return "${if (album) releaseTitle else ref.title} by ${ref.artist}\n$link"
    }

    /** What to share for a track: one press call, its links read fresh and not kept (AC-2); a failure says why. */
    suspend fun share(call: Call, ref: TrackRef): Got<String> {
        val body = when (val r = Releases.fetch(call, ref.type, ref.tralbumId, ref.bandId)) { is Got.Ok -> r.value; is Got.Fail -> return r }
        return shareText(ref, (Releases.parse(body) as? Got.Ok)?.value?.title ?: ref.album, Releases.pages(body))?.let { Got.Ok(it) } ?: Got.Fail(dev.bandpass.bandcamp.Failure.Shape)
    }

    /** Where an add goes: next, behind what was added before it. */
    fun queueAt(queue: List<TrackRef>, current: Int): Int =
        (current + 1 until queue.size).firstOrNull { !queue[it].queued } ?: queue.size

    /**
     * A press inside an album (the person, 2026-11-17): its tracks go right after the playing item and the rest of the queue stays,
     * so the list it came from carries on after the album. An earlier press in the same album is taken out first, played or not;
     * a list's own row for the album (a lead) stays. Answers the new queue and where the press starts.
     */
    fun insertAlbum(queue: List<TrackRef>, current: Int, refs: List<TrackRef>): Pair<List<TrackRef>, Int> {
        if (current !in queue.indices || refs.isEmpty()) return refs to 0
        val key = refs.first().releaseKey
        fun earlier(r: TrackRef) = r.releaseKey == key && !r.lead
        val before = queue.take(current).filterNot(::earlier) + listOfNotNull(queue[current].takeUnless(::earlier))
        return before + refs + queue.drop(current + 1).filterNot(::earlier) to before.size
    }

    /** The album a queued track belongs to: a track on an album counts as that album. */
    private fun albumOf(r: TrackRef) = if (r.type == "t" && r.albumId > 0) "a${r.albumId}" else r.releaseKey

    /**
     * The player's |<< and >>| (the person, 2026-11-19), as ↑ and ↓ step the run on the web: [delta] 1 answers the first track
     * of the next release in the queue, -1 the start of the release before this one; null with none there.
     */
    fun albumStep(queue: List<TrackRef>, index: Int, delta: Int): Int? {
        if (index !in queue.indices) return null
        fun start(i: Int): Int { var s = i; while (s > 0 && albumOf(queue[s - 1]) == albumOf(queue[i])) s--; return s }
        return if (delta > 0) (index + 1 until queue.size).firstOrNull { albumOf(queue[it]) != albumOf(queue[index]) }
        else start(index).takeIf { it > 0 }?.let { start(it - 1) }
    }

    /** A track on an album opens the album: Bandcamp's details for the track alone hold just that track. A single stays as it is. */
    suspend fun wholeOf(db: Db, call: Call, rel: Release, bandId: Long): Release {
        if (rel.type != "t" || rel.albumId <= 0) return rel
        return releaseOf(db, call, "a", rel.albumId, rel.bandId.takeIf { it > 0 } ?: bandId) ?: rel
    }

    fun refsOf(rel: Release, bandId: Long) = rel.tracks.filter { it.streamable }.map { TrackRef(rel.bandId.takeIf { it > 0 } ?: bandId, rel.type, rel.id, it.id, it.title, rel.artist, rel.artId, rel.title) }
    fun leadOf(rel: Release, bandId: Long) = refsOf(rel, bandId).let { all -> all.firstOrNull { it.trackId == rel.featuredTrackId } ?: all.firstOrNull() }?.copy(lead = true)

    /** The feed in the order, range and filters chosen on the phone (AC-31), as the feed screen ranks it. */
    suspend fun feed(db: Db, settings: Settings, order: Order? = null, now: Long = System.currentTimeMillis()): List<FeedItem> {
        // A car order keeps the phone's range and filters (the person, 2026-11-03). The car has no reshuffle: Random is new each day, and still while it reads the list again.
        val selection = settings.selection.first().let { s -> order?.let { s.copy(order = it, reversed = false, seed = now / 86_400_000) } ?: s }
        val mine = db.mine().flow().first()
        val facts = Facts(now / 1000, owned = mine.filter { it.owned }.map { it.key }.toSet(), heard = db.play().heardFlow().first().toSet(),
            followedFans = settings.following.first(), buyers = SlowOrder.known(db.cache().buyersFlow().first()),
            releaseDates = if (selection.order == Order.Released) FeedModel.releaseDates(db.cache().releases()) else emptyMap())
        return FeedModel.view(db.feed().all().first(), db.feed().runs(), selection, facts).entries.filterIsInstance<FeedEntry.Row>().map { it.item }
    }
}
