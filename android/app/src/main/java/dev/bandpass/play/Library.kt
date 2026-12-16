package dev.bandpass.play

import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import dev.bandpass.data.PlaylistSummary

/**
 * The car's browse tree (feature spec item 19, AC-31): Playlists, Feed, Wishlist, Owned; each opens to releases or
 * playlists, then tracks; at most a hundred items a level. A track's id names the level it came from, so a press on it
 * queues its siblings from there with their words.
 */
class Library(private val sources: Sources) {
    data class Release(val type: String, val id: Long, val bandId: Long, val title: String, val artist: String, val artId: Long, val lead: Long = 0)

    /** Where the items come from: the phone's own stores, and the release and search calls at the press pace. */
    interface Sources {
        suspend fun playlists(): List<PlaylistSummary>
        suspend fun playlistTracks(id: String): List<TrackRef>
        /** The feed in the order, range and filters chosen on the phone. */
        suspend fun feed(order: dev.bandpass.feed.Order? = null): List<Release>
        suspend fun owned(): List<Release>
        suspend fun wishlist(): List<Release>
        suspend fun releaseTracks(type: String, id: Long, bandId: Long): List<TrackRef>?
        /** Best match first. */
        suspend fun search(query: String): List<TrackRef>
        /** Whether Owned or Wishlist is being read for the car right now. */
        fun reading(tab: String): Boolean = false
    }

