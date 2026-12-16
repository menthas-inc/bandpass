package dev.bandpass.play

import android.net.Uri
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** A playable track by ids, plus the words the notification shows. Never a URL (AC-2). */
@Serializable
data class TrackRef(
    val bandId: Long, val type: String, val tralbumId: Long, val trackId: Long,
    val title: String = "", val artist: String = "", val artId: Long = 0, val album: String = "",
    /** Played as its release's featured track (a feed or list row, Play all), not chosen from inside the album. */
    val lead: Boolean = false,
    /** The album a track release belongs to; 0 for a single, or when not known. */
    val albumId: Long = 0,
    /** Added to the queue by hand: later adds go behind it. */
    val queued: Boolean = false,
    /** Spec 021: the list this play was started from, as its short code ([Origins]); empty for every other play. */
    val origin: String = "",
    /** Spec 034 AC-7: the radio this track plays from, by the atlas's id (they start at 0; -1 for none) and its name then: a rebuilt atlas gives the id to another. */
    val scene: Long = -1, val sceneName: String = "",
    /** Spec 036: the track a lead starts on beside the featured one in [trackId]: a track id, [FIRST] for the first that streams, 0 for none. Tried at the play's own read; never a reason to skip. */
    val pick: Long = 0,
    /** Spec 036 AC-12: how the track was chosen, one of [Picks.WORDS]; empty for a track chosen by hand. The resolver says what was really served. */
    val how: String = "",
    /** Spec 037: queued by someone not logged in: it writes no heard mark and no listen row, and puts nothing on the lock screen, while the session is not In. */
    val guest: Boolean = false,
) {
    /** The radio that is playing while this track does: one added to the queue by hand only passes through. */
    val radio: Long? get() = scene.takeIf { it >= 0 && !queued }

    /** The media item's URI; the resolver turns it into a stream at load time. */
    val uri get() = "bandpass://track/$bandId/$type/$tralbumId/$trackId" + if (pick != 0L) "?pick=$pick&how=$how" else ""
    val releaseKey get() = "$type$tralbumId"

    companion object {
        fun parse(uri: Uri): TrackRef? {
            if (uri.scheme != "bandpass" || uri.host != "track") return null
            val p = uri.pathSegments
            if (p.size != 4 || (p[1] != "a" && p[1] != "t")) return null
            val pick = uri.getQueryParameter("pick")?.toLongOrNull()?.takeIf { it == FIRST || it > 0 } ?: 0
            val how = uri.getQueryParameter("how")?.takeIf { it in dev.bandpass.feed.Picks.WORDS }.orEmpty()
            return TrackRef(p[0].toLongOrNull() ?: return null, p[1], p[2].toLongOrNull() ?: return null, p[3].toLongOrNull() ?: return null, pick = pick, how = how)
        }
        /** Bandcamp's image host by art id (the size suffix as the desktop uses it). */
        /** [pick] for the first track that streams. */
        const val FIRST = -1L
        fun artUrl(artId: Long, size: Int = 10) = if (artId > 0) "https://f4.bcbits.com/img/a${artId}_$size.jpg" else null
    }
}

/** The lists a play can be logged as coming from. A code names the list, not the device: the extension uses the same ones (src/recommend/metrics.ts). */
object Origins {
    /** Spec 026 AC-15: a play from a list in taste order says so, the list's own code with the spec's number. */
    fun taste(list: String): String = "$list@026"
    /** The server's nightly list: the For you screen here, Local in the extension. */
    const val FOR_YOU = "local@1"
    const val FEED = "feed"
    /** A press on an album's screen, or on the album behind the player. */
    const val ALBUM = "album"
    const val SEARCH = "search"
    const val PLAYLIST = "playlist"
    /** Android Auto's library. */
    const val CAR = "car"
    /** A band's or a label's page, as the web's "band". */
    const val BAND = "band"
    /** Owned. */
    const val COLLECTION = "collection"
    const val WISHLIST = "wishlist"
    /** Spec 030: another fan's purchases, opened from Fans to follow. */
    const val FAN = "fan@030"
    /** Spec 032: a scene's radio, from Radio or a scene's list. */
    const val SCENE = "scene@032"
}

/** AC-22: the queue, its source, where it was. Ids and words only. */
@Serializable
data class SavedQueue(val source: String, val items: List<TrackRef>, val index: Int, val positionMs: Long) {
    fun encode() = Json.encodeToString(serializer(), this)
    companion object { fun decode(s: String) = runCatching { Json.decodeFromString(serializer(), s) }.getOrNull() }
}
