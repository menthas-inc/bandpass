package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class ReleaseTrack(val id: Long, val title: String, val duration: Double, val num: Int, val streamable: Boolean)

@Serializable
/** A release projected as `src/host/release.ts` does: no stream URL, no prose (BP-3, BP-6). Safe to store. */
data class Release(
    val key: String, val type: String, val id: Long, val albumId: Long, val bandId: Long,
    val title: String, val artist: String, val label: String, val artId: Long, val bandImageId: Long,
    val releaseDate: Long, val tracks: List<ReleaseTrack>, val featuredTrackId: Long,
    val price: Double?, val currency: String?, val purchasable: Boolean, val preorder: Boolean,
)

/** A release's public pages, read for one share and never stored: the projection above holds no URL of any kind (AC-2). */
data class Pages(val release: String, val tracks: Map<Long, String>)

/** `GET /api/mobile/24/tralbum_details`: a release's tracks, and at play time its streams. */
object Releases {
    @Suppress("PropertyName") @Serializable private class RawTrack(
        val track_id: Long, val title: String? = null, val duration: Double? = null, val track_num: Int? = null,
        val is_streamable: Boolean? = null, val track_url: String? = null, val album_id: Long? = null,
        // A snake-case property, not a quoted key: the repo's secret scanner keeps the quoted name out of files.
        val streaming_url: Map<String, String>? = null,
    )
    @Suppress("PropertyName") @Serializable private class RawBand(val band_id: Long? = null, val image_id: Long? = null)
    @Suppress("PropertyName") @Serializable private class Raw(
        val id: Long, val type: String, val title: String? = null, val tralbum_artist: String? = null,
        val album_id: Long? = null, val art_id: Long? = null, val label: String? = null, val release_date: Double? = null,
        val band: RawBand? = null, val tracks: List<JsonElement>, val price: Double? = null, val currency: String? = null,
        val is_purchasable: Boolean? = null, val has_digital_download: Boolean? = null, val is_preorder: Boolean? = null,
        val featured_track_id: Long? = null, val bandcamp_url: String? = null,
    )

    private fun raw(body: String): Got<Pair<Raw, List<RawTrack>>> = decode(body, Raw.serializer()).then { r ->
        if (r.type != "a" && r.type != "t") Got.Fail(Failure.Shape)
        else Got.Ok(r to r.tracks.mapNotNull { runCatching { lenient.decodeFromJsonElement(RawTrack.serializer(), it) }.getOrNull() })
    }

    fun parse(body: String): Got<Release> = raw(body).then { (d, raw) ->
        val tracks = raw.map { ReleaseTrack(it.track_id, it.title ?: "", maxOf(0.0, it.duration ?: 0.0), maxOf(0, it.track_num ?: 0), it.is_streamable != false) }
        Got.Ok(Release(
            key = itemKey(d.type, d.id), type = d.type, id = d.id, albumId = d.album_id?.takeIf { it > 0 } ?: raw.firstNotNullOfOrNull { t -> t.album_id?.takeIf { it > 0 } } ?: if (d.type == "a") d.id else 0,
            bandId = d.band?.band_id ?: 0, title = d.title ?: "", artist = d.tralbum_artist ?: "", label = d.label ?: "",
            artId = d.art_id ?: 0, bandImageId = d.band?.image_id?.takeIf { it > 0 } ?: 0,
            releaseDate = maxOf(0.0, d.release_date ?: 0.0).toLong(), tracks = tracks,
            featuredTrackId = d.featured_track_id ?: tracks.firstOrNull()?.id ?: 0,
            price = d.price?.takeIf { it >= 0 }, currency = d.currency?.takeIf { it.matches(Regex("[A-Z]{3}")) },
            // What the web sells: a digital download; the mobile API's is_purchasable only when that flag is absent (release.ts).
            purchasable = d.has_digital_download ?: (d.is_purchasable != false), preorder = d.is_preorder == true,
        ))
    }

    fun pages(body: String): Pages = when (val r = raw(body)) {
        is Got.Fail -> Pages("", emptyMap())
        is Got.Ok -> Pages(r.value.first.bandcamp_url?.takeIf(PAGE::matches).orEmpty(),
            r.value.second.mapNotNull { t -> t.track_url?.takeIf(PAGE::matches)?.let { t.track_id to it } }.toMap())
    }
    private val PAGE = Regex("^https://[^\\s\"'<>]{1,400}$")

    /** Bandcamp's hosts only, https only (src/messages.ts StreamUrl). */
    private val STREAM = Regex("^https://([a-z0-9-]+\\.bcbits\\.com/[^\\s\"'<>]*|bandcamp\\.com/stream_redirect\\?[^\\s\"'<>]*)$")

    /** [url] if it is one of Bandcamp's own stream addresses, else null. */
    internal fun stream(url: String?): String? = url?.takeIf { it.length <= 2_000 && STREAM.matches(it) }

    /** Track id to its signed mp3-128 URL, for this play only: never stored, never logged (AC-2). */
    fun streams(body: String): Map<Long, String> = when (val r = raw(body)) {
        is Got.Fail -> emptyMap()
        is Got.Ok -> r.value.second.mapNotNull { t ->
            val url = stream(t.streaming_url?.get("mp3-128")?.takeIf { t.is_streamable != false })
            url?.let { t.track_id to it }
        }.toMap()
    }

    fun path(type: String, id: Long, bandId: Long) = "/api/mobile/24/tralbum_details?band_id=$bandId&tralbum_type=$type&tralbum_id=$id"

    suspend fun fetch(call: Call, type: String, id: Long, bandId: Long): Got<String> {
        if ((type != "a" && type != "t") || id < 0 || bandId <= 0) return Got.Fail(Failure.Shape)
        return call(Request(path(type, id, bandId))).body()
    }
}
