package dev.bandpass.play

import android.content.Context
import dev.bandpass.Bandpass
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Search
import dev.bandpass.data.CollectionStore
import dev.bandpass.bandcamp.Collections
import dev.bandpass.data.Playlists
import dev.bandpass.session.Session
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

/** The car's tree from what the phone holds; a release's tracks and a search are the person's own presses (AC-31, AC-32). */
class LibrarySources(private val context: Context) : Library.Sources {
    private val db = Bandpass.db(context)
    private val playlists = Playlists(db)

    override suspend fun playlists() = playlists.all().first()
    // A track that can no longer play is left out of the car's list, as the phone's queue skips it (feature spec item 15).
    override suspend fun playlistTracks(id: String) = playlists.tracks(id).first().let { all ->
        val gone = Tracks.unplayable(all, Tracks.heldReleases(db, all), all.associate { it.trackId to (db.play().plays(it.trackId)?.count ?: 0) })
        all.filter { it.trackId !in gone }
    }.map {
        TrackRef(it.bandId, it.type, it.tralbumId, it.trackId, it.title, it.artist, it.artId, it.album)
    }
    // Ranking up to 20,000 items is kept off the main thread, which the engine and the player share (host-page review).
    override suspend fun feed(order: dev.bandpass.feed.Order?) = withContext(Dispatchers.Default) { Tracks.feed(db, Bandpass.settings(context), order) }
        .map { Library.Release(it.type, it.itemId, it.bandId, it.title, it.artist, it.artId, it.featuredTrackId) }
    override suspend fun owned() = list(Collections.Kind.Owned)
    override suspend fun wishlist() = list(Collections.Kind.Wishlist)
    private suspend fun list(kind: Collections.Kind) = db.collection().list(CollectionStore.listOf(kind)).filter { !it.preorder }
        .map { Library.Release(it.type, it.itemId, it.bandId, it.title, it.artist, it.artId, it.featuredTrackId) }

    private val running = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    private val readOnce = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    override fun reading(tab: String) = tab in running

    /**
     * Opening Owned or Wishlist in the car reads it, as opening it on the phone does (AC-16): once per car session, whole the
     * first time, then newest back. True when this call started a read; [read] then does it.
     */
    fun begin(tab: String): Boolean = (tab == "owned" || tab == "wishlist") && readOnce.add(tab) && running.add(tab)

    suspend fun read(tab: String) {
        try {
            val call = Bandpass.press(context)
            val fan = (dev.bandpass.session.Who.fanId(call) as? dev.bandpass.bandcamp.Got.Ok)?.value ?: run { readOnce.remove(tab); return }
            val f = CollectionStore(db).read(call, if (tab == "owned") Collections.Kind.Owned else Collections.Kind.Wishlist, fan)
            if (f == dev.bandpass.bandcamp.Failure.LoggedOut) Session.lapsed()
            // A read that failed is tried again the next time the tab opens (the audit, 2026-12-14).
            if (f != null && f != dev.bandpass.bandcamp.Failure.Spent) readOnce.remove(tab)
        } finally { running.remove(tab) }
    }

    // A track on an album opens the album here as on the phone.
    override suspend fun releaseTracks(type: String, id: Long, bandId: Long) = Bandpass.press(context).let { call ->
        Tracks.releaseOf(db, call, type, id, bandId)?.let { Tracks.refsOf(Tracks.wholeOf(db, call, it, bandId), bandId) }
    }

    /** Best match first: the first track or album Bandcamp's search names. */
    override suspend fun search(query: String): List<TrackRef> {
        val fan = (Session.current.value as? Session.State.In)?.fanId
        val hits = (Search.fetch(Bandpass.press(context), query.take(200), Search.Filter.All, fan) as? Got.Ok)?.value ?: return emptyList()
        val best = hits.firstOrNull { it.kind == Search.Kind.Track || it.kind == Search.Kind.Album } ?: return emptyList()
        return if (best.kind == Search.Kind.Track) listOf(TrackRef(best.bandId, "t", best.id, best.id, best.name, best.bandName, best.artId))
        else releaseTracks("a", best.id, best.bandId).orEmpty()
    }
}
