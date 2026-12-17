package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** One owned or wished item as the lists draw and sort it (src/host/fan.ts, 013's projection). Catalogue data only. */
data class CollectionItem(
    val key: String, val type: String, val id: Long, val bandId: Long, val albumId: Long, val artId: Long, val featuredTrackId: Long,
    val title: String, val artist: String, val supporters: Int, val purchasable: Boolean, val preorder: Boolean, val trackCount: Int?,
    val price: Double?, val currency: String?, val added: Long, val labelId: Long,
    /** What the row is, as a person would say it: Album, Track, Subscription, Package. */
    val kind: String = "",
    /** Private or hidden on the fan's page; shown, flagged (the person, 2026-12-05). */
    val hidden: Boolean = false,
)

/** One owned purchase to ask the streams of: its key, the second it was bought in, and how many owned rows share that second ([same]); [cached]: the release is already in the phone's cache. */
data class Owned(val fanId: Long, val key: String, val at: Long, val same: Int, val cached: Boolean)

/** The owner's streams of one purchase: every track, and its signed mp3-v0 URL for this play only (never stored, never logged). */
data class OwnStreams(val tracks: List<ReleaseTrack>, val streams: Map<Long, String>)

data class CollectionPage(val items: List<CollectionItem>, val more: Boolean, val next: String?, val dropped: Int)

/** `POST /api/fancollection/1/collection_items` and `wishlist_items`: the same item shape (research/wishlist, research/fan). */
object Collections {
    enum class Kind(val path: String) { Owned("/api/fancollection/1/collection_items"), Wishlist("/api/fancollection/1/wishlist_items") }

    @Suppress("PropertyName") @Serializable private class Raw(
        val tralbum_id: Long, val tralbum_type: String, val band_id: Long, val item_type: String? = null, val item_id: Long? = null,
        val item_title: String? = null, val band_name: String? = null, val item_art_id: Long? = null, val featured_track: Long? = null,
        val also_collected_count: Int? = null, val is_purchasable: Boolean? = null, val is_preorder: Boolean? = null,
        val num_streamable_tracks: Int? = null, val is_private: Boolean? = null, val hidden: Boolean? = null, val is_subscriber_only: Boolean? = null,
        val album_id: Long? = null, val label_id: Long? = null, val price: Double? = null, val currency: String? = null,
        val added: String? = null, val purchased: String? = null, val token: String? = null, val is_subscription_item: Boolean? = null,
    )
    @Suppress("PropertyName") @Serializable private class Envelope(val items: List<JsonElement>, val more_available: Boolean? = null, val last_token: String? = null)
    @Serializable private class Error(val error: Boolean? = null)

    /** `<unix seconds>:<item id>:<a|t|p>::`; nothing else is ever sent back as a cursor. */
    private val CURSOR = Regex("\\d{1,12}:\\d{0,16}:[a-z]{1,2}::?")

    fun parse(body: String): Got<CollectionPage> {
        // A 200 with {"error":true} is what a lapsed session answers: never read as an empty list (host-page review).
        if (runCatching { lenient.decodeFromString(Error.serializer(), body).error }.getOrNull() == true) return Got.Fail(Failure.LoggedOut)
        return decode(body, Envelope.serializer()).then { e ->
            val raws = e.items.mapNotNull { runCatching { lenient.decodeFromJsonElement(Raw.serializer(), it) }.getOrNull() }.filter { it.tralbum_type == "a" || it.tralbum_type == "t" }
            if (e.items.isNotEmpty() && raws.isEmpty()) return@then Got.Fail(Failure.Shape)
            // Private and hidden are shown with their flag (the person, 2026-12-05; BP-3 as amended for 024); subscriber-only never.
            val kept = raws.filter { it.is_subscriber_only != true }
            // Bandcamp's last_token points at the twentieth item whatever the count, so the cursor is the last row's own token (013).
            val next = raws.lastOrNull()?.token?.takeIf(CURSOR::matches) ?: e.last_token?.takeIf(CURSOR::matches)
            // Dropped rows still advance the walk; more with no cursor we know is a moved shape, not the end of the list.
            val more = e.more_available == true && raws.isNotEmpty()
            if (more && next == null) Got.Fail(Failure.Shape)
            else Got.Ok(CollectionPage(kept.map(::project), more, next, raws.size - kept.size))
        }
    }

    private fun project(r: Raw) = CollectionItem(
        key = itemKey(r.tralbum_type, r.tralbum_id), type = r.tralbum_type, id = r.tralbum_id, bandId = r.band_id,
        albumId = if (r.tralbum_type == "a") r.tralbum_id else r.album_id ?: 0, artId = r.item_art_id ?: 0, featuredTrackId = r.featured_track ?: 0,
        title = r.item_title.orEmpty().take(400), artist = r.band_name.orEmpty().take(400), supporters = r.also_collected_count ?: -1,
        purchasable = r.is_purchasable != false && (r.item_type == null || r.item_type == "album" || r.item_type == "track"),
        preorder = r.is_preorder == true, trackCount = r.num_streamable_tracks, price = r.price, currency = r.currency?.take(3),
        // A token starts with the purchase second, so an owned row's date is `purchased`; a wishlist row has none and keeps `added`.
        added = bandcampSeconds(r.purchased).takeIf { it > 0 } ?: bandcampSeconds(r.added), labelId = r.label_id ?: 0, hidden = r.is_private == true || r.hidden == true,
        kind = when {
            r.is_subscription_item == true || r.item_type == "subscription" -> "Subscription"
            r.item_type == "package" -> "Package"
            r.tralbum_type == "t" -> "Track"
            else -> "Album"
        },
    )

    /** One page of a hundred; with no cursor in hand the first ask starts from the clock (013's `firstCursor`). */
    suspend fun fetch(call: Call, kind: Kind, fanId: Long, cursor: String?, nowMs: Long = System.currentTimeMillis()): Got<CollectionPage> {
        val json = buildJsonObject {
            put("fan_id", fanId); put("older_than_token", cursor ?: "${nowMs / 1000}::a::"); put("count", 100)
        }
        return call(Request(kind.path, method = "POST", json = json)).body().then(::parse)
    }

    @Suppress("PropertyName") @Serializable private class OwnTrack(val id: Long, val title: String? = null, val duration: Double? = null, val track_number: Int? = null, val file: Map<String, String>? = null)
    @Suppress("PropertyName") @Serializable private class OwnEnvelope(val items: List<JsonElement>, val tracklists: Map<String, List<JsonElement>> = emptyMap())

    /** The owner's `collection_items` answer for [key]: its tracks and their mp3-v0 URLs (this play only). Shape when the item or its tracklist is not in it. */
    fun parseOwn(body: String, key: String): Got<OwnStreams> {
        if (runCatching { lenient.decodeFromString(Error.serializer(), body).error }.getOrNull() == true) return Got.Fail(Failure.LoggedOut)
        return decode(body, OwnEnvelope.serializer()).then { e ->
            val here = e.items.mapNotNull { runCatching { lenient.decodeFromJsonElement(Raw.serializer(), it) }.getOrNull() }.filter { itemKey(it.tralbum_type, it.tralbum_id) == key }
            // A package (a record with its download) has its tracks under its own number, not its album's.
            val list = here.firstNotNullOfOrNull { e.tracklists[if (it.item_type == "package") "p${it.item_id}" else key] }
            if (list == null) return@then Got.Fail(Failure.Shape)
            val tracks = list.mapNotNull { runCatching { lenient.decodeFromJsonElement(OwnTrack.serializer(), it) }.getOrNull() }
            Got.Ok(OwnStreams(
                tracks.map { ReleaseTrack(it.id, it.title.orEmpty().take(400), maxOf(0.0, it.duration ?: 0.0), maxOf(0, it.track_number ?: 0), true) },
                tracks.mapNotNull { t -> Releases.stream(t.file?.get("mp3-v0"))?.let { t.id to it } }.toMap(),
            ))
        }
    }

    /** One purchase, asked as the second after it was bought (a token starts with its purchase second) for every owned row that shares it. */
    suspend fun fetchOwn(call: Call, o: Owned): Got<OwnStreams> {
        if (!KEY.matches(o.key) || o.fanId <= 0 || o.at <= 0) return Got.Fail(Failure.Shape)
        val json = buildJsonObject { put("fan_id", o.fanId); put("older_than_token", "${o.at + 1}::a::"); put("count", o.same.coerceIn(1, 100)) }
        return call(Request(Kind.Owned.path, method = "POST", json = json)).body().then { parseOwn(it, o.key) }
    }
}
