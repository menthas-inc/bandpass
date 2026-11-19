package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

/** The person: who they are, what they own and wish for, and which fans they follow. */
data class Me(
    val fanId: Long, val owned: Set<String>, val wished: Set<String>, val following: Set<Long>,
    /** 021: the band of each owned or wished key, where the summary names one (src/host/collection.ts reads the same field). */
    val bands: Map<String, Long> = emptyMap(),
)

/** `GET /api/fan/2/collection_summary` (src/host/collection.ts). Logged out, Bandcamp answers an error object. */
object Summary {
    @Suppress("PropertyName") @Serializable private class Lookup(val item_type: String, val item_id: Long, val purchased: String? = null, val band_id: Long? = null)
    @Serializable private class Follows(val following: JsonObject? = null)
    @Suppress("PropertyName") @Serializable private class Inner(val tralbum_lookup: Map<String, Lookup>, val follows: Follows? = null)
    @Suppress("PropertyName") @Serializable private class Raw(val fan_id: Long, val collection_summary: Inner)
    @Serializable private class Error(val error: Boolean? = null)

    fun parse(body: String): Got<Me> {
        val err = runCatching { lenient.decodeFromString(Error.serializer(), body).error }.getOrNull()
        if (err == true) return Got.Fail(Failure.LoggedOut)
        return decode(body, Raw.serializer()).then { r ->
            val owned = mutableSetOf<String>(); val wished = mutableSetOf<String>(); val bands = HashMap<String, Long>()
            for ((key, v) in r.collection_summary.tralbum_lookup) {
                if (!KEY.matches(key)) continue
                if (v.purchased.isNullOrEmpty()) wished += key else owned += key
                v.band_id?.takeIf { it > 0 }?.let { bands[key] = it }
            }
            val following = r.collection_summary.follows?.following.orEmpty().keys.mapNotNull { it.toLongOrNull() }.toSet()
            Got.Ok(Me(r.fan_id, owned, wished, following, bands))
        }
    }

    suspend fun fetch(call: Call): Got<Me> = call(Request("/api/fan/2/collection_summary")).body().then(::parse)

}
