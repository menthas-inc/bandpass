package dev.bandpass.data

import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.Bands
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import kotlinx.serialization.json.Json

/** What an artist or label page has to draw: the page held (maybe stale), and why it could not be read again. */
data class BandRead(val band: Band?, val failure: Failure?)

/** Artist and label pages (feature spec item 7): one `band_details` read, kept by 010's freshness rule. */
class BandStore(private val db: Db, private val clock: () -> Long = System::currentTimeMillis) {
    private val dao = db.following()

    suspend fun band(call: Call, bandId: Long): BandRead {
        val now = clock()
        val held = dao.band(bandId)?.let { row -> runCatching { json.decodeFromString(Band.serializer(), row.projection) }.getOrNull()?.let { it to row.fetchedAt } }
        if (held != null && now - held.second < freshFor(newest(held.first), now)) return BandRead(held.first, null)
        return when (val r = Bands.fetch(call, bandId)) {
            is Got.Ok -> { dao.putBand(BandRow(bandId, json.encodeToString(Band.serializer(), r.value), now)); BandRead(r.value, null) }
            is Got.Fail -> BandRead(held?.first, r.failure)
        }
    }

    companion object {
        const val DAY_MS = 86_400_000L
        const val WEEK_MS = 7 * DAY_MS
        private val json = Json { ignoreUnknownKeys = true }
        fun newest(b: Band) = b.releases.maxOfOrNull { it.releasedAt } ?: 0
        /** 010's rule: a band that released inside ninety days is read again after a day, any other after a week. */
        fun freshFor(newestRelease: Long, now: Long): Long = if (newestRelease > 0 && now / 1000 - newestRelease < 90 * 86_400L) DAY_MS else WEEK_MS
        fun decode(row: BandRow): Band? = runCatching { json.decodeFromString(Band.serializer(), row.projection) }.getOrNull()
    }
}
