package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A page's address as it is compared: the host and the path, lowercased, no trailing slash; "" for a root. */
data class Address(val host: String, val path: String)

/** One search hit. For a band or label [bandId] is its own id; for an album or track, the band it belongs to. [address]: the result's own page (spec 020). */
data class SearchHit(val kind: Search.Kind, val id: Long, val name: String, val bandId: Long, val bandName: String, val albumId: Long, val artId: Long, val imageId: Long, val address: Address? = null)

/** A Bandcamp link as the app reads it (spec 020 AC-23): [kind] `a`, `t` or `b` (an artist or a label), where it points, and the [text] to search by. */
data class SeedLink(val kind: String, val host: String, val path: String, val text: String)

/** `POST /api/bcsearch_public_api/1/autocomplete_elastic` (research/search/SEARCH_REFERENCE.md): at most 50, no paging. */
object Search {
    enum class Kind { Artist, Label, Album, Track }
    /** The chips. Labels has no filter of Bandcamp's own: bands, kept when `is_label`. */
    enum class Filter(val wire: String) { All(""), Artists("b"), Albums("a"), Tracks("t"), Labels("b") }

    @Suppress("PropertyName") @Serializable private class Raw(
        val type: String, val id: Long, val name: String? = null, val is_label: Boolean? = null, val img_id: Long? = null,
        val band_id: Long? = null, val band_name: String? = null, val album_id: Long? = null, val art_id: Long? = null,
        val item_url_root: String? = null, val item_url_path: String? = null,
    )
    @Serializable private class Auto(val results: List<JsonElement>)
    @Serializable private class Envelope(val auto: Auto)

    fun parse(body: String): Got<List<SearchHit>> = decode(body, Envelope.serializer()).then { e ->
        Got.Ok(e.auto.results.mapNotNull { runCatching { lenient.decodeFromJsonElement(Raw.serializer(), it) }.getOrNull() }.mapNotNull { r ->
            val kind = when (r.type) { "b" -> if (r.is_label == true) Kind.Label else Kind.Artist; "a" -> Kind.Album; "t" -> Kind.Track; else -> return@mapNotNull null }
            val band = kind == Kind.Artist || kind == Kind.Label
            SearchHit(kind, r.id, r.name.orEmpty().take(400), if (band) r.id else r.band_id ?: 0, if (band) r.name.orEmpty().take(400) else r.band_name.orEmpty().take(400),
                if (kind == Kind.Track) r.album_id ?: 0 else 0, r.art_id ?: 0, r.img_id ?: 0, addressOf(r.item_url_root, if (band) null else r.item_url_path))
        }.filter { it.bandId > 0 }.take(50))
    }

    private suspend fun ask(call: Call, text: String, wire: String, fanId: Long?): Got<List<SearchHit>> {
        val json = buildJsonObject { put("search_text", text); put("search_filter", wire); put("fan_id", fanId); put("full_page", false) }
        return call(Request("/api/bcsearch_public_api/1/autocomplete_elastic", method = "POST", json = json)).body().then(::parse)
    }

    suspend fun fetch(call: Call, text: String, filter: Filter, fanId: Long?): Got<List<SearchHit>> = ask(call, text, filter.wire, fanId).then { hits ->
        Got.Ok(when (filter) { Filter.Labels -> hits.filter { it.kind == Kind.Label }; Filter.Artists -> hits.filter { it.kind == Kind.Artist }; else -> hits })
    }

    // ---- Spec 020 AC-23: a shared or pasted link, resolved by the result's own address. A port of src/host/search.ts; the
    // linked page itself is never requested. ----
    private const val LINK_MAX = 400
    /** Shared text is cut here before anything reads it. */
    const val SHARED_MAX = 2048
    private val HOST = Regex("[a-z0-9-]+(\\.[a-z0-9-]+)+")
    private val SUB = Regex("([a-z0-9-]+)\\.bandcamp\\.com")
    private val RELEASE = Regex("/(album|track)/([^/]+)")
    private val SLUG = Regex("[a-z0-9%_.~-]{1,300}")
    private val GENERIC = setOf("www", "music", "shop")
    private val URL_IN_TEXT = Regex("https?://\\S+", RegexOption.IGNORE_CASE)

    /**
     * A row's address. `item_url_path` is absolute in live answers and a bare path in older ones; an artist's own domain
     * comes as itself. Null when it does not parse.
     */
    private fun addressOf(root: String?, path: String?): Address? = runCatching {
        val base = java.net.URI(root ?: return null)
        val u = if (path.isNullOrEmpty()) base else base.resolve(java.net.URI(path))
        Address(u.host?.lowercase() ?: return null, if (path.isNullOrEmpty()) "" else u.rawPath.orEmpty().lowercase().trimEnd('/'))
    }.getOrNull()

