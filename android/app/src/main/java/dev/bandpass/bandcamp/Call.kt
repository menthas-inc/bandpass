package dev.bandpass.bandcamp

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** A paced call: the adapters see only this, never the engine (impl-spec, Shape). */
typealias Call = suspend (Request) -> Got<Reply>

internal val lenient = Json { ignoreUnknownKeys = true; coerceInputValues = true; explicitNulls = false }

/** Parses a body against its schema; anything else is Bandcamp having changed something. */
internal fun <T> decode(body: String, serializer: KSerializer<T>): Got<T> =
    runCatching { Got.Ok(lenient.decodeFromString(serializer, body)) }.getOrElse { Got.Fail(Failure.Shape) }

/** A 2xx JSON answer's body, or why not. */
internal fun Got<Reply>.body(): Got<String> = when (this) {
    is Got.Fail -> this
    is Got.Ok -> if (value.status in 200..299) Got.Ok(value.body) else Got.Fail(Failure.Http(value.status))
}

internal inline fun <A, B> Got<A>.then(f: (A) -> Got<B>): Got<B> = when (this) { is Got.Fail -> this; is Got.Ok -> f(value) }

private val bandcampDate = DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm:ss zzz", Locale.ENGLISH)
/** Bandcamp's "07 Sep 2026 18:07:39 GMT" as unix seconds; 0 when it does not parse. */
internal fun bandcampSeconds(s: String?): Long = s?.let { runCatching { ZonedDateTime.parse(it, bandcampDate).toEpochSecond() }.getOrNull() } ?: 0

internal fun itemKey(type: String, id: Long) = "$type$id"
internal val KEY = Regex("[at]\\d+")