    /** Search results have no level to come back to; their words are kept here for the press that follows. */
    private val served = object : LinkedHashMap<String, MediaItem>() { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, MediaItem>) = size > 200 }

    suspend fun children(parent: String, page: Int, pageSize: Int): List<MediaItem> = childrenOrNull(parent, page, pageSize).orEmpty()

    /** Null when a release could not be read (paused, refused, offline, changed), so the car can say so instead of showing it empty. */
    suspend fun childrenOrNull(parent: String, page: Int, pageSize: Int): List<MediaItem>? {
        val all = level(parent)?.take(LEVEL) ?: return null
        if (pageSize <= 0 || page < 0) return emptyList()
        // Two large ints overflow to a negative drop (security review).
        return all.drop((page.toLong() * pageSize).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()).take(pageSize)
    }

    private suspend fun level(parent: String): List<MediaItem>? = when {
        parent == ROOT -> TABS.map { (id, name) -> folder(id, name) }
        parent == "playlists" -> sources.playlists().map { folder("playlist:${it.id}", it.name, if (it.count == 1) "1 track" else "${it.count} tracks") }
            .ifEmpty { listOf(note("No playlists yet. Make one on your phone.")) }
        // The car has no sort control: the other orders sit above the feed, each a folder of the feed that way (the person, 2026-11-03).
        // A row that plays on a tap cannot open (Android Auto): the arrow opens a release, and playing has rows of its own (the person, 2026-11-03).
        parent == "feed" -> listOf(playAll(parent)) + ORDERS.map { (order, name) -> folder("feed:${order.name}", name) } + sources.feed().map { release(it, parent) }
        parent.startsWith("feed:") -> orderOf(parent)?.let { o -> listOf(playAll(parent)) + sources.feed(o).map { release(it, parent) } }.orEmpty()
        // Owned and Wishlist are read when opened, in the car too (AC-16): while that runs, and if it finds nothing, the tab says so.
        parent == "owned" || parent == "wishlist" -> (if (parent == "owned") sources.owned() else sources.wishlist()).map { release(it, parent) }
            .let { if (it.isEmpty()) it else listOf(playAll(parent)) + it }
            .ifEmpty { listOf(note(if (sources.reading(parent)) "Reading your ${if (parent == "owned") "collection" else "wishlist"}…" else EMPTY)) }
        parent.startsWith("playlist:") -> sources.playlistTracks(parent.removePrefix("playlist:")).map { track(it, parent) }
        parent.startsWith("release:") -> releaseOf(parent)?.let { (type, id, band) ->
            val tracks = sources.releaseTracks(type, id, band)?.map { track(it, parent) } ?: return null
            (if ('|' in parent) listOf(play("from:$parent", "Play from here")) else emptyList()) + tracks
        }.orEmpty()
        else -> emptyList()
    }

    /** The queue a press on [mediaId] starts: its level from that track, or the track alone when it came from search. */
    suspend fun queueFor(mediaId: String): Pair<List<MediaItem>, Int>? {
        // Play all and Play from here: lead tracks down a list, from its top or from a release, as the phone's row play does.
        if (mediaId.startsWith("all|") || mediaId.startsWith("from:release:")) {
            val list = releasesOf(mediaId.substringAfterLast('|')) ?: return null
            val at = if (mediaId.startsWith("all|")) 0 else {
                val (type, id, _) = releaseOf(mediaId.removePrefix("from:")) ?: return null
                list.indexOfFirst { it.type == type && it.id == id }.takeIf { it >= 0 } ?: return null
            }
            val queue = list.drop(at).filter { it.lead > 0 }.take(LEVEL).map { track(TrackRef(it.bandId, it.type, it.id, it.lead, it.title, it.artist, it.artId, it.title, lead = true), null) }
            queue.forEach { served[it.mediaId] = it }
            return queue.takeIf { it.isNotEmpty() }?.let { it to 0 }
        }
        val parent = Uri.parse(mediaId).getQueryParameter("in")
        if (parent != null) {
            // Only the tracks: Play from here sits above an album's tracks and must not shift the start.
            val siblings = children(parent, 0, LEVEL).filter { TrackRef.parse(Uri.parse(it.mediaId)) != null }
            val at = siblings.indexOfFirst { it.mediaId == mediaId }
            if (at >= 0) return siblings to at
        }
        return served[mediaId]?.let { listOf(it) to 0 }
    }

    /** The player's source line for a queue started in the car. */
    suspend fun sourceOf(mediaId: String): String {
        // A release's id is not a URL: its list follows the bar (seen failing on the head unit, 2026-11-03).
        val parent = if (!mediaId.contains("://")) mediaId.substringAfterLast('|', "") else Uri.parse(mediaId).getQueryParameter("in").orEmpty().let { p -> if ('|' in p) p.substringAfterLast('|') else p }
        when {
            parent == "feed" || parent.startsWith("feed:") -> return "Playing from your feed"
            parent == "owned" -> return "Playing from your collection"
            parent == "wishlist" -> return "Playing from your wishlist"
        }
        return when {
            parent.startsWith("playlist:") -> sources.playlists().firstOrNull { it.id == parent.removePrefix("playlist:") }?.let { "Playing ${it.name}" } ?: "Playing a playlist"
            else -> "Playing in the car"
        }
    }

    /** The car asks for a count and then for pages of one query: one search call answers them all; under two characters, none (AC-15). */
    suspend fun search(query: String): List<MediaItem> {
        val q = query.trim()
        if (q.length < 2) return emptyList()
        lastSearch?.takeIf { it.first == q }?.let { return it.second }
        // An empty answer is not kept: it may be a search lost to the connection (the audit, 2026-12-14).
        return sources.search(q).take(LEVEL).map { track(it, null) }.onEach { served[it.mediaId] = it }.also { if (it.isNotEmpty()) lastSearch = q to it }
    }
    private var lastSearch: Pair<String, List<MediaItem>>? = null

    private fun folder(id: String, name: String, subtitle: String? = null) = MediaItem.Builder().setMediaId(id)
        .setMediaMetadata(MediaMetadata.Builder().setTitle(name).setSubtitle(subtitle).setIsBrowsable(true).setIsPlayable(false)
            .setMediaType(if (id.startsWith("playlist:")) MediaMetadata.MEDIA_TYPE_PLAYLIST else MediaMetadata.MEDIA_TYPE_FOLDER_MIXED).build())
        .build()

    private fun playAll(level: String) = play("all|$level", "Play all")
    private fun play(id: String, title: String) = MediaItem.Builder().setMediaId(id)
        .setMediaMetadata(MediaMetadata.Builder().setTitle(title).setIsBrowsable(false).setIsPlayable(true).setMediaType(MediaMetadata.MEDIA_TYPE_PLAYLIST).build()).build()

    private fun note(text: String) = MediaItem.Builder().setMediaId("note")
        .setMediaMetadata(MediaMetadata.Builder().setTitle(text).setIsBrowsable(false).setIsPlayable(false).build()).build()

    private suspend fun releasesOf(level: String): List<Release>? = when {
        level == "feed" -> sources.feed()
        level.startsWith("feed:") -> orderOf(level)?.let { sources.feed(it) }
        level == "owned" -> sources.owned()
        level == "wishlist" -> sources.wishlist()
        else -> null
    }

    private fun orderOf(level: String) = ORDERS.firstOrNull { it.first.name == level.removePrefix("feed:") }?.first

    /** Opens to Play from here and its tracks; the id names its list after the bar. */
    private fun release(r: Release, level: String) = MediaItem.Builder().setMediaId("release:${r.type}:${r.id}:${r.bandId}|$level")
        .setMediaMetadata(MediaMetadata.Builder().setTitle(r.title).setArtist(r.artist).setSubtitle(r.artist)
            .setArtworkUri(TrackRef.artUrl(r.artId)?.let(Uri::parse)).setIsBrowsable(true).setIsPlayable(false)
            .setMediaType(MediaMetadata.MEDIA_TYPE_ALBUM).build())
        .build()

    private fun track(ref: TrackRef, parent: String?): MediaItem {
        val id = if (parent == null) ref.uri else Uri.parse(ref.uri).buildUpon().appendQueryParameter("in", parent).build().toString()
        val base = PlaybackService.itemOf(ref.copy(origin = Origins.CAR))
        return base.buildUpon().setMediaId(id).setUri(id)
            .setMediaMetadata(base.mediaMetadata.buildUpon().setExtras(Bundle(base.mediaMetadata.extras ?: Bundle.EMPTY)).setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC).build())
            .build()
    }

    private fun releaseOf(id: String): Triple<String, Long, Long>? {
        val p = id.substringBefore('|').split(':')
        if (p.size != 4 || (p[1] != "a" && p[1] != "t")) return null
        return Triple(p[1], p[2].toLongOrNull() ?: return null, p[3].toLongOrNull() ?: return null)
    }

    companion object {
        const val ROOT = "root"
        const val LEVEL = 100
        private const val EMPTY = "Nothing here yet."
        private val ORDERS = listOf(dev.bandpass.feed.Order.Following to "By fans you follow", dev.bandpass.feed.Order.Supporters to "By supporters", dev.bandpass.feed.Order.Released to "By release date", dev.bandpass.feed.Order.Random to "Random")
        /** The levels that show these playlists, with their sizes. */
        fun changed(lists: List<dev.bandpass.data.PlaylistSummary>): List<Pair<String, Int>> =
            listOf("playlists" to lists.size) + lists.map { "playlist:${it.id}" to it.count }

        private val TABS = listOf("playlists" to "Playlists", "feed" to "Feed", "wishlist" to "Wishlist", "owned" to "Owned")
    }
}