    /** The link, or null when it is not a release's, an artist's or a label's page. */
    fun link(raw: String): SeedLink? {
        val text = raw.trim()
        if (text.isEmpty() || text.length > LINK_MAX) return null
        val u = runCatching { java.net.URI(text) }.getOrNull() ?: return null
        if ((u.scheme?.lowercase() != "https" && u.scheme?.lowercase() != "http") || u.rawUserInfo != null || u.port != -1) return null
        val host = u.host?.lowercase() ?: return null
        if (!HOST.matches(host) || host == "bandcamp.com" || host == "www.bandcamp.com") return null
        val path = u.rawPath.orEmpty().lowercase().trimEnd('/')
        RELEASE.matchEntire(path)?.let { m ->
            val slug = m.groupValues[2]
            if (!SLUG.matches(slug)) return null
            val words = runCatching { java.net.URLDecoder.decode(slug, "UTF-8") }.getOrDefault(slug)
            return SeedLink(if (m.groupValues[1] == "album") "a" else "t", host, path, words.replace('-', ' ').trim())
        }
        if (path != "" && path != "/music" && path != "/releases") return null
        val word = hostWord(host) ?: return null
        return SeedLink("b", host, "", word)
    }

    /** An artist's subdomain, or their own domain's longest label that is not www, music or shop; null for a deeper bandcamp.com host. */
    private fun hostWord(host: String): String? {
        SUB.matchEntire(host)?.let { return it.groupValues[1] }
        if (host.endsWith(".bandcamp.com")) return null
        return host.split(".").dropLast(1).filter { it !in GENERIC }.maxByOrNull { it.length }
    }

    /**
     * Text shared from another app (AC-23): cut to 2 KB, and the first address in it that is a link. Never fetched,
     * never logged, never sent to the Bandpass server. Null for anything else.
     */
    fun shared(text: String): SeedLink? =
        URL_IN_TEXT.findAll(text.take(SHARED_MAX)).firstNotNullOfOrNull { link(it.value.trimEnd('.', ',', ';', ':', '!', '?', ')', ']', '>', '"', '\'')) }

    /**
     * The row whose own address is the link's, host and path, or null: never a release that only shares its name. After an
     * exact host, an artist's own domain stands in for their bandcamp subdomain when the subdomain, without its hyphens, is one
     * of that domain's labels (x-kalay.bandcamp.com answers as xkalay.com); the path must still match.
     */
    fun match(link: SeedLink, hits: List<SearchHit>): SearchHit? {
        val sub = SUB.matchEntire(link.host)?.groupValues?.get(1)
        fun squash(s: String) = s.replace(Regex("[^a-z0-9]"), "")
        val same: (String) -> Boolean = { it == link.host }
        val stands: (String) -> Boolean = { host -> sub != null && host != "bandcamp.com" && !host.endsWith(".bandcamp.com") && host.split(".").any { squash(it) == squash(sub) } }
        for (accept in listOf(same, stands)) for (h in hits) {
            val kind = when (h.kind) { Kind.Album -> "a"; Kind.Track -> "t"; else -> "b" }
            val at = h.address ?: continue
            if (kind == link.kind && accept(at.host) && (kind == "b" || at.path == link.path)) return h
        }
        return null
    }

    /**
     * The link's row, through [call]'s pacing: one search by its words, for a release that misses one more with the artist's
     * words added, then the artist's words alone; three calls at most. No fan id: a lookup does not join the person's search
     * profile. `Got.Ok(null)`: Bandcamp's search does not list that page.
     */
    suspend fun lookup(call: Call, link: SeedLink): Got<SearchHit?> {
        val words = if (link.kind == "b") "" else SUB.matchEntire(link.host)?.groupValues?.get(1)?.replace('-', ' ') ?: hostWord(link.host).orEmpty()
        val texts = listOfNotNull(link.text, "${link.text} $words".take(LINK_MAX).takeIf { words.isNotEmpty() && words !in link.text }, words.takeIf { it.isNotEmpty() && it != link.text })
        for (text in texts) when (val r = ask(call, text, link.kind, null)) {
            is Got.Fail -> return r
            is Got.Ok -> match(link, r.value)?.let { return Got.Ok(it) }
        }
        return Got.Ok(null)
    }
}
