package dev.bandpass.data

import androidx.room.withTransaction
import dev.bandpass.play.TrackRef
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.util.UUID

/**
 * Bandpass's own playlists (feature spec item 15, AC-27, AC-28): a name and an ordered list of tracks, each track once.
 * The top three follow recency until the person drags them; then they are pinned.
 */
class Playlists(private val db: Db, private val clock: () -> Long = System::currentTimeMillis, private val newId: () -> String = { UUID.randomUUID().toString() }) {
    private val dao = db.playlists()

    /** Pinned ones first in the person's order, then the rest by the last add (frame 09, the sheet's "the rest"). */
    fun all(): Flow<List<PlaylistSummary>> = dao.all().map(::order)
    /** One list for the player, the notification and the car (AC-28). */
    fun topThree(): Flow<List<PlaylistSummary>> = all().map { it.take(3) }
    fun tracks(id: String): Flow<List<PlaylistTrack>> = dao.tracks(id)
    /** Playlist id to how many of [trackIds] it holds. */
    fun holding(trackIds: List<Long>): Flow<Map<String, Int>> = dao.holding(trackIds).map { rows -> rows.associate { it.playlistId to it.n } }

    /** Null for a blank name. The first tracks go in on create (frame 04). */
    suspend fun create(name: String, first: List<TrackRef> = emptyList()): String? {
        val clean = clean(name) ?: return null
        val now = clock()
        val id = newId()
        db.withTransaction {
            dao.put(Playlist(id, clean, createdAt = now, updatedAt = now, lastAddedAt = now))
            dao.putTracks(first.distinctBy { it.trackId }.mapIndexed { i, r -> row(id, r, i, now) })
        }
        return id
    }

    suspend fun rename(id: String, name: String) {
        val clean = clean(name) ?: return
        dao.one(id)?.let { dao.put(it.copy(name = clean, updatedAt = clock())) }
    }

    // shortcut: a delete leaves no tombstone, so a later sync with the extension cannot tell it from a playlist never seen; add one with sync.
    suspend fun delete(id: String) = db.withTransaction { dao.clearTracks(id); dao.delete(id) }

    /** Adds what is missing at the end and returns the ids it added; when every track is already there, takes them all out and returns none. */
    suspend fun toggle(id: String, tracks: List<TrackRef>): List<Long> = db.withTransaction {
        val p = dao.one(id) ?: return@withTransaction emptyList()
        val held = dao.trackList(id)
        val have = held.map { it.trackId }.toSet()
        val missing = tracks.distinctBy { it.trackId }.filter { it.trackId !in have }
        val now = clock()
        if (missing.isEmpty()) {
            dao.removeTracks(id, tracks.map { it.trackId })
            dao.put(p.copy(updatedAt = now))
            emptyList()
        } else {
            val next = (held.maxOfOrNull { it.position } ?: -1) + 1
            dao.putTracks(missing.mapIndexed { i, r -> row(id, r, next + i, now) })
            dao.put(p.copy(updatedAt = now, lastAddedAt = now))
            missing.map { it.trackId }
        }
    }

    /** Undo of an add (AC-27): takes out exactly these tracks, whatever else is there. */
    suspend fun remove(id: String, trackIds: List<Long>) = db.withTransaction {
        dao.removeTracks(id, trackIds)
        dao.one(id)?.let { dao.put(it.copy(updatedAt = clock())) }
    }

    suspend fun moveTrack(id: String, from: Int, to: Int) = db.withTransaction {
        val list = dao.trackList(id).toMutableList()
        if (from !in list.indices || to !in list.indices || from == to) return@withTransaction
        list.add(to, list.removeAt(from))
        dao.putTracks(list.mapIndexed { i, t -> t.copy(position = i) })
        dao.one(id)?.let { dao.put(it.copy(updatedAt = clock())) }
    }

    /** The person's own top three, from a drag: pinned from now on (AC-28). */
    suspend fun pin(ids: List<String>) = db.withTransaction {
        val top = ids.distinct().take(3)
        dao.putAll(dao.playlists().map { p -> p.copy(rank = top.indexOf(p.id).takeIf { it >= 0 }) })
    }

