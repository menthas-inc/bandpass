package dev.bandpass.sync

import dev.bandpass.play.SavedQueue
import dev.bandpass.play.TrackRef
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.channels.trySendBlocking
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/** Spec 038: a press a remote sends and the player does (the closed list, AC-28). */
sealed interface RemoteDo {
    data object Play : RemoteDo
    data object Pause : RemoteDo
    data object Next : RemoteDo
    data object Previous : RemoteDo
    data object Retry : RemoteDo
    data object Yield : RemoteDo
    data class AlbumStep(val by: Int) : RemoteDo
    data class Seek(val ms: Long) : RemoteDo
    data class Jump(val v: Int, val at: Int) : RemoteDo
    data class Remove(val v: Int, val at: Int) : RemoteDo
    data class Move(val v: Int, val from: Int, val to: Int) : RemoteDo
    data class Clear(val v: Int) : RemoteDo
    data class Start(val queue: SavedQueue) : RemoteDo
    data class Album(val refs: List<TrackRef>, val source: String) : RemoteDo
    data class Add(val refs: List<TrackRef>, val next: Boolean) : RemoteDo
}

/** One event of the held stream. [now] is the server's clock, which a device never compares with its own wall clock (AC-8). */
data class RemoteEvent(val now: Long, val body: Body) {
    sealed interface Body {
        data class State(val s: RemoteState) : Body
        data class Press(val id: String, val from: String, val d: RemoteDo) : Body
        data class Watched(val on: Boolean) : Body
        data class Lost(val to: String) : Body
        data object Beat : Body
    }
}

/** The player as the server holds it, for a device that is not the player. [player] null: none ([was] when the role just ended, [fresh] while the server has been up under a minute). */
data class RemoteState(
    val player: String? = null, val was: String? = null, val you: Boolean = false, val fresh: Boolean = false, val quiet: Boolean = false,
    val v: Int = 0, val index: Int = 0, val positionMs: Long = 0, val ageMs: Long = 0, val durationMs: Long = 0,
    /** Only when [v] is new to this connection, with the line that says where it came from. */
    val queue: List<TrackRef>? = null, val source: String = "",
    val sounding: Boolean = false, val starting: Boolean = false, val note: String = "",
    /** The press this answers, refused when [no]; a yield's answer also carries what the move takes along. */
    val did: String? = null, val no: Boolean = false, val plays: Int = 0, val playedS: Int = 0, val heard: Boolean = false,
)

/** What the player posts: its state, or [end]. */
data class RemotePost(
    val claim: Boolean = false, val end: Boolean = false,
    val v: Int = 0, val index: Int = 0, val positionMs: Long = 0, val durationMs: Long = 0,
    val queue: List<TrackRef>? = null, val source: String = "",
    val sounding: Boolean = false, val starting: Boolean = false, val note: String = "",
    val did: String? = null, val no: Boolean = false, val plays: Int = 0, val playedS: Int = 0, val heard: Boolean = false,
)

sealed interface RemoteReply {
    /** [now] is the server's clock, to set an answer against the stream's events: the two come on different connections. */
    data class Ok(val now: Long = 0) : RemoteReply
    /** Another device is the player. */
    data class Conflict(val player: String?) : RemoteReply
    /** Refused, or the server could not be reached. */
    data object Failed : RemoteReply
}

/** The server's three routes. The real one is [HttpRemote]; a test's is a fake. */
interface RemoteTransport {
    /** The held stream; it ends when the connection does, and a cancelled collector closes it. */
    fun live(): Flow<RemoteEvent>
    suspend fun post(post: RemotePost): RemoteReply
    suspend fun press(id: String, press: RemoteDo): RemoteReply
}

/** The held stream's events and the two posts, read and written field by field: the queue's known fields alone, and a wrong one refuses the whole message (AC-28). */
object RemoteWire {
    const val MAX_TRACKS = 5_000
    const val MAX_TEXT = 300
    /** The server cuts words at 300 UTF-16 units; so do we, and never between the halves of a pair. */
    fun cut(s: String): String = if (s.length <= MAX_TEXT) s else s.take(if (s[MAX_TEXT - 1].isHighSurrogate()) MAX_TEXT - 1 else MAX_TEXT)
    internal fun words(s: String) = cut(Wire.words(s, Int.MAX_VALUE))

