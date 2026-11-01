package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** A release in a band's or label's discography; on a label each keeps its artist's own band id. */
@Serializable
data class BandRelease(val key: String, val type: String, val id: Long, val title: String, val artist: String, val artId: Long, val bandId: Long, val releasedAt: Long)

@Serializable
data class RosterBand(val bandId: Long, val name: String)

/** A band or label as its page draws it: name, location and photo are public catalogue data. */
@Serializable
data class Band(val id: Long, val name: String, val location: String, val imageId: Long, val kind: Bands.Kind, val roster: List<RosterBand>, val releases: List<BandRelease>)

/** `GET /api/mobile/24/band_details` (src/host/band.ts): bio, sites, merch, shows and urls never survive the parse. */
object Bands {
    enum class Kind { Artist, Label, Unknown }

    @Suppress("PropertyName") @Serializable private class RawEntry(
        val item_id: Long, val item_type: String? = null, val artist_name: String? = null, val band_name: String? = null,
        val title: String? = null, val art_id: Long? = null, val release_date: String? = null, val band_id: Long? = null,
    )
    @Suppress("PropertyName") @Serializable private class RawRoster(val band_id: Long, val name: String? = null)
    @Suppress("PropertyName") @Serializable private class Raw(
        val id: Long, val name: String? = null, val location: String? = null, val bio_image_id: Long? = null,
        val artists: List<JsonElement>? = null, val discography: List<JsonElement>? = null,
    )
    @Serializable private class Gone(val error: Boolean? = null)

    fun parse(body: String, bandId: Long): Got<Band> {
        // A dead or unknown band answers 200 with an error envelope (the 404 fixture).
        if (runCatching { lenient.decodeFromString(Gone.serializer(), body).error }.getOrNull() == true) return Got.Fail(Failure.Http(404))
        return decode(body, Raw.serializer()).then { r ->
            if (r.id != bandId) return@then Got.Fail(Failure.Shape)
            val name = r.name.orEmpty().take(400)
            val listed = r.discography.orEmpty()
            val kind = when { listed.isEmpty() || r.artists == null -> Kind.Unknown; r.artists.isNotEmpty() -> Kind.Label; else -> Kind.Artist }
            val releases = listed.mapNotNull { runCatching { lenient.decodeFromJsonElement(RawEntry.serializer(), it) }.getOrNull() }
                .mapNotNull { e ->
                    val type = when (e.item_type) { "album" -> "a"; "track" -> "t"; else -> return@mapNotNull null }
                    BandRelease(itemKey(type, e.item_id), type, e.item_id, e.title.orEmpty().take(400),
                        (e.artist_name ?: e.band_name)?.takeIf { it.isNotEmpty() }?.take(400) ?: name,
                        e.art_id?.takeIf { it > 0 } ?: 0, e.band_id ?: bandId, bandcampSeconds(e.release_date))
                }
                .sortedByDescending { it.releasedAt } // newest first, undated (0) last; stable for equals
            val roster = r.artists.orEmpty().mapNotNull { runCatching { lenient.decodeFromJsonElement(RawRoster.serializer(), it) }.getOrNull() }
                .map { RosterBand(it.band_id, it.name.orEmpty().take(400)) }
            Got.Ok(Band(r.id, name, r.location.orEmpty().take(200), r.bio_image_id ?: 0, kind, roster, releases))
        }
    }

    suspend fun fetch(call: Call, bandId: Long): Got<Band> =
        call(Request("/api/mobile/24/band_details?band_id=$bandId")).body().then { parse(it, bandId) }
}
