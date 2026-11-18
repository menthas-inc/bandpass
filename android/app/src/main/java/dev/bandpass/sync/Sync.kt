package dev.bandpass.sync

import dev.bandpass.data.Heard
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/**
 * Spec 006 slice B on the phone: the heard record synced with the Bandpass server, as the extension does it (src/sync/).
 * The record only grows, so the merge is a union. Nothing that authenticates to Bandcamp is sent: these calls are native,
 * with no cookie, to our own server, and a body is built from its named fields alone.
 */
object Wire {
    private val KEY = Regex("[at]\\d{1,16}")
    const val MAX_MARKS = 5_000
    private const val DAY_MS = 86_400_000L

    /** A mark as it crosses the wire, `[key, firstHeardMs]`, or null for anything else (tests/fixtures/heard-pairs.json). */
    fun mark(e: JsonElement): Heard? {
        val pair = e as? JsonArray ?: return null
        if (pair.size != 2) return null
        val key = (pair[0] as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return null
        val at = number(pair[1]) ?: return null
        return if (KEY.matches(key) && at > 0) Heard(key, at) else null
    }

    /** The heard request's body: `since` and `add`, item keys and times, and nothing else. */
    fun heardBody(since: Long, add: List<Heard>): String = buildJsonObject {
        put("since", since)
        putJsonArray("add") { add.forEach { addJsonArray { add(it.key); add(it.at) } } }
    }.toString()

    /** The server's answer, or null when it is of another shape: nothing of such an answer is used. A time more than a day ahead is another shape. */
    fun heardPage(text: String, now: Long): HeardPage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val seq = number(o["seq"])?.takeIf { it >= 0 } ?: return null
        val more = (o["more"] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull ?: return null
        val rows = (o["add"] as? JsonArray)?.takeIf { it.size <= MAX_MARKS } ?: return null
        val add = rows.map { mark(it)?.takeIf { m -> m.at <= now + DAY_MS } ?: return null }
        HeardPage(seq, add, more)
    }.getOrNull()

    fun fan(text: String): Long? = runCatching { number(Json.parseToJsonElement(text).jsonObject["fanId"])?.takeIf { it > 0 } }.getOrNull()

    /** A JSON number that is a whole number; a string holding digits is not one. */
    private fun number(e: JsonElement?): Long? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull
}

data class HeardPage(val seq: Long, val add: List<Heard>, val more: Boolean)

sealed interface Answer<out T> {
    data class Ok<T>(val value: T) : Answer<T>
    data object Refused : Answer<Nothing>
    data object Unreachable : Answer<Nothing>
}

interface Server {
    suspend fun me(token: String): Answer<Long>
    suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage>
}

/** The server over HTTPS. No cookie store is attached to these connections, and a redirect is not followed. */
class HttpServer(private val base: String) : Server {
    override suspend fun me(token: String) = call(token, "/me", null) { Wire.fan(it) }
    override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long) = call(token, "/sync/heard", Wire.heardBody(since, add)) { Wire.heardPage(it, now) }

    private suspend fun <T : Any> call(token: String, path: String, body: String?, read: (String) -> T?): Answer<T> = withContext(Dispatchers.IO) {
        try {
            val c = URL(base + path).openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false; c.useCaches = false
                c.connectTimeout = TIMEOUT_MS; c.readTimeout = TIMEOUT_MS
                c.setRequestProperty("Authorization", "Bearer $token")
                if (body != null) { c.requestMethod = "POST"; c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(body.toByteArray()) } }
                when (c.responseCode) {
                    401 -> Answer.Refused
                    200 -> read(c.inputStream.bufferedReader().use { it.readText() })?.let { Answer.Ok(it) } ?: Answer.Unreachable
                    else -> Answer.Unreachable
                }
            } finally { c.disconnect() }
        } catch (e: IOException) { Answer.Unreachable } catch (e: SecurityException) { Answer.Unreachable }
    }

    private companion object { const val TIMEOUT_MS = 20_000 }
}

/** What the phone remembers about the sync; present exactly while a token is. Times are this phone's clock. */
@Serializable
data class SyncState(val fanId: Long, val heardSeq: Long = 0, val pushedAt: Long = 0, val syncedAt: Long = 0, val error: String? = null) {
    companion object { const val REFUSED = "refused"; const val OTHER = "other-account"; const val UNREACHABLE = "unreachable" }
}

/** Where the token and the standing are kept (data/Settings, the token sealed by [TokenBox]). */
interface SyncStore {
    suspend fun token(): String?
    suspend fun state(): SyncState?
    /** False when the token could not be kept; nothing is then stored. */
    suspend fun connect(token: String, state: SyncState): Boolean
    suspend fun save(state: SyncState)
    suspend fun clear()
}

/** The heard table, as the sync needs it. */
interface HeardPort {
    suspend fun since(afterMs: Long): List<Heard>
    /** Keys already there keep their first time. */
    suspend fun add(rows: List<Heard>)
}