    /** One JSON file of every playlist, ids and words only (AC-29); the same shape a later sync would carry. */
    suspend fun export(): String {
        val tracks = dao.allTracks().groupBy { it.playlistId }
        val all = dao.playlists().sortedBy { it.createdAt }.map { p ->
            FilePlaylist(p.id, p.name, p.createdAt, p.updatedAt, tracks[p.id].orEmpty().map {
                FileTrack(it.bandId, it.type, it.tralbumId, it.trackId, it.title, it.artist, it.album, it.artId, it.addedAt)
            })
        }
        return json.encodeToString(File.serializer(), File(1, all))
    }

    /** Adds each playlist whose name is not here yet and returns how many; null when the file is not a playlist file. */
    suspend fun import(text: String): Int? {
        // The file is the person's, but anything could be in it: parsed as data, cleaned as typed input, never run.
        if (text.length > MAX_FILE) return null
        val file = runCatching { json.decodeFromString(File.serializer(), text) }.getOrNull() ?: return null
        val now = clock()
        return db.withTransaction {
            val here = dao.playlists()
            val names = here.map { it.name }.toMutableSet()
            val ids = here.map { it.id }.toMutableSet()
            var added = 0
            // Row caps keep a hand-edited file from filling the phone (security review).
            for (p in file.playlists.take(MAX_PLAYLISTS)) {
                val name = clean(p.name) ?: continue
                if (!names.add(name)) continue
                val id = p.id.takeIf { ID.matches(it) && it !in ids } ?: newId()
                ids += id
                val tracks = p.tracks.filter { it.trackId > 0 && it.bandId > 0 && it.tralbumId > 0 && (it.type == "a" || it.type == "t") }.distinctBy { it.trackId }.take(MAX_TRACKS)
                dao.put(Playlist(id, name, createdAt = p.createdAt.takeIf { it > 0 } ?: now, updatedAt = now, lastAddedAt = tracks.maxOfOrNull { it.addedAt } ?: now))
                dao.putTracks(tracks.mapIndexed { i, t ->
                    PlaylistTrack(id, t.trackId, t.bandId, t.type, t.tralbumId, t.title.take(400), t.artist.take(400), t.album.take(400), t.artId.coerceAtLeast(0), i, t.addedAt)
                })
                added++
            }
            added
        }
    }

    private fun row(id: String, r: TrackRef, position: Int, at: Long) = PlaylistTrack(
        id, r.trackId, r.bandId, r.type, r.tralbumId, r.title.take(400), r.artist.take(400), r.album.take(400), r.artId, position, at,
    )

    @Serializable private class File(val version: Int, val playlists: List<FilePlaylist>)
    @Serializable private class FilePlaylist(val id: String = "", val name: String, val createdAt: Long = 0, val updatedAt: Long = 0, val tracks: List<FileTrack> = emptyList())
    @Serializable private class FileTrack(
        val bandId: Long = 0, val type: String = "", val tralbumId: Long = 0, val trackId: Long = 0,
        val title: String = "", val artist: String = "", val album: String = "", val artId: Long = 0, val addedAt: Long = 0,
    )

    companion object {
        private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
        private val ID = Regex("[A-Za-z0-9-]{1,64}")
        private const val MAX_FILE = 8_000_000
        private const val MAX_PLAYLISTS = 500
        private const val MAX_TRACKS = 10_000
        const val NAME_MAX = 100
        // A name reaches the lock screen and the car: control and direction-override characters go (security review).
        fun clean(name: String): String? = name.replace(CONTROL, "").trim().take(NAME_MAX).takeIf { it.isNotEmpty() }
        private val CONTROL = Regex("\\p{C}")
        /** One order for the page, the player and the car. Recency picks the three; they are drawn in a fixed order, so an add never moves a slot (the person, 2026-11-04). */
        fun order(list: List<PlaylistSummary>): List<PlaylistSummary> {
            val ranked = list.sortedWith(compareBy<PlaylistSummary> { it.rank ?: Int.MAX_VALUE }.thenByDescending { it.lastAddedAt }.thenByDescending { it.createdAt })
            return ranked.take(3).sortedWith(compareBy<PlaylistSummary> { it.rank ?: Int.MAX_VALUE }.thenBy { it.createdAt }.thenBy { it.id }) + ranked.drop(3)
        }
    }
}
