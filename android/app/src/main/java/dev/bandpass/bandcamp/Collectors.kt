package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

data class CollectorsPage(val fans: List<Thumb>, val more: Boolean, val token: String?)
data class Buyers(val fanIds: List<Long>, val complete: Boolean)

/** `POST /api/tralbumcollectors/2/initial` and `/thumbs`: who bought an item, as fan ids (src/host/supporters.ts). */
object Collectors {
    private const val PAGE = 500
    private const val PAGES = 2
    @Suppress("PropertyName") @Serializable private class Row(val fan_id: Long, val image_id: Long? = null, val token: String? = null)
    @Suppress("PropertyName") @Serializable private class Initial(val thumbs: List<JsonElement>, val more_thumbs_available: Boolean)
    @Suppress("PropertyName") @Serializable private class Page(val results: List<JsonElement>, val more_available: Boolean)

    private fun rows(list: List<JsonElement>, more: Boolean): Got<CollectorsPage> {
        val rows = list.mapNotNull { runCatching { lenient.decodeFromJsonElement(Row.serializer(), it) }.getOrNull() }
        if (list.isNotEmpty() && rows.isEmpty()) return Got.Fail(Failure.Shape)
        return Got.Ok(CollectorsPage(rows.map { Thumb(it.fan_id, it.image_id?.takeIf { id -> id > 0 } ?: 0) }, more, rows.lastOrNull { it.token != null }?.token))
    }

    fun parseInitial(body: String) = decode(body, Initial.serializer()).then { rows(it.thumbs, it.more_thumbs_available) }
    fun parsePage(body: String) = decode(body, Page.serializer()).then { rows(it.results, it.more_available) }

    /** Up to two pages of 500, the desktop's page cap; the paging token stays in this function. [pages]: 1 for a thin Like this seed, one call (spec 020 AC-24). */
    suspend fun fetch(call: Call, type: String, id: Long, pages: Int = PAGES): Got<Buyers> {
        if (type != "a" && type != "t") return Got.Fail(Failure.Shape)
        val base = buildJsonObject { put("tralbum_type", JsonPrimitive(type)); put("tralbum_id", JsonPrimitive(id)) }
        var page = call(Request("/api/tralbumcollectors/2/initial", "POST", json = buildJsonObject {
            base.forEach { (k, v) -> put(k, v) }; put("reviews_count", JsonPrimitive(0)); put("thumbs_count", JsonPrimitive(PAGE))
        })).body().then(::parseInitial)
        val seen = LinkedHashSet<Long>()
        var read = 0
        while (true) {
            val p = when (page) { is Got.Fail -> return page; is Got.Ok -> page.value }
            read++
            val before = seen.size
            p.fans.forEach { seen += it.fanId }
            if (!p.more || p.token == null || read >= pages || seen.size == before) return Got.Ok(Buyers(seen.toList(), !p.more))
            page = call(Request("/api/tralbumcollectors/2/thumbs", "POST", json = buildJsonObject {
                base.forEach { (k, v) -> put(k, v) }; put("token", JsonPrimitive(p.token)); put("count", JsonPrimitive(PAGE))
            })).body().then(::parsePage)
        }
    }
}