/** Who may reach the media service (impl-spec, Permissions; AC-31). */
object ControllerGate {
    // The Google app carries Assistant's "play … on Bandpass" on the phone and in the car (seen on the head unit, 2026-11-02).
    private val CAR = setOf("com.google.android.projection.gearhead", "com.google.android.carassistant", "com.google.android.googlequicksearchbox")
    private const val SYSTEM_UI = "com.android.systemui"

    /** Connect at all: our app, the car, and controllers Media3 trusts (the system's own media controls). */
    fun admits(pkg: String, own: String, trusted: Boolean) = pkg == own || pkg in CAR || trusted
    /** Read the person's lists: never a trusted third party, which can be any notification listener. */
    fun mayBrowse(pkg: String, own: String) = pkg == own || pkg in CAR || pkg == SYSTEM_UI
    /** Write to the wishlist or a playlist. */
    fun mayAct(pkg: String, own: String) = mayBrowse(pkg, own)
}

/** What a controller's play request becomes (AC-3, AC-31). */
sealed interface CarPlay {
    data object Refuse : CarPlay
    data object Resume : CarPlay
    data class Search(val query: String) : CarPlay
    data class Expand(val mediaId: String) : CarPlay
    data object AsGiven : CarPlay

    companion object {
        fun decide(lapsed: Boolean, mayBrowse: Boolean, items: List<MediaItem>): CarPlay {
            // AC-3: no new track starts while the session has lapsed, but a guest's own radio does (037 AC-2).
            if (lapsed && !(items.isNotEmpty() && items.all { PlaybackService.refOf(it)?.guest == true })) return Refuse
            // A controller that may not browse never makes us search or read for it, whatever it asks (host-page review).
            if (!mayBrowse) return AsGiven
            val one = items.singleOrNull() ?: return AsGiven
            val query = one.requestMetadata.searchQuery
            return when {
                one.mediaId.isEmpty() && query != null -> if (query.isBlank()) Resume else Search(query)
                // A press in the car's tree names one track and nothing else; the app always sends the words.
                one.mediaMetadata.title == null && one.mediaId.isNotEmpty() -> Expand(one.mediaId)
                else -> AsGiven
            }
        }
    }
}
