package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A band or label the person follows: name and photo to draw, the follow date to order by. Nothing else survives. */
data class FollowedBand(val bandId: Long, val name: String, val imageId: Long, val followedAt: Long)

data class FollowingPage(val bands: List<FollowedBand>, val more: Boolean, val next: String?)

/** `POST /api/fancollection/1/following_bands` (research/following/FOLLOWING_REFERENCE.md); the token is opaque. */
object Following {
    @Suppress("PropertyName") @Serializable private class Raw(val band_id: Long, val name: String? = null, val image_id: Long? = null, val date_followed: String? = null, val token: String? = null)
    @Suppress("PropertyName") @Serializable private class Envelope(val followeers: List<JsonElement>, val more_available: Boolean? = null, val last_token: String? = null)

    private val TOKEN = Regex("[0-9a-z:]{1,64}")

    fun parse(body: String): Got<FollowingPage> = decode(body, Envelope.serializer()).then { e ->
        val raws = e.followeers.mapNotNull { runCatching { lenient.decodeFromJsonElement(Raw.serializer(), it) }.getOrNull() }.filter { it.band_id > 0 }
        if (e.followeers.isNotEmpty() && raws.isEmpty()) return@then Got.Fail(Failure.Shape)
        val bands = raws.map { FollowedBand(it.band_id, it.name.orEmpty().take(400), it.image_id ?: 0, bandcampSeconds(it.date_followed)) }
        // The last row's own token first, as Collections does: last_token may point at the twentieth row (013, host-page review).
        val next = raws.lastOrNull()?.token?.takeIf(TOKEN::matches) ?: e.last_token?.takeIf(TOKEN::matches)
        val more = e.more_available == true && raws.isNotEmpty()
        if (more && next == null) Got.Fail(Failure.Shape) else Got.Ok(FollowingPage(bands, more, next))
    }

    suspend fun fetch(call: Call, fanId: Long, cursor: String?, nowMs: Long = System.currentTimeMillis()): Got<FollowingPage> {
        // The research crawl's first cursor (src/host/research.ts).
        val json = buildJsonObject { put("fan_id", fanId); put("older_than_token", cursor ?: "${nowMs / 1000}::a::"); put("count", 100) }
        return call(Request("/api/fancollection/1/following_bands", method = "POST", json = json)).body().then(::parse)
    }
}
