package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonElement

/** One feed story, as `src/host/stories.ts` normalises it, less what the phone never draws. */
data class Story(
    val key: String, val kind: String, val date: Long, val fanId: Long,
    val itemType: String, val itemId: Long, val title: String,
    val bandId: Long, val artist: String, val albumId: Long,
    val featuredTrackId: Long, val artId: Long,
    val price: Double, val currency: String, val purchasable: Boolean, val preorder: Boolean,
    val supporters: Int, val streamableTracks: Int,
)

/** A buyer shown on a story: fan id and photo id; names stay in the adapter. */
data class Thumb(val fanId: Long, val imageId: Long)

/** A story's own fan, named for Who bought (018 B3): name and photo id, nothing else from `fan_info`. */
data class FanInfo(val name: String, val imageId: Long)

data class FeedPage(val stories: List<Story>, val oldest: Long, val newest: Long, val end: Boolean, val thumbs: Map<String, List<Thumb>>, val fans: Map<Long, FanInfo> = emptyMap())

/** `POST /fan_dash_feed_updates`: one page of the person's feed, older than a date (research/feed/FEED_REFERENCE.md). */
object Feed {
    @Suppress("PropertyName") @Serializable private class RawEntry(
        val story_type: String, val story_date: String? = null, val fan_id: Long? = null,
        val item_type: String, val item_id: Long, val item_title: String? = null,
        val band_id: Long? = null, val band_name: String? = null, val album_id: Long? = null, val album_title: String? = null,
        val tralbum_type: String? = null, val tralbum_id: Long? = null, val featured_track: Long? = null,
        val item_art_id: Long? = null, val price: Double? = null, val currency: String? = null,
        val is_purchasable: Boolean? = null, val is_preorder: Boolean? = null,
        val also_collected_count: Double? = null, val num_streamable_tracks: Int? = null,
    )
    @Suppress("PropertyName") @Serializable private class RawStories(val entries: List<JsonElement>, val oldest_story_date: Long, val newest_story_date: Long)
    @Suppress("PropertyName") @Serializable private class RawThumb(val fan_id: Long, val image_id: Long? = null)
    @Serializable private class RawCollectors(val thumbs: List<JsonElement>? = null)
    @Suppress("PropertyName") @Serializable private class RawFan(val fan_id: Long, val name: String? = null, val image_id: Long? = null)
    @Suppress("PropertyName") @Serializable private class Raw(val ok: Boolean, val stories: RawStories, val story_collectors: JsonObject? = null, val fan_info: JsonObject? = null)

    fun parse(body: String): Got<FeedPage> = decode(body, Raw.serializer()).then { raw ->
        if (!raw.ok) return@then Got.Fail(Failure.Shape)
        val stories = raw.stories.entries.mapNotNull { e -> runCatching { story(lenient.decodeFromJsonElement(RawEntry.serializer(), e)) }.getOrNull() }
        val thumbs = raw.story_collectors.orEmpty().mapNotNull { (key, v) ->
            if (!KEY.matches(key)) return@mapNotNull null
            val list = runCatching { lenient.decodeFromJsonElement(RawCollectors.serializer(), v).thumbs.orEmpty() }.getOrDefault(emptyList())
                .mapNotNull { runCatching { lenient.decodeFromJsonElement(RawThumb.serializer(), it) }.getOrNull() }
                .map { Thumb(it.fan_id, it.image_id?.takeIf { id -> id > 0 } ?: 0) }
            key to list
        }.toMap()
        val fans = raw.fan_info.orEmpty().values.mapNotNull { runCatching { lenient.decodeFromJsonElement(RawFan.serializer(), it) }.getOrNull() }
            .filter { it.fan_id > 0 }.associate { it.fan_id to FanInfo(it.name.orEmpty().take(200), it.image_id?.takeIf { id -> id > 0 } ?: 0) }
        Got.Ok(FeedPage(stories, raw.stories.oldest_story_date, raw.stories.newest_story_date, raw.stories.entries.isEmpty(), thumbs, fans))
    }

    private fun story(e: RawEntry): Story? {
        val type = e.item_type.takeIf { it == "a" || it == "t" } ?: e.tralbum_type?.takeIf { it == "a" || it == "t" } ?: return null
        val id = e.tralbum_id ?: e.item_id
        return Story(
            key = itemKey(type, id), kind = e.story_type, date = bandcampSeconds(e.story_date), fanId = e.fan_id ?: 0,
            itemType = type, itemId = id, title = e.item_title ?: e.album_title ?: "",
            bandId = e.band_id ?: 0, artist = e.band_name ?: "", albumId = e.album_id ?: if (type == "a") id else 0,
            featuredTrackId = e.featured_track ?: 0, artId = e.item_art_id ?: 0,
            price = maxOf(0.0, e.price ?: 0.0), currency = e.currency?.takeIf { it.matches(Regex("[A-Z]{3}")) } ?: "",
            purchasable = e.is_purchasable == true, preorder = e.is_preorder == true,
            supporters = (e.also_collected_count ?: 0.0).coerceIn(0.0, 1e9).toInt(), streamableTracks = maxOf(0, e.num_streamable_tracks ?: 0),
        )
    }

    suspend fun older(call: Call, fanId: Long, olderThanSeconds: Long): Got<FeedPage> =
        call(Request("/fan_dash_feed_updates", "POST", form = mapOf("fan_id" to fanId.toString(), "older_than" to olderThanSeconds.toString()))).body().then(::parse)
}