enum class Outcome { None, Quiet, OtherAccount, Ok, Refused, Unreachable }

class HeardSync(private val server: Server?, private val store: SyncStore, private val heard: HeardPort, private val now: () -> Long = System::currentTimeMillis) {
    private val lock = Mutex()
    /** A refused token is not tried again before the app next starts (AC-10): this object lives as long as the process. */
    private var quiet = false
    private var lastTry = 0L
    val hasServer get() = server != null

    /** The pasted token (AC-9): checked with the server, kept only if it answers, then the first sync. */
    suspend fun connect(token: String): Outcome = lock.withLock {
        val s = server ?: return Outcome.Unreachable
        val clean = token.trim()
        if (!TOKEN.matches(clean)) return Outcome.Refused
        when (val me = s.me(clean)) {
            is Answer.Ok -> {
                if (!store.connect(clean, SyncState(me.value))) return Outcome.Unreachable
                quiet = false
                once(null)
            }
            Answer.Refused -> Outcome.Refused
            Answer.Unreachable -> Outcome.Unreachable
        }
    }

    /** Disconnect this device (AC-19): the token and the cursor go, every mark stays. */
    suspend fun disconnect() = lock.withLock { store.clear() }

    /** One sync, never two at once, and at most one a minute. [fan]: the fan logged in to Bandcamp on this phone, when known. */
    suspend fun run(fan: Long? = null): Outcome = lock.withLock {
        if (now() - lastTry < MINUTE_MS) return Outcome.None
        once(fan)
    }

    private suspend fun once(fan: Long?): Outcome {
        val s = server ?: return Outcome.None
        val state = store.state() ?: return Outcome.None
        lastTry = now()
        // The standing is there and the token cannot be opened (the Keystore's key is gone after a restore, say): ask for it
        // again, as for a replaced one, where a silent stop would leave "Synced 3 h ago" on the screen for good.
        val token = store.token() ?: run { store.save(state.copy(error = SyncState.REFUSED)); return Outcome.Refused }
        if (quiet) return Outcome.Quiet
        // The stores are the logged-in fan's: a token for another account pushes and pulls nothing (AC-11).
        if (fan != null && fan != state.fanId) { store.save(state.copy(error = SyncState.OTHER)); return Outcome.OtherAccount }
        val startedAt = now()
        // A mark is stamped when it is written, so "since the last push" is a time on this phone's own clock; the second of
        // overlap is for a write racing the read, and sending a mark twice is harmless (the server keeps the first).
        val mine = heard.since(state.pushedAt - 1000)
        var seq = state.heardSeq
        val pulled = ArrayList<Heard>()
        var i = 0; var round = 0
        while (true) {
            val r = if (round < MAX_ROUNDS) s.heard(token, seq, mine.subList(minOf(i, mine.size), minOf(i + Wire.MAX_MARKS, mine.size)), startedAt) else Answer.Unreachable
            when (r) {
                is Answer.Ok -> { pulled += r.value.add; seq = r.value.seq; i += Wire.MAX_MARKS; round++; if (i >= mine.size && !r.value.more) break }
                Answer.Refused -> { quiet = true; store.save(state.copy(error = SyncState.REFUSED)); return Outcome.Refused }
                Answer.Unreachable -> { store.save(state.copy(error = SyncState.UNREACHABLE)); return Outcome.Unreachable }
            }
        }
        // Written only now, with every mark of this phone's sent (the same order of things as the extension).
        if (pulled.isNotEmpty()) heard.add(pulled)
        store.save(SyncState(state.fanId, seq, startedAt, now()))
        return Outcome.Ok
    }

    companion object {
        private val TOKEN = Regex("bp_[A-Za-z0-9_-]{20,100}")
        private const val MINUTE_MS = 60_000L
        private const val MAX_ROUNDS = 50   // a quarter of a million marks in one sync, past the server's ceiling for a fan

        /** The admin screen's one line, the extension's words (src/sync/client.ts statusLine). [waiting]: marks made here since the last push. */
        fun statusLine(state: SyncState?, waiting: Int, now: Long): String = when {
            state == null -> "Not connected"
            state.error == SyncState.REFUSED -> "Not connected. That token no longer works."
            state.error == SyncState.OTHER -> "This token belongs to another Bandcamp account."
            state.error == SyncState.UNREACHABLE -> (if (waiting > 0) "$waiting change${if (waiting == 1) "" else "s"} waiting. " else "") + "Cannot reach the server."
            state.syncedAt == 0L -> "First sync running"
            else -> {
                val s = maxOf(0L, (now - state.syncedAt + 500) / 1000)
                if (s < 60) "Synced just now" else if (s < 3_600) "Synced ${(s + 30) / 60} min ago" else "Synced ${(s + 1_800) / 3_600} h ago"
            }
        }
    }
}
