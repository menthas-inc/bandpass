package dev.bandpass.bandcamp

import kotlinx.serialization.Serializable

/**
 * `POST /collect_item_cb` and `/uncollect_item_cb` with the page's crumb (src/host/wishlist.ts, crumb.ts): the first post
 * takes the crumb in the page, a crumb challenge is replayed once with the crumb it hands back. The crumb is a local.
 */
object Wishlist {
    @Serializable private class Answer(val ok: Boolean? = null, val error: String? = null, val crumb: String? = null, val reason: String? = null)

    suspend fun set(call: Call, fanId: Long, itemType: String, itemId: Long, bandId: Long, on: Boolean): Got<Unit> {
        if (itemType != "a" && itemType != "t" || fanId <= 0 || itemId < 0 || bandId <= 0) return Got.Fail(Failure.Shape)
        val cb = if (on) "collect_item_cb" else "uncollect_item_cb"
        val base = mapOf("fan_id" to fanId.toString(), "item_id" to itemId.toString(), "item_type" to itemType, "band_id" to bandId.toString())
        var request = Request("/$cb", "POST", form = base, crumbFor = cb)
        repeat(2) { attempt ->
            val reply = when (val r = call(request)) { is Got.Fail -> return r; is Got.Ok -> r.value }
            if (reply.status !in 200..299 && reply.status != 400 && reply.status != 403) return Got.Fail(Failure.Http(reply.status))
            val a = when (val d = decode(reply.body, Answer.serializer())) { is Got.Fail -> return d; is Got.Ok -> d.value }
            if (a.ok == true) return Got.Ok(Unit)
            if (attempt == 0 && a.error == "invalid_crumb" && a.crumb != null && a.crumb.length in 1..399 && a.crumb != request.form?.get("crumb")) {
                request = Request("/$cb", "POST", form = base + ("crumb" to a.crumb))
            } else {
                return Got.Fail(Failure.Http(403, a.reason?.takeIf { it.matches(Regex("[a-z_]{1,32}")) }))
            }
        }
        return Got.Fail(Failure.Http(403))
    }
}