    /** One `data:` line of the stream; anything else (a comment, a blank, a cut or mistyped event) is null. */
    fun event(line: String): RemoteEvent? {
        if (!line.startsWith("data:")) return null
        val o = runCatching { Json.parseToJsonElement(line.drop(5)) as? JsonObject }.getOrNull() ?: return null
        val r = Read(o)
        val now = r.int("now"); val kind = r.str("event")
        if (r.bad) return null
        val body: RemoteEvent.Body? = when (kind) {
            "beat" -> RemoteEvent.Body.Beat
            "watched" -> r.bool("on").let { if (r.bad) null else RemoteEvent.Body.Watched(it) }
            "lost" -> r.str("to").let { if (r.bad) null else RemoteEvent.Body.Lost(it) }
            "press" -> press(o)?.let { (id, from, d) -> RemoteEvent.Body.Press(id, from, d) }
            "state" -> state(o)?.let { RemoteEvent.Body.State(it) }
            else -> null
        }
        return body?.let { RemoteEvent(now, it) }
    }

    private fun state(o: JsonObject): RemoteState? {
        val r = Read(o)
        var s = RemoteState()
        val p = o["player"]
        if (p != null && p !is JsonNull) {
            val name = ((p as? JsonObject)?.get("name") as? JsonPrimitive)?.takeIf { it.isString }?.content ?: return null
            s = s.copy(player = words(name), v = r.int("v").toInt(), index = r.int("index").toInt(), positionMs = r.int("positionMs"), ageMs = r.int("ageMs"), durationMs = r.int("durationMs"),
                sounding = r.bool("sounding"), starting = r.bool("starting"), note = words(r.str("note", "")), quiet = r.bool("quiet", false), you = r.bool("you", false))
            if (o.containsKey("queue")) {
                val refs = refs(o["queue"]!!) ?: return null
                s = s.copy(queue = refs, source = words(r.str("source", "")))
                if (s.index >= refs.size) return null
            }
        } else s = s.copy(was = (o["was"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { words(it) }, fresh = r.bool("fresh", false), you = r.bool("you", false))
        o["did"]?.takeIf { it !is JsonNull }?.let { d ->
            val did = (d as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { words(it) }
            if (did.isNullOrEmpty()) return null
            s = s.copy(did = did)
        }
        s = s.copy(no = r.bool("no", false), plays = r.int("plays", 0).toInt(), playedS = r.int("playedS", 0).toInt(), heard = r.bool("heard", false))
        return if (r.bad) null else s
    }

    private fun press(o: JsonObject): Triple<String, String, RemoteDo>? {
        val r = Read(o)
        val id = r.str("id"); val from = words(r.str("who")); val kind = r.str("press")
        val d: RemoteDo? = when (kind) {
            "play" -> RemoteDo.Play
            "pause" -> RemoteDo.Pause
            "next" -> RemoteDo.Next
            "previous" -> RemoteDo.Previous
            "retry" -> RemoteDo.Retry
            "yield" -> RemoteDo.Yield
            "albumStep" -> r.int("by", min = -1).toInt().let { if (it == 0 || it > 1) null else RemoteDo.AlbumStep(it) }
            "seek" -> RemoteDo.Seek(r.int("ms"))
            "jump" -> RemoteDo.Jump(r.int("v").toInt(), r.int("at").toInt())
            "remove" -> RemoteDo.Remove(r.int("v").toInt(), r.int("at").toInt())
            "move" -> RemoteDo.Move(r.int("v").toInt(), r.int("from").toInt(), r.int("to").toInt())
            "clear" -> RemoteDo.Clear(r.int("v").toInt())
            "start" -> saved(o["queue"])?.let { RemoteDo.Start(it) }
            "album" -> o["refs"]?.let(::refs)?.let { RemoteDo.Album(it, words(r.str("source", ""))) }
            "add" -> o["refs"]?.let(::refs)?.let { RemoteDo.Add(it, r.bool("next", false)) }
            else -> null
        }
        if (r.bad || id.isEmpty() || d == null) return null
        return Triple(id, from, d)
    }

    private fun saved(e: JsonElement?): SavedQueue? {
        val o = e as? JsonObject ?: return null
        val items = o["items"]?.let(::refs) ?: return null
        val r = Read(o)
        val q = SavedQueue(words(r.str("source", "")), items, r.int("index").toInt(), r.int("positionMs"))
        return if (r.bad || q.index >= items.size) null else q
    }

    private fun refs(e: JsonElement): List<TrackRef>? {
        val a = e as? JsonArray ?: return null
        if (a.size > MAX_TRACKS) return null
        return a.map { ref(it) ?: return null }
    }

    /** TrackRef's own fields and types, and nothing else (server/remote.mjs REF); the words are cleaned and cut again here. */
    private fun ref(e: JsonElement): TrackRef? {
        val o = e as? JsonObject ?: return null
        val r = Read(o)
        val type = r.str("type")
        if (type != "a" && type != "t") return null
        val t = TrackRef(r.int("bandId"), type, r.int("tralbumId"), r.int("trackId"),
            title = words(r.str("title", "")), artist = words(r.str("artist", "")), artId = r.int("artId", 0), album = words(r.str("album", "")),
            lead = r.bool("lead", false), albumId = r.int("albumId", 0), queued = r.bool("queued", false), origin = words(r.str("origin", "")),
            scene = r.int("scene", -1, min = -1), sceneName = words(r.str("sceneName", "")), pick = r.int("pick", 0, min = -1),
            how = words(r.str("how", "")), guest = r.bool("guest", false))
        return if (r.bad) null else t
    }

    // ---- Writing ----

    fun postBody(p: RemotePost): String = buildJsonObject {
        if (p.end) { put("end", true); return@buildJsonObject }
        put("claim", p.claim); put("v", p.v); put("index", p.index); put("positionMs", p.positionMs); put("sounding", p.sounding)
        put("starting", p.starting); put("durationMs", p.durationMs); put("note", cut(p.note))
        p.queue?.let { put("queue", JsonArray(it.map(::value))); put("source", cut(p.source)) }
        p.did?.let { put("did", it); put("no", p.no); put("plays", p.plays); put("playedS", p.playedS); put("heard", p.heard) }
    }.toString()

    fun pressBody(id: String, d: RemoteDo): String = buildJsonObject {
        put("id", id)
        when (d) {
            RemoteDo.Play -> put("press", "play")
            RemoteDo.Pause -> put("press", "pause")
            RemoteDo.Next -> put("press", "next")
            RemoteDo.Previous -> put("press", "previous")
            RemoteDo.Retry -> put("press", "retry")
            RemoteDo.Yield -> put("press", "yield")
            is RemoteDo.AlbumStep -> { put("press", "albumStep"); put("by", d.by) }
            is RemoteDo.Seek -> { put("press", "seek"); put("ms", d.ms) }
            is RemoteDo.Jump -> { put("press", "jump"); put("v", d.v); put("at", d.at) }
            is RemoteDo.Remove -> { put("press", "remove"); put("v", d.v); put("at", d.at) }
            is RemoteDo.Move -> { put("press", "move"); put("v", d.v); put("from", d.from); put("to", d.to) }
            is RemoteDo.Clear -> { put("press", "clear"); put("v", d.v) }
            is RemoteDo.Start -> { put("press", "start"); put("queue", buildJsonObject {
                put("source", d.queue.source); put("items", JsonArray(d.queue.items.map(::value))); put("index", d.queue.index); put("positionMs", d.queue.positionMs) }) }
            is RemoteDo.Album -> { put("press", "album"); put("refs", JsonArray(d.refs.map(::value))); put("source", d.source) }
            is RemoteDo.Add -> { put("press", "add"); put("refs", JsonArray(d.refs.map(::value))); put("next", d.next) }
        }
    }.toString()

    private fun value(r: TrackRef): JsonObject = buildJsonObject {
        put("bandId", r.bandId); put("type", r.type); put("tralbumId", r.tralbumId); put("trackId", r.trackId); put("title", cut(r.title))
        put("artist", cut(r.artist)); put("artId", r.artId); put("album", cut(r.album)); put("lead", r.lead); put("albumId", r.albumId)
        put("queued", r.queued); put("origin", cut(r.origin)); put("scene", r.scene); put("sceneName", cut(r.sceneName)); put("pick", r.pick)
        put("how", cut(r.how)); put("guest", r.guest)
    }

    /** AC-4: the device's kind as the system gives it, never the name the person gave the phone: printable ASCII, 40 characters at most. */
    fun kind(model: String?): String = model.orEmpty().filter { it in ' '..'~' }.take(40).trim().ifEmpty { "Android" }

    /** One object's fields: a missing one takes its default, or marks the whole message bad when it has none; a wrong one always does. */
    private class Read(val o: JsonObject) {
        var bad = false
        private fun <T> field(k: String, d: T?, read: (JsonPrimitive) -> T?): T? {
            val v = o[k]
            if (v == null || v is JsonNull) { if (d == null) bad = true; return d }
            return (v as? JsonPrimitive)?.let(read) ?: run { bad = true; d }
        }
        fun int(k: String, d: Long? = null, min: Long = 0): Long = field(k, d) { p -> p.takeIf { !it.isString }?.longOrNull?.takeIf { it >= min } } ?: 0
        fun str(k: String, d: String? = null): String = field(k, d) { p -> p.takeIf { it.isString }?.content } ?: ""
        fun bool(k: String, d: Boolean? = null): Boolean = field(k, d) { p -> p.takeIf { !it.isString }?.booleanOrNull } ?: false
    }
}

/**
 * The server's remote-control routes (spec 038). The token is a header alone, read at each call, as the device's id is; the device's id and its kind (never its name) go with every call (AC-4, AC-27).
 * A redirect is not followed, and no cookie is kept.
 */
class HttpRemote(base: String, private val token: suspend () -> String?, private val device: suspend () -> String, private val name: String) : RemoteTransport {
    private val base = base.trimEnd('/')

    private suspend fun open(method: String, path: String, body: String?, timeoutMs: Int): HttpURLConnection? {
        val t = token() ?: return null
        val c = URL(base + path).openConnection() as HttpURLConnection
        c.instanceFollowRedirects = false; c.useCaches = false; c.connectTimeout = CALL_MS; c.readTimeout = timeoutMs
        c.setRequestProperty("Authorization", "Bearer $t"); c.setRequestProperty("X-Device", device()); c.setRequestProperty("X-Device-Name", name)
        c.requestMethod = method
        if (body != null) { c.doOutput = true; c.setRequestProperty("Content-Type", "application/json"); c.outputStream.use { it.write(body.toByteArray()) } }
        return c
    }

    override fun live(): Flow<RemoteEvent> = callbackFlow {
        val held = AtomicReference<HttpURLConnection?>()
        val job = launch(Dispatchers.IO) {
            try {
                val c = open("GET", "/remote/live", null, IDLE_MS) ?: return@launch
                held.set(c)
                if (!isActive) { c.disconnect(); return@launch }
                if (c.responseCode == 200) c.inputStream.bufferedReader().useLines { lines -> for (l in lines) RemoteWire.event(l)?.let { trySendBlocking(it) } }
            } catch (e: IOException) {
            } catch (e: SecurityException) {
            } finally { close() }
        }
        // A read that is blocked ends when its connection is closed.
        awaitClose { held.get()?.disconnect(); job.cancel() }
    }

    override suspend fun post(post: RemotePost) = send("/remote/state", RemoteWire.postBody(post))
    /** A press is given up on after five seconds (AC-8), so one still on its way then must not arrive. */
    override suspend fun press(id: String, press: RemoteDo) = send("/remote/press", RemoteWire.pressBody(id, press), PRESS_MS)

    private suspend fun send(path: String, body: String, timeoutMs: Int = CALL_MS): RemoteReply = withContext(Dispatchers.IO) {
        try {
            val c = open("POST", path, body, timeoutMs) ?: return@withContext RemoteReply.Failed
            try {
                val status = c.responseCode
                val o = (if (status == 200 || status == 409) runCatching { Json.parseToJsonElement(String((if (status == 200) c.inputStream else c.errorStream).use { it.readNBytes(1_000) })).jsonObject }.getOrNull() else null)
                when (status) {
                    200 -> RemoteReply.Ok((o?.get("now") as? JsonPrimitive)?.longOrNull ?: 0)
                    409 -> RemoteReply.Conflict((o?.get("player") as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { RemoteWire.words(it) })
                    else -> RemoteReply.Failed
                }
            } finally { c.disconnect() }
        } catch (e: IOException) { RemoteReply.Failed } catch (e: SecurityException) { RemoteReply.Failed }
    }

    private companion object {
        /** Longer than the longest beat (four minutes), so a quiet stream is not cut. */
        const val IDLE_MS = 330_000; const val CALL_MS = 10_000; const val PRESS_MS = 4_000
    }
}
