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

data class CollectionPage(val items: List<CollectionItem>, val more: Boolean, val next: String?, val dropped: Int)

/** `POST /api/fancollection/1/collection_items` and `wishlist_items`: the same item shape (research/wishlist, research/fan). */
object Collections {
    enum class Kind(val path: String) { Owned("/api/fancollection/1/collection_items"), Wishlist("/api/fancollection/1/wishlist_items") }

    @Suppress("PropertyName") @Serializable private class Raw(
        val tralbum_id: Long, val tralbum_type: String, val band_id: Long, val item_type: String? = null,
        val item_title: String? = null, val band_name: String? = null, val item_art_id: Long? = null, val featured_track: Long? = null,
        val also_collected_count: Int? = null, val is_purchasable: Boolean? = null, val is_preorder: Boolean? = null,
        val num_streamable_tracks: Int? = null, val is_private: Boolean? = null, val hidden: Boolean? = null, val is_subscriber_only: Boolean? = null,
        val album_id: Long? = null, val label_id: Long? = null, val price: Double? = null, val currency: String? = null,
        val added: String? = null, val token: String? = null, val is_subscription_item: Boolean? = null,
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
        added = bandcampSeconds(r.added), labelId = r.label_id ?: 0, hidden = r.is_private == true || r.hidden == true,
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
}
