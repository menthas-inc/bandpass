package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** One search hit. For a band or label [bandId] is its own id; for an album or track, the band it belongs to. */
data class SearchHit(val kind: Search.Kind, val id: Long, val name: String, val bandId: Long, val bandName: String, val albumId: Long, val artId: Long, val imageId: Long)

/** `POST /api/bcsearch_public_api/1/autocomplete_elastic` (research/search/SEARCH_REFERENCE.md): at most 50, no paging. */
object Search {
    enum class Kind { Artist, Label, Album, Track }
    /** The chips. Labels has no filter of Bandcamp's own: bands, kept when `is_label`. */
    enum class Filter(val wire: String) { All(""), Artists("b"), Albums("a"), Tracks("t"), Labels("b") }

    @Suppress("PropertyName") @Serializable private class Raw(
        val type: String, val id: Long, val name: String? = null, val is_label: Boolean? = null, val img_id: Long? = null,
        val band_id: Long? = null, val band_name: String? = null, val album_id: Long? = null, val art_id: Long? = null,
    )
    @Serializable private class Auto(val results: List<JsonElement>)
    @Serializable private class Envelope(val auto: Auto)

    fun parse(body: String): Got<List<SearchHit>> = decode(body, Envelope.serializer()).then { e ->
        Got.Ok(e.auto.results.mapNotNull { runCatching { lenient.decodeFromJsonElement(Raw.serializer(), it) }.getOrNull() }.mapNotNull { r ->
            val kind = when (r.type) { "b" -> if (r.is_label == true) Kind.Label else Kind.Artist; "a" -> Kind.Album; "t" -> Kind.Track; else -> return@mapNotNull null }
            val band = kind == Kind.Artist || kind == Kind.Label
            SearchHit(kind, r.id, r.name.orEmpty().take(400), if (band) r.id else r.band_id ?: 0, if (band) r.name.orEmpty().take(400) else r.band_name.orEmpty().take(400),
                if (kind == Kind.Track) r.album_id ?: 0 else 0, r.art_id ?: 0, r.img_id ?: 0)
        }.filter { it.bandId > 0 }.take(50))
    }

    suspend fun fetch(call: Call, text: String, filter: Filter, fanId: Long?): Got<List<SearchHit>> {
        val json = buildJsonObject { put("search_text", text); put("search_filter", filter.wire); put("fan_id", fanId); put("full_page", false) }
        return call(Request("/api/bcsearch_public_api/1/autocomplete_elastic", method = "POST", json = json)).body().then(::parse).then { hits ->
            Got.Ok(when (filter) { Filter.Labels -> hits.filter { it.kind == Kind.Label }; Filter.Artists -> hits.filter { it.kind == Kind.Artist }; else -> hits })
        }
    }
}
