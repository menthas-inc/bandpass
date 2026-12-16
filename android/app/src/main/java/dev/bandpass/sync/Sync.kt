package dev.bandpass.sync

import dev.bandpass.data.Heard
import dev.bandpass.data.Listen
import dev.bandpass.data.Playlist
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.data.QueuedAction
import dev.bandpass.data.QueuedMisfit
import dev.bandpass.data.RecRow
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.SceneEntry
import dev.bandpass.feed.SceneIndex
import dev.bandpass.feed.SceneRadio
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
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.addJsonObject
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
 * Slice D adds the playlists (AC-27) and the plays, which are sent and never fetched (AC-30).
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
        val more = bool(o["more"]) ?: return null
        val rows = (o["add"] as? JsonArray)?.takeIf { it.size <= MAX_MARKS } ?: return null
        val add = rows.map { mark(it)?.takeIf { m -> m.at <= now + DAY_MS } ?: return null }
        HeardPage(seq, add, more)
    }.getOrNull()

    // ---- slice D. The shapes are server/state.mjs's, pinned on both sides by tests/fixtures/phone-wire.json. ----
    private val LIST_ID = Regex("[A-Za-z0-9-]{1,64}")
    const val MAX_LISTS = 500
    const val MAX_TRACKS = 2_000
    private const val TEXT = 200
    private const val SECONDS_MAX = 86_400

    /** Whether the server would take the row. One it would not is left out of a body: it would be refused every time, and everything sent with it. */
    fun sendable(p: Playlist) = LIST_ID.matches(p.id) && p.name.isNotEmpty() && p.name.length <= TEXT && p.createdAt >= 0 && p.lastAddedAt >= 0
    fun sendable(t: PlaylistTrack) = LIST_ID.matches(t.playlistId) && t.trackId > 0 && t.bandId >= 0 && (t.type == "a" || t.type == "t") && t.tralbumId >= 0 && t.artId >= 0 && t.position >= 0 && t.addedAt >= 0
    fun sendable(l: Listen, now: Long) = KEY.matches(l.key) && l.at > 0 && l.at <= now + 60_000 && l.seconds in 0..SECONDS_MAX && (l.outcome == "ended" || l.outcome == "skipped") &&
        (l.origin == null || ORIGIN.matches(l.origin)) && (l.album == null || ALBUM.matches(l.album)) && (l.duration == null || l.duration in 0..SECONDS_MAX) && (l.how == null || l.how in dev.bandpass.feed.Picks.WORDS)
    fun sendable(a: QueuedAction, now: Long) = KEY.matches(a.key) && (a.kind == "wishlist" || a.kind == "cart") && a.at > 0 && a.at <= now + 60_000
    /** 034 AC-7: the longest reason the server takes (server/state.mjs misfitsAdd). */
    const val REASON_MAX = 300
    /** A reason as it is kept and sent: one line, cut, null when nothing was said. */
    fun reason(typed: String): String? = words(typed, REASON_MAX).ifEmpty { null }
    fun sendable(m: QueuedMisfit, now: Long) = m.scene >= 0 && m.name.length in 1..TEXT && KEY.matches(m.key) && m.track >= 0 && m.at > 0 && m.at <= now + 60_000 && (m.reason == null || m.reason.length in 1..REASON_MAX)
    private val ALBUM = Regex("a\\d{1,16}")
    /** The device every row of this app's names (server/state.mjs DEVICES). */
    private const val DEVICE = "phone"
    /** A list's code as the server takes it (server/state.mjs ORIGIN): a title cannot pass. */
    private val ORIGIN = Regex("[a-z]{1,16}(@[0-9]{1,4}(\\.[0-9]{1,3})?)?")

    /** The playlists request's body. A playlist's name and a track's words travel here and nowhere else (AC-31). */
    fun playlistsBody(since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): String = buildJsonObject {
        put("since", since)
        putJsonArray("playlists") { lists.forEach { p -> addJsonObject { put("id", p.id); put("name", p.name); put("createdAt", p.createdAt); put("lastAddedAt", p.lastAddedAt); put("rank", p.rank); put("deleted", p.deleted) } } }
        putJsonArray("tracks") { tracks.forEach { t -> addJsonObject {
            put("playlistId", t.playlistId); put("trackId", t.trackId); put("bandId", t.bandId); put("type", t.type); put("tralbumId", t.tralbumId)
            put("title", t.title.take(TEXT)); put("artist", t.artist.take(TEXT)); put("album", t.album.take(TEXT)); put("artId", t.artId); put("position", t.position); put("addedAt", t.addedAt); put("removed", t.removed)
        } } }
    }.toString()

    /** The plays request's body: key, time, seconds, ending, the list the play was started from, the device, the album and the track's length; null where not known. */
    fun listensBody(rows: List<Listen>): String = buildJsonObject {
        putJsonArray("rows") { rows.forEach { l -> addJsonArray { add(l.key); add(l.at); add(l.seconds); add(l.outcome); add(l.origin); add(DEVICE); add(l.album); add(l.duration); if (l.how != null) add(l.how) } } }
    }.toString()

    /** The actions request's body: `[key, kind, time, device]` rows and nothing else. */
    fun actionsBody(rows: List<QueuedAction>): String = buildJsonObject {
        putJsonArray("rows") { rows.forEach { a -> addJsonArray { add(a.key); add(a.kind); add(a.at); add(DEVICE) } } }
    }.toString()

    /** The misfits request's body (034 AC-7): `[radio id, radio name, key, track, time, reason]` rows; null for no reason. */
    fun misfitsBody(rows: List<QueuedMisfit>): String = buildJsonObject {
        putJsonArray("rows") { rows.forEach { m -> addJsonArray { add(m.scene); add(m.name); add(m.key); add(m.track); add(m.at); add(m.reason) } } }
    }.toString()

    /** The server's playlists answer, or null when any of it is of another shape. A row read here has no stamp of this phone's: it was not changed here. */
    fun playlistPage(text: String): PlaylistPage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val seq = number(o["seq"])?.takeIf { it >= 0 } ?: return null
        val more = bool(o["more"]) ?: return null
        val lists = (o["playlists"] as? JsonArray)?.takeIf { it.size <= MAX_MARKS } ?: return null
        val tracks = (o["tracks"] as? JsonArray)?.takeIf { it.size <= MAX_MARKS } ?: return null
        PlaylistPage(seq, lists.map { playlist(it) ?: return null }, tracks.map { track(it) ?: return null }, more)
    }.getOrNull()

    private fun playlist(e: JsonElement): Playlist? {
        val o = e as? JsonObject ?: return null
        val rank = o["rank"].let { if (it == null || it is JsonNull) null else number(it)?.takeIf { n -> n in Int.MIN_VALUE..Int.MAX_VALUE }?.toInt() ?: return null }
        return Playlist(
            id = text(o["id"])?.takeIf(LIST_ID::matches) ?: return null, name = text(o["name"])?.takeIf { it.isNotEmpty() } ?: return null,
            createdAt = whole(o["createdAt"]) ?: return null, updatedAt = 0, lastAddedAt = whole(o["lastAddedAt"]) ?: return null, rank = rank, deleted = bool(o["deleted"]) ?: return null,
        )
    }

    private fun track(e: JsonElement): PlaylistTrack? {
        val o = e as? JsonObject ?: return null
        return PlaylistTrack(
            playlistId = text(o["playlistId"])?.takeIf(LIST_ID::matches) ?: return null, trackId = whole(o["trackId"])?.takeIf { it > 0 } ?: return null, bandId = whole(o["bandId"]) ?: return null,
            type = text(o["type"])?.takeIf { it == "a" || it == "t" } ?: return null, tralbumId = whole(o["tralbumId"]) ?: return null,
            title = text(o["title"]) ?: return null, artist = text(o["artist"]) ?: return null, album = text(o["album"]) ?: return null, artId = whole(o["artId"]) ?: return null,
            position = whole(o["position"])?.takeIf { it <= Int.MAX_VALUE }?.toInt() ?: return null, addedAt = whole(o["addedAt"]) ?: return null, removed = bool(o["removed"]) ?: return null, changedAt = 0,
        )
    }

    // ---- spec 021: Not for me. The body is since, add and remove and nothing else; the shapes are server/state.mjs's. ----
    private val FAN = Regex("\\d{1,16}")
    /** The server keeps 20,000 entries a fan; a set past that is not this server's answer. */
    const val MAX_SET = 20_000

    /** Whether the server would take the entry; one it would not is left out of a body, which would be refused whole. */
    fun sendable(h: Hidden) = (h.kind == "item" && KEY.matches(h.id)) || (h.kind == "fan" && FAN.matches(h.id))

    fun negativesBody(since: Long, add: List<Hidden>, remove: List<Hidden>): String = buildJsonObject {
        put("since", since)
        putJsonArray("add") { add.forEach { addJsonArray { add(it.kind); add(it.id) } } }
        putJsonArray("remove") { remove.forEach { addJsonArray { add(it.kind); add(it.id) } } }
    }.toString()

    /** The server's answer: its version, and the whole set unless nothing changed. Null when any of it is of another shape. */
    fun negativesPage(text: String): NegPage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val seq = number(o["seq"])?.takeIf { it >= 0 } ?: return null
        val raw = o["set"] ?: return NegPage(seq, null)
        val rows = (raw as? JsonArray)?.takeIf { it.size <= MAX_SET } ?: return null
        NegPage(seq, rows.map { e ->
            val pair = (e as? JsonArray)?.takeIf { it.size == 2 } ?: return null
            Hidden(text(pair[0]) ?: return null, text(pair[1]) ?: return null).takeIf(::sendable) ?: return null
        })
    }.getOrNull()

    // ---- spec 021: the server's nightly list. Untrusted like any answer: a shape, whole numbers, words cleaned and cut. ----
    const val MAX_RECS = 200
    private val SPACE = Regex("[\\s\\p{Z}]+")   // every kind of space and line break, the Unicode ones too
    private val UNSEEN = Regex("\\p{C}")   // control, direction and zero-width characters: none of them is drawn

    /** A word of the server's as the phone keeps and draws it. */
    fun words(s: String, max: Int): String = s.replace(SPACE, " ").replace(UNSEEN, "").trim().take(max)

    /**
     * A fan's list (ml/local/recs.py writes it), or null when it is of another shape, holds more than the server ever sends,
     * or was built for another fan: nothing of such an answer is used. A field this phone does not know is ignored, and an
     * album's own fields are optional: one without its words is kept, and simply cannot be drawn. An item is an album, or with
     * a track and no album a track sold on its own (025 AC-18); one with neither is another shape.
     */
    fun recs(text: String, fan: Long): RecsPage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        if (number(o["fan_id"]) != fan) return null
        val items = (o["items"] as? JsonArray)?.takeIf { it.size <= MAX_RECS } ?: return null
        val id = { e: JsonElement? -> number(e)?.takeIf { it > 0 } ?: 0L }
        val word = { e: JsonElement?, max: Int -> (e as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { words(it, max) }.orEmpty() }
        // An item listed twice is drawn once, where it first stands: a list is keyed by item.
        RecsPage(id(o["built_at"]), fans = fanPicks(o["fans"]), rows = items.mapIndexed { i, e ->
            val item = e as? JsonObject ?: return null
            // No album, or a positive whole number: an album id of any other kind is another shape, not a track.
            val album = item["album_id"].let { if (it == null || it is JsonNull) 0L else number(it)?.takeIf { n -> n > 0 } ?: return null }
            val track = id(item["track_id"])
            if (album == 0L && track == 0L) return null
            RecRow(
                rank = i + 1, albumId = album, bandId = id(item["band_id"]),
                title = word(item["title"], TEXT), artist = word(item["artist"], TEXT), artId = id(item["art_id"]), trackId = track,
                reason = word((item["reasons"] as? JsonArray)?.firstOrNull(), REASON), isNew = bool(item["new"]) == true,
            )
        }.distinctBy { it.key })
    }.getOrNull()
    private const val REASON = 120

    // ---- spec 030: the fans to follow, beside the list in the same file ----
    const val MAX_FANS = 200
    private const val NAME = 100
    private val USERNAME = Regex("[A-Za-z0-9_-]{1,64}")

    /** An entry of another shape is left out and the rest stand; a field of another shape is no fans, and costs the list nothing (AC-5). */
    fun fanPicks(e: JsonElement?): List<FanPick> = (e as? JsonArray)?.mapNotNull { x ->
        val o = x as? JsonObject ?: return@mapNotNull null
        val id = number(o["fan_id"])?.takeIf { it > 0 } ?: return@mapNotNull null
        val user = (o["username"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf(USERNAME::matches) ?: return@mapNotNull null
        val name = (o["name"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { words(it, NAME) }.orEmpty().ifEmpty { user }
        val count = { k: String -> number(o[k])?.takeIf { it in 0..1_000_000 }?.toInt() ?: 0 }
        FanPick(id, user, name, count("before"), count("per_year"), number(o["image_id"])?.takeIf { it > 0 } ?: 0, count("bought"))
    }?.distinctBy { it.fanId }?.take(MAX_FANS).orEmpty()

    /**
     * The list's age in the extension's words (src/sync/lists.ts listNote, 006 AC-24): nothing for a fresh list, its date
     * once it is over three days old, and that the server did not answer when this is a kept copy. Month names are fixed
     * here, as there: the platform's short names vary.
     */
    fun listNote(builtAt: Long, kept: Boolean, now: Long, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): String? {
        if (builtAt <= 0) return if (kept) "The server did not answer" else null
        val d = java.time.Instant.ofEpochMilli(builtAt).atZone(zone)
        val said = "Last built ${d.dayOfMonth} ${MONTHS[d.monthValue - 1]}"
        return if (kept) "$said, the server did not answer" else if (now - builtAt > 3 * DAY_MS) said else null
    }
    private val MONTHS = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

    // ---- spec 020 slice B: Like this, asked of the server. The body is seeds and buyers and nothing else (AC-10). ----
    const val MAX_SEEDS = 20
    const val MAX_BUYERS = 200
    private const val MAX_LIKE = 500
    private const val WORD_MAX = 300           // longer than any title the server sends: the item is of another shape
    private const val BUILT_MAX = 4_102_444_800L
    private val VERSION = Regex("like@[0-9.]{1,12}")

    /** The request: [seeds] as `[type, id]`, and for a thin seed fan ids off its public buyer list. With no buyers there is no key: the server refuses an empty list. */
    fun likeBody(seeds: List<Pair<String, Long>>, buyers: List<Long> = emptyList()): String = buildJsonObject {
        putJsonArray("seeds") { seeds.take(MAX_SEEDS).forEach { (type, id) -> addJsonArray { add(type); add(id) } } }
        if (buyers.isNotEmpty()) putJsonArray("buyers") { buyers.take(MAX_BUYERS).forEach { add(it) } }
    }.toString()

    /**
     * The server's answer (server/like.mjs), checked before any of it is used (AC-13), or null when it is of another shape.
     * An item of another shape is left out and the rest stands; a list with no sound item at all is no answer.
     */
    fun likePage(text: String): LikePage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val builtAt = whole(o["built_at"])?.takeIf { it <= BUILT_MAX } ?: return null
        val version = (o["version"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf(VERSION::matches) ?: return null
        val raw = (o["items"] as? JsonArray)?.takeIf { it.size <= MAX_LIKE } ?: return null
        val items = raw.mapNotNull(::likeItem).distinctBy { it.key }
        if (raw.isNotEmpty() && items.isEmpty()) return null
        // 027 AC-10: the server's own words for what it answered. Not there for an artist or a label; of another shape, the answer is no answer.
        val seed = o["seed"]?.let { s ->
            val named = s as? JsonObject ?: return null
            // What it is, an album or a track, when the server says (the web's A1); said in any other way, another shape.
            val type = named["type"].let { if (it == null) "" else text(it)?.takeIf { t -> t == "a" || t == "t" } ?: return null }
            Triple(word(named, "title")?.takeIf { it.isNotEmpty() } ?: return null, word(named, "artist") ?: return null, type)
        }
        LikePage(builtAt * 1000, version, count(o["known"]) ?: return null, count(o["looked"]) ?: return null, bool(o["thin"]) ?: return null, items, seed?.first.orEmpty(), seed?.second.orEmpty(), seed?.third.orEmpty())
    }.getOrNull()

    /** A word of a Like this answer: "" when absent, cleaned and cut when a string no longer than any the server sends, null for anything else. */
    private fun word(o: JsonObject, name: String): String? = o[name].let { if (it == null) "" else (it as? JsonPrimitive)?.takeIf { p -> p.isString && p.content.length <= WORD_MAX }?.content?.let { s -> words(s, TEXT) } }

    private fun likeItem(e: JsonElement): LikeItem? {
        val o = e as? JsonObject ?: return null
        // Absent, or a positive whole number: anything else is another shape. 0 stands for absent.
        val id = { name: String -> o[name].let { if (it == null) 0L else number(it)?.takeIf { n -> n > 0 } } }
        val word = { name: String -> word(o, name) }
        return LikeItem(
            type = text(o["type"])?.takeIf { it == "a" || it == "t" } ?: return null, id = id("id")?.takeIf { it > 0 } ?: return null,
            title = word("title")?.takeIf { it.isNotEmpty() } ?: return null, artist = word("artist") ?: return null,
            band = id("band") ?: return null, label = id("label") ?: return null, art = id("art") ?: return null, track = id("track") ?: return null,
            fans = count(o["fans"]) ?: return null, k = id("k")?.takeIf { it <= COUNT_MAX } ?: return null,
        )
    }

    /** A count of fans: no archive holds a billion (the security review: an unbounded one was drawn as it came). */
    private const val COUNT_MAX = 1_000_000_000L
    private fun count(e: JsonElement?): Long? = whole(e)?.takeIf { it <= COUNT_MAX }


    // ---- spec 026: Your taste. The body is keys and nothing else; the answer is whole numbers, sorted by and never drawn. ----
    const val MAX_TASTE = 2_000

    /** The request: 1 to 2,000 item keys, a repeat dropped, and nothing else (AC-10). Null for what the server would refuse: it is then not sent. */
    fun tasteBody(keys: List<String>): String? = keys.distinct().takeIf { it.isNotEmpty() && it.size <= MAX_TASTE && it.all(KEY::matches) }
        ?.let { k -> buildJsonObject { putJsonArray("keys") { k.forEach { add(it) } } }.toString() }

    /**
     * The server's answer (server/taste.mjs), or null when any of it is of another shape: a night past 2100, more pairs than
     * were asked for at most, a key that was not [asked], a number that is not whole or not 0 to 1000. Nothing of such an
     * answer is used, and nothing of any answer is ever drawn.
     */
    fun tastePage(text: String, asked: Set<String>): TastePage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val builtAt = whole(o["built_at"])?.takeIf { it in 1..BUILT_MAX } ?: return null
        val rows = (o["scores"] as? JsonArray)?.takeIf { it.size <= MAX_TASTE } ?: return null
        TastePage(builtAt, rows.associate { e ->
            val pair = (e as? JsonArray)?.takeIf { it.size == 2 } ?: return null
            (text(pair[0])?.takeIf { it in asked } ?: return null) to (whole(pair[1])?.takeIf { it <= 1000 }?.toInt() ?: return null)
        })
    }.getOrNull()

    // ---- spec 036: the track an album starts on. The body is album keys, the method and its seeds or radio; the answer is ids. ----
    private val METHODS = setOf("popular", "taste", "like", "second")

    /** The request, or null for what the server would refuse (1 to 2,000 album keys; `like` 1 to 10 seeds; `second` a radio, 0 or more). The fan is the token's, never a field. */
    fun picksBody(keys: List<String>, ask: dev.bandpass.feed.PickAsk): String? {
        val k = keys.distinct()
        if (k.isEmpty() || k.size > MAX_TASTE || !k.all { ALBUM.matches(it) } || ask.by !in METHODS) return null
        if (ask.by == "like" && (ask.seeds.size !in 1..10 || !ask.seeds.all(KEY::matches))) return null
        if (ask.by == "second" && ask.radio < 0) return null
        return buildJsonObject {
            putJsonArray("keys") { k.forEach { add(it) } }
            put("by", ask.by)
            if (ask.by == "like") putJsonArray("seeds") { ask.seeds.forEach { add(it) } }
            if (ask.by == "second") put("radio", ask.radio)
        }.toString()
    }

    /**
     * The answer (`{built_at, picks: [["a123", 456], ...]}`), or null when it is of another shape: no answer at all. A pair for an
     * album that was not [asked] is dropped, as is a repeat's later one; the rest stands.
     */
    fun picksPage(text: String, asked: Set<String>): PickPage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val builtAt = whole(o["built_at"])?.takeIf { it in 1..BUILT_MAX } ?: return null
        val rows = (o["picks"] as? JsonArray)?.takeIf { it.size <= MAX_TASTE } ?: return null
        val picks = LinkedHashMap<String, Long>()
        rows.forEach { e ->
            val pair = (e as? JsonArray)?.takeIf { it.size == 2 } ?: return null
            val key = text(pair[0])?.takeIf { ALBUM.matches(it) } ?: return null
            val track = whole(pair[1])?.takeIf { it > 0 } ?: return null
            if (key in asked) picks.putIfAbsent(key, track)
        }
        PickPage(builtAt, picks)
    }.getOrNull()

    /** Spec 033: the answer to `POST /scenes/album`: each asked key's scene cut, 0 for one under none of the fan's scenes. */
    fun scenePage(text: String, asked: Set<String>): TastePage? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        // The atlas's built_at is in milliseconds (ml/jobs/scenes2.py), the taste's in seconds.
        val builtAt = whole(o["built_at"])?.takeIf { it in 1..BUILT_MAX * 1000 } ?: return null
        val rows = (o["keys"] as? JsonArray)?.takeIf { it.size <= MAX_TASTE } ?: return null
        TastePage(builtAt, rows.associate { e ->
            val x = e as? JsonObject ?: return null
            if (text(x["status"]) !in SCENE_STATUS) return null
            val cut = x["cut"]?.let { c -> whole(c)?.takeIf { it in 1..Int.MAX_VALUE }?.toInt() ?: return null } ?: 0
            if (x["leaf"] != null && whole(x["leaf"]) == null) return null  // node ids start at 0
            (text(x["key"])?.takeIf { it in asked } ?: return null) to cut
        })
    }.getOrNull()
    private val SCENE_STATUS = setOf("placed", "unplaced", "unknown")

    // ---- spec 032: scene radio. The index and the fan's own scenes are reads; the radio is asked by a scene id in the body. ----
    private const val MAX_SCENES = 5_000
    /** A string field of a scene's: cleaned and cut, or null when it is not a string. */
    private fun said(e: JsonElement?): String? = (e as? JsonPrimitive)?.takeIf { it.isString }?.content?.let { words(it, TEXT) }

    /** The atlas's search index (server/scenes.mjs names()), or null for another shape; an entry of another shape is left out. */
    fun sceneNames(text: String): SceneIndex? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val builtAt = whole(o["built_at"]) ?: return null
        val raw = (o["scenes"] as? JsonArray)?.takeIf { it.size <= MAX_SCENES } ?: return null
        SceneIndex(builtAt, raw.mapNotNull { e ->
            val x = e as? JsonObject ?: return@mapNotNull null
            val aliases = (x["aliases"] as? JsonArray)?.map { said(it) ?: return@mapNotNull null } ?: return@mapNotNull null
            SceneEntry(number(x["id"])?.takeIf { it > 0 } ?: return@mapNotNull null, said(x["name"])?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null,
                said(x["sentence"]) ?: return@mapNotNull null, aliases, whole(x["tier"])?.takeIf { it <= 1 }?.toInt() ?: return@mapNotNull null, whole(x["size"]) ?: return@mapNotNull null,
                // Spec 034: none from a server before the sort, and none on a scene it has not sorted.
                dev.bandpass.feed.Kinds.place(said(x["kind"]).orEmpty(), said(x["sub"]).orEmpty()), bool(x["mixed"]) == true)
        }.distinctBy { it.id })
    }.getOrNull()

    /** The fan's own scenes (GET /scenes, version 2), in the night's order, or null for another shape. */
    fun sceneMine(text: String): List<MyScene>? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        if (number(o["v"]) != 2L) return null
        (o["nodes"] as? JsonArray)?.takeIf { it.size <= MAX_SCENES }?.mapNotNull { e ->
            val x = e as? JsonObject ?: return@mapNotNull null
            MyScene(whole(x["id"]) ?: return@mapNotNull null, said(x["name"])?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null, whole(x["count"])?.takeIf { it <= COUNT_MAX }?.toInt() ?: return@mapNotNull null)
        }?.distinctBy { it.id }
    }.getOrNull()

    /** A scene's radio (server/scenes.mjs radio()) as list rows in its order, or null for another shape. A row of another shape is left out. */
    fun sceneRadio(text: String): SceneRadio? = runCatching {
        val o = Json.parseToJsonElement(text).jsonObject
        val id = whole(o["id"]) ?: return null
        val raw = (o["albums"] as? JsonArray)?.takeIf { it.size <= dev.bandpass.feed.Scenes.PLAY } ?: return null
        val rows = raw.mapNotNull { e ->
            val x = e as? JsonObject ?: return@mapNotNull null
            val key = text(x["key"])?.takeIf(KEY::matches) ?: return@mapNotNull null
            val item = key.drop(1).toLong()
            // Absent, or a positive whole number: anything else is another shape. 0 stands for absent.
            val opt = { name: String -> x[name].let { if (it == null) 0L else number(it)?.takeIf { n -> n > 0 } } }
            val track = opt("track") ?: return@mapNotNull null
            RecRow(0, if (key[0] == 'a') item else 0, opt("band") ?: return@mapNotNull null, said(x["title"])?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null,
                x["artist"]?.let { said(it) ?: return@mapNotNull null }.orEmpty(), opt("art") ?: return@mapNotNull null, if (track == 0L && key[0] == 't') item else track, "", false)
        }.distinctBy { it.key }
        // A date of another shape is no date: the row stays, it only sorts last under Newest.
        val released = raw.mapNotNull { e -> val x = e as? JsonObject; val k = text(x?.get("key")); val d = x?.get("released")?.let { number(it) }?.takeIf { it > 0 }
            if (k != null && d != null && rows.any { it.key == k }) k to d else null }.toMap()
        SceneRadio(id, said(o["name"]).orEmpty(), rows.mapIndexed { i, r -> r.copy(rank = i + 1) }, released)
    }.getOrNull()

    /** The plays answer: how many were new to the server. */
    fun stored(text: String): Long? = runCatching { whole(Json.parseToJsonElement(text).jsonObject["stored"]) }.getOrNull()

    private fun text(e: JsonElement?): String? = (e as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf { it.length <= TEXT }
    private fun whole(e: JsonElement?): Long? = number(e)?.takeIf { it >= 0 }
    private fun bool(e: JsonElement?): Boolean? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull

    fun fan(text: String): Long? = runCatching { number(Json.parseToJsonElement(text).jsonObject["fanId"])?.takeIf { it > 0 } }.getOrNull()

    /** A JSON number that is a whole number; a string holding digits is not one. */
    private fun number(e: JsonElement?): Long? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.longOrNull
}

data class HeardPage(val seq: Long, val add: List<Heard>, val more: Boolean)
data class PlaylistPage(val seq: Long, val playlists: List<Playlist>, val tracks: List<PlaylistTrack>, val more: Boolean)
/** The nightly list as read: when it was built (0 when it does not say), its albums in order, and the fans to follow beside it (spec 030). */
data class RecsPage(val builtAt: Long, val rows: List<RecRow>, val fans: List<FanPick> = emptyList())
/** A fan to follow (spec 030 AC-3): who, and why in two numbers: how many of the person's albums they bought first, and how many a year they buy. */
data class FanPick(val fanId: Long, val username: String, val name: String, val before: Int, val perYear: Int, val imageId: Long = 0, val bought: Int = 0)
/** What the server said about the list: a new one with its tag, the one the phone holds, or none for this fan. */
/** Spec 032: a read asked with the kept copy's tag. */
sealed interface Tagged<out T> {
    /** [raw]: the answer as it came, for a copy on the phone (spec 034). */
    data class Fresh<T>(val tag: String, val value: T, val raw: String = "") : Tagged<T>
    data object Same : Tagged<Nothing>
    data object None : Tagged<Nothing>
}
sealed interface RecsAnswer {
    data class Fresh(val tag: String, val page: RecsPage) : RecsAnswer
    data object Same : RecsAnswer
    data object None : RecsAnswer
}
/**
 * Spec 020: one release of a Like this answer, with what a row draws and what the phone's cut reads; 0 and "" stand for what
 * the answer did not hold. [fans]: its buyers in the archive. [k]: how many of the fans looked at bought it, 0 on a set walk.
 */
data class LikeItem(val type: String, val id: Long, val title: String, val artist: String, val band: Long, val label: Long, val art: Long, val track: Long, val fans: Long, val k: Long) {
    val key get() = "$type$id"
}
/**
 * [builtAt]: the night's, in milliseconds. [known]: the seed's buyers the archive holds; [looked]: the fans walked, 0 on a set walk. [thin]: the phone may improve it (AC-9).
 * [seedTitle], [seedArtist]: the server's own words for what it answered (027 AC-10, AC-12), "" when it gave none: an artist or a label, or a server from before them.
 * [seedType]: what that is, `a` an album or `t` a track, or "" when it did not say.
 */
data class LikePage(val builtAt: Long, val version: String, val known: Long, val looked: Long, val thin: Boolean, val items: List<LikeItem>, val seedTitle: String = "", val seedArtist: String = "", val seedType: String = "")
/** What the server said to a Like this ask: its list, or which of the reasons there is none (AC-14, AC-26). */
sealed interface Liked {
    data class Ok(val page: LikePage) : Liked
    /** The token: refused, or not there. */
    data object Refused : Liked
    data object TooMany : Liked
    /** No finished night. */
    data object NoData : Liked
    /** Another ask of this fan's is still being answered. */
    data object Busy : Liked
    /** Unreachable, an error, five seconds gone, or an answer of another shape. */
    data object Away : Liked
}
/** Spec 026: the fan's scores for keys that were asked and that the server has one for, whole numbers 0 to 1000. [builtAt]: the night they are from, in seconds. */
data class TastePage(val builtAt: Long, val scores: Map<String, Int>)
/** Spec 036: an album's key to the track its list starts it on. */
data class PickPage(val builtAt: Long, val picks: Map<String, Long>)
/** What the server said to a picks ask. */
sealed interface Picked {
    data class Ok(val page: PickPage) : Picked
    data object Refused : Picked
    data object None : Picked
    data object TooMany : Picked
    data object Away : Picked
}
/** What the server said to a taste ask: scores, or which of the reasons there are none (026, the States). */
sealed interface Tasted {
    data class Ok(val page: TastePage) : Tasted
    /** The token: refused, not there, or another account's; or a build with no server. */
    data object Refused : Tasted
    /** Nothing built for this fan yet. */
    data object None : Tasted
    data object TooMany : Tasted
    /** Unreachable, busy, five seconds gone, or an answer of another shape. */
    data object Away : Tasted
}
/** [set]: the whole Not for me set, or null when the server's version is the one the phone holds. */
data class NegPage(val seq: Long, val set: List<Hidden>?)

sealed interface Answer<out T> {
    data class Ok<T>(val value: T) : Answer<T>
    data object Refused : Answer<Nothing>
    data object Unreachable : Answer<Nothing>
}

interface Server {
    suspend fun me(token: String): Answer<Long>
    suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long): Answer<HeardPage>
    suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>): Answer<PlaylistPage>
    suspend fun listens(token: String, rows: List<Listen>): Answer<Long>
    /** Wishlist adds made here. A server that has no such call does not answer it. */
    suspend fun actions(token: String, rows: List<QueuedAction>): Answer<Long> = Answer.Unreachable
    suspend fun misfits(token: String, rows: List<QueuedMisfit>): Answer<Long> = Answer.Unreachable
    /** Spec 021. A server that has no such call does not answer it. */
    suspend fun negatives(token: String, since: Long, add: List<Hidden>, remove: List<Hidden>): Answer<NegPage> = Answer.Unreachable
    /** [tag]: the kept copy's, or empty. [fan]: whose list it must be. */
    suspend fun recs(token: String, tag: String, fan: Long): Answer<RecsAnswer> = Answer.Unreachable
    /** Spec 020: music like [seeds] (`[type, id]`), with a thin seed's [buyers] when the phone read them. */
    suspend fun like(token: String, seeds: List<Pair<String, Long>>, buyers: List<Long>): Liked = Liked.Away
    /** Spec 026: this fan's scores for [keys] (item keys, 2,000 at most). */
    suspend fun taste(token: String, keys: List<String>): Tasted = Tasted.Away
    /** Spec 033: each of [keys]'s scene cut, 0 under none. */
    suspend fun sceneAlbum(token: String, keys: List<String>): Tasted = Tasted.Away
    /** Spec 036: the track each album of [keys] starts on, by [ask]'s method. */
    suspend fun picks(token: String, ask: dev.bandpass.feed.PickAsk, keys: List<String>): Picked = Picked.Away
    /** Spec 032: the atlas's search index, asked with the kept copy's [tag]. Spec 037: a null [token] asks the open route, with no Authorization (as [sceneRadio]). */
    suspend fun sceneNames(token: String?, tag: String): Answer<Tagged<SceneIndex>> = Answer.Unreachable
    /** Spec 032: the fan's own scenes. */
    suspend fun sceneMine(token: String, tag: String): Answer<Tagged<List<MyScene>>> = Answer.Unreachable
    /** Spec 032: a scene's radio list. */
    suspend fun sceneRadio(token: String?, id: Long): Answer<SceneRadio> = Answer.Unreachable
}

/** The server over HTTPS. No cookie store is attached to these connections, and a redirect is not followed. */
class HttpServer(private val base: String) : Server {
    override suspend fun me(token: String) = call(token, "/me", null) { Wire.fan(it) }
    override suspend fun heard(token: String, since: Long, add: List<Heard>, now: Long) = call(token, "/sync/heard", Wire.heardBody(since, add)) { Wire.heardPage(it, now) }
    override suspend fun playlists(token: String, since: Long, lists: List<Playlist>, tracks: List<PlaylistTrack>) = call(token, "/sync/playlists", Wire.playlistsBody(since, lists, tracks)) { Wire.playlistPage(it) }
    override suspend fun listens(token: String, rows: List<Listen>) = call(token, "/sync/listens", Wire.listensBody(rows)) { Wire.stored(it) }
    override suspend fun actions(token: String, rows: List<QueuedAction>) = call(token, "/sync/actions", Wire.actionsBody(rows)) { Wire.stored(it) }
    override suspend fun misfits(token: String, rows: List<QueuedMisfit>) = call(token, "/sync/misfits", Wire.misfitsBody(rows)) { Wire.stored(it) }
    override suspend fun negatives(token: String, since: Long, add: List<Hidden>, remove: List<Hidden>) = call(token, "/sync/negatives", Wire.negativesBody(since, add, remove)) { Wire.negativesPage(it) }

    /** The fan's list file: the same connection rules as [call], asked with the kept copy's tag, and never more than a megabyte read. */
    override suspend fun recs(token: String, tag: String, fan: Long): Answer<RecsAnswer> = withContext(Dispatchers.IO) {
        try {
            val c = URL("$base/recs").openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false; c.useCaches = false
                c.connectTimeout = TIMEOUT_MS; c.readTimeout = TIMEOUT_MS
                c.setRequestProperty("Authorization", "Bearer $token")
                if (tag.isNotEmpty()) c.setRequestProperty("If-None-Match", tag)
                when (c.responseCode) {
                    401 -> Answer.Refused
                    304 -> Answer.Ok(RecsAnswer.Same)
                    404 -> Answer.Ok(RecsAnswer.None)
                    200 -> {
                        val bytes = c.inputStream.use { it.readNBytes(RECS_BYTES + 1) }
                        val page = if (bytes.size <= RECS_BYTES) Wire.recs(String(bytes), fan) else null
                        // The outcome and a size: never a word of the list (BP-6).
                        if (page == null) android.util.Log.i("Bandpass", "recs dropped bytes=${bytes.size}")
                        page?.let { Answer.Ok(RecsAnswer.Fresh(tag(c.getHeaderField("ETag")), it)) } ?: Answer.Unreachable
                    }
                    else -> Answer.Unreachable
                }
            } finally { c.disconnect() }
        } catch (e: IOException) { Answer.Unreachable } catch (e: SecurityException) { Answer.Unreachable }
    }

    /** Spec 020: music like a seed. */
    override suspend fun like(token: String, seeds: List<Pair<String, Long>>, buyers: List<Long>): Liked = asked(token, "/like", Wire.likeBody(seeds, buyers)).let { (status, text) ->
        when (status) {
            200 -> text?.let { Wire.likePage(it) }?.let { Liked.Ok(it) } ?: Liked.Away
            401 -> Liked.Refused
            404 -> Liked.NoData
            409 -> Liked.Busy
            429 -> Liked.TooMany
            else -> Liked.Away
        }
    }

    /** Spec 026: the fan's scores for a list's keys. Keys the server would refuse are not sent. */
    override suspend fun taste(token: String, keys: List<String>): Tasted = tasted(token, "/taste", keys, Wire::tastePage)
    /** Spec 033: as [taste], on the scenes atlas; the keys sorted, so the body says nothing of the list's order. */
    override suspend fun sceneAlbum(token: String, keys: List<String>): Tasted = tasted(token, "/scenes/album", keys.sorted(), Wire::scenePage)
    private suspend fun tasted(token: String, path: String, keys: List<String>, page: (String, Set<String>) -> TastePage?): Tasted {
        val (status, text) = asked(token, path, Wire.tasteBody(keys) ?: return Tasted.Away)
        return when (status) {
            200 -> text?.let { page(it, keys.toSet()) }?.let { Tasted.Ok(it) } ?: Tasted.Away
            401 -> Tasted.Refused
            404 -> Tasted.None
            429 -> Tasted.TooMany
            else -> Tasted.Away
        }
    }

    override suspend fun picks(token: String, ask: dev.bandpass.feed.PickAsk, keys: List<String>): Picked {
        val (status, text) = asked(token, "/picks", Wire.picksBody(keys, ask) ?: return Picked.Away)
        return when (status) {
            200 -> text?.let { Wire.picksPage(it, keys.toSet()) }?.let { Picked.Ok(it) } ?: Picked.Away
            401 -> Picked.Refused
            404 -> Picked.None
            429 -> Picked.TooMany
            else -> Picked.Away
        }
    }

    override suspend fun sceneNames(token: String?, tag: String) = got(token, if (token == null) "/open/scenes/names" else "/scenes/names", tag, SCENES_BYTES) { Wire.sceneNames(it) }
    override suspend fun sceneMine(token: String, tag: String) = got(token, "/scenes", tag, RECS_BYTES) { Wire.sceneMine(it) }
    override suspend fun sceneRadio(token: String?, id: Long): Answer<SceneRadio> = asked(token, if (token == null) "/open/scenes/radio" else "/scenes/radio", "{\"id\":$id}").let { (status, text) ->
        when (status) {
            200 -> text?.let { Wire.sceneRadio(it) }?.let { Answer.Ok(it) } ?: Answer.Unreachable
            401 -> Answer.Refused
            404 -> Answer.Ok(SceneRadio(id, "", emptyList()))
            else -> Answer.Unreachable
        }
    }

    /** Spec 032: a read asked with the kept copy's [tag] (as [recs]): the copy stands on a 304, there is none on a 404. */
    private suspend fun <T : Any> got(token: String?, path: String, tag: String, max: Int, read: (String) -> T?): Answer<Tagged<T>> = withContext(Dispatchers.IO) {
        try {
            val c = URL(base + path).openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false; c.useCaches = false
                c.connectTimeout = TIMEOUT_MS; c.readTimeout = TIMEOUT_MS
                token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
                if (tag.isNotEmpty()) c.setRequestProperty("If-None-Match", tag)
                when (c.responseCode) {
                    401 -> Answer.Refused
                    304 -> Answer.Ok(Tagged.Same)
                    404 -> Answer.Ok(Tagged.None)
                    200 -> {
                        val bytes = c.inputStream.use { it.readNBytes(max + 1) }
                        val raw = if (bytes.size <= max) String(bytes) else null
                        raw?.let(read)?.let { Answer.Ok(Tagged.Fresh(tag(c.getHeaderField("ETag")), it, raw)) } ?: Answer.Unreachable
                    }
                    else -> Answer.Unreachable
                }
            } finally { c.disconnect() }
        } catch (e: IOException) { Answer.Unreachable } catch (e: SecurityException) { Answer.Unreachable }
    }

    /**
     * An ask the person pressed for (020, 026): a POST, so every id travels in the body (020 AC-7); the same connection rules
     * as [call]. Five seconds to connect and five between bytes: the server refuses by itself after four, so its word arrives
     * inside them. The status (0 when there was none), and a 200's text when it is under a megabyte.
     */
    private suspend fun asked(token: String?, path: String, body: String): Pair<Int, String?> = withContext(Dispatchers.IO) {
        try {
            val c = URL(base + path).openConnection() as HttpURLConnection
            try {
                c.instanceFollowRedirects = false; c.useCaches = false
                c.connectTimeout = LIKE_MS; c.readTimeout = LIKE_MS
                token?.let { c.setRequestProperty("Authorization", "Bearer $it") }
                c.requestMethod = "POST"; c.doOutput = true; c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toByteArray()) }
                val status = c.responseCode
                status to if (status == 200) c.inputStream.use { it.readNBytes(RECS_BYTES + 1) }.takeIf { it.size <= RECS_BYTES }?.let { String(it) } else null
            } finally { c.disconnect() }
        } catch (e: IOException) { 0 to null } catch (e: SecurityException) { 0 to null }
    }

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
                    // An answer larger than any this server gives is no answer: it is not read into memory to find that out.
                    200 -> c.inputStream.use { it.readNBytes(MAX_BYTES + 1) }.takeIf { it.size <= MAX_BYTES }?.let { read(String(it)) }?.let { Answer.Ok(it) } ?: Answer.Unreachable
                    else -> Answer.Unreachable
                }
            } finally { c.disconnect() }
        } catch (e: IOException) { Answer.Unreachable } catch (e: SecurityException) { Answer.Unreachable }
    }

    companion object {
        private const val TIMEOUT_MS = 20_000; private const val MAX_BYTES = 8_000_000; private const val RECS_BYTES = 1_000_000; private const val SCENES_BYTES = 2_000_000; private const val LIKE_MS = 5_000
        private val TAG = Regex("[\\x21-\\x7E]{1,200}")
        /** The list's tag as it may be sent back in a header: printable, short, or none at all. */
        fun tag(header: String?): String = header?.takeIf(TAG::matches).orEmpty()
    }
}

/** What the phone remembers about the sync; present exactly while a token is. Times are this phone's clock. */
@Serializable
data class SyncState(
    val fanId: Long, val heardSeq: Long = 0, val pushedAt: Long = 0, val syncedAt: Long = 0, val error: String? = null,
    /** Slice D: the playlists' cursor and last push, and the newest play sent. Apart from the heard record's, so one failing costs the other nothing. */
    val listSeq: Long = 0, val listPushedAt: Long = 0, val listenAt: Long = 0,
    /** The whole play log went up once after plays gained device, album and length, so the server fills them on the plays it holds. */
    val listensResent: Boolean = false,
    /** Spec 021: the version of the Not for me set this phone holds, and whether the set here was made as another fan (it is then neither sent nor merged). */
    val negSeq: Long = 0, val negOther: Boolean = false,
    /** Spec 021: the kept list's tag and build time, when the server was last asked for it, and how that went (null, [NONE] or [UNREACHABLE]). */
    val recsTag: String = "", val recsBuiltAt: Long = 0, val recsTriedAt: Long = 0, val recsStanding: String? = null,
) {
    companion object { const val REFUSED = "refused"; const val OTHER = "other-account"; const val UNREACHABLE = "unreachable"; const val NONE = "none" }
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

/** The playlists, as the sync needs them (data/Playlists). */
interface PlaylistPort {
    suspend fun changedSince(afterMs: Long): Pair<List<Playlist>, List<PlaylistTrack>>
    suspend fun merge(lists: List<Playlist>, tracks: List<PlaylistTrack>, startedAt: Long)
}

/** One entry of the Not for me set as it crosses the wire: kind (item or fan) and id (spec 021). */
data class Hidden(val kind: String, val id: String)

/** The Not for me set, as the sync needs it (data/Negatives). */
interface NegativePort {
    /** What waits to go up: hidden here and not yet sent, then restored or cleared here and not yet sent. */
    suspend fun waiting(): Pair<List<Hidden>, List<Hidden>>
    suspend fun pending(): Int
    /** The server's whole set, after a request. */
    suspend fun merge(set: List<Hidden>)
    /** Whether the set here is this fan's (AC-15); an empty or unclaimed one becomes theirs. */
    suspend fun belongsTo(fan: Long): Boolean
}

/** Where the server's nightly list is kept (the rec table). An empty list forgets it. */
fun interface RecPort {
    suspend fun replace(rows: List<RecRow>)
    /** Spec 030: the fans to follow that came with the list; an empty list forgets them. */
    suspend fun fans(list: List<FanPick>) {}
}

/** The plays this phone logged after a time, oldest first. */
fun interface ListenPort { suspend fun since(afterMs: Long): List<Listen> }

/** What was made here and not yet taken by the server: wishlist adds (the action_queue table), a radio's misfits (misfit_queue). */
interface Outbox<T> {
    suspend fun waiting(): List<T>
    suspend fun sent(rows: List<T>)
}

enum class Outcome { None, Quiet, OtherAccount, Ok, Refused, Unreachable }

class HeardSync(
    private val server: Server?, private val store: SyncStore, private val heard: HeardPort,
    private val lists: PlaylistPort? = null, private val listens: ListenPort? = null, private val negatives: NegativePort? = null,
    private val recs: RecPort? = null, private val actions: Outbox<QueuedAction>? = null, private val misfits: Outbox<QueuedMisfit>? = null, private val now: () -> Long = System::currentTimeMillis,
) {
    private val lock = Mutex()
    /** A refused token is not tried again before the app next starts (AC-10): this object lives as long as the process. */
    @Volatile private var quiet = false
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
                // A list kept under the token before this one is not this connection's to show, whoever it was built for (spec 021 AC-15).
                recs?.replace(emptyList()); recs?.fans(emptyList())
                quiet = false
                once(null)
            }
            Answer.Refused -> Outcome.Refused
            Answer.Unreachable -> Outcome.Unreachable
        }
    }

    /** Disconnect this device (AC-19): the token and the cursor go, every mark stays. */
    suspend fun disconnect() = lock.withLock { store.clear(); recs?.replace(emptyList()); recs?.fans(emptyList()); Unit }

    /**
     * Spec 021: the list asked for by the screen that shows it (its open, its Retry), at most once a minute. It takes the
     * sync's own lock, so a sync that is running cannot save an older "last asked" over this one.
     */
    /** [force]: a Retry, asked now whatever the minute's limit says (the audit, 2026-12-14). */
    suspend fun list(force: Boolean = false) = lock.withLock {
        val s = server ?: return@withLock
        val state = store.state() ?: return@withLock
        if (quiet || state.error == SyncState.OTHER) return@withLock
        val token = store.token() ?: return@withLock
        when (val r = listed(s, token, state, if (force) 0 else MINUTE_MS)) {
            is Answer.Ok -> store.save(r.value)
            Answer.Refused -> { quiet = true; store.save(state.copy(error = SyncState.REFUSED)) }
            Answer.Unreachable -> Unit
        }
    }

    /**
     * Spec 020: music like a seed, asked on the person's press. Not under the sync's lock: a press does not wait for a sync.
     * Never asked with no token, with another account's, or while the token stands refused; a 401 is the sync's own
     * refusal, quiet until the next start or paste (006 AC-10). An answer that lands after a disconnect is dropped.
     */
    suspend fun like(seeds: List<Pair<String, Long>>, buyers: List<Long> = emptyList()): Liked {
        val s = server ?: return Liked.Away
        val state = store.state() ?: return Liked.Refused
        if (quiet || state.error == SyncState.REFUSED || state.error == SyncState.OTHER) return Liked.Refused
        val token = store.token() ?: return Liked.Refused
        val r = s.like(token, seeds, buyers)
        if (r == Liked.Refused) lock.withLock { quiet = true; store.state()?.let { store.save(it.copy(error = SyncState.REFUSED)) } }
        return if (store.state()?.fanId == state.fanId) r else Liked.Refused
    }

    /**
     * Spec 026: the fan's scores for a list's keys, asked when the person chooses the order or a list in it gains items. The
     * standing is [like]'s: never asked with no token, with another account's, or while the token stands refused; a 401 is
     * the sync's own refusal; an answer that lands after a disconnect is dropped. A build with no server has no such order.
     */
    suspend fun taste(keys: List<String>): Tasted = tasted { s, t -> s.taste(t, keys) }
    /** Spec 033: the scene cuts of a list's keys, asked as the list arrives, with [taste]'s standing. */
    suspend fun sceneAlbum(keys: List<String>): Tasted = tasted { s, t -> s.sceneAlbum(t, keys) }
    /** Spec 036: the picks of a list's albums, asked as the list is drawn, with [taste]'s standing. */
    suspend fun picks(ask: dev.bandpass.feed.PickAsk, keys: List<String>): Picked {
        val s = server ?: return Picked.Refused
        val state = store.state() ?: return Picked.Refused
        if (quiet || state.error == SyncState.REFUSED || state.error == SyncState.OTHER) return Picked.Refused
        val token = store.token() ?: return Picked.Refused
        val r = s.picks(token, ask, keys)
        if (r == Picked.Refused) lock.withLock { quiet = true; store.state()?.let { store.save(it.copy(error = SyncState.REFUSED)) } }
        return if (store.state()?.fanId == state.fanId) r else Picked.Refused
    }
    private suspend fun tasted(ask: suspend (Server, String) -> Tasted): Tasted {
        val s = server ?: return Tasted.Refused
        val state = store.state() ?: return Tasted.Refused
        if (quiet || state.error == SyncState.REFUSED || state.error == SyncState.OTHER) return Tasted.Refused
        val token = store.token() ?: return Tasted.Refused
        val r = ask(s, token)
        if (r == Tasted.Refused) lock.withLock { quiet = true; store.state()?.let { store.save(it.copy(error = SyncState.REFUSED)) } }
        return if (store.state()?.fanId == state.fanId) r else Tasted.Refused
    }

    /** Spec 032: a scenes read or ask on the person's press, with [like]'s standing. */
    suspend fun <T> scenes(ask: suspend (Server, String) -> Answer<T>): Answer<T> {
        val s = server ?: return Answer.Refused
        val state = store.state() ?: return Answer.Refused
        if (quiet || state.error == SyncState.REFUSED || state.error == SyncState.OTHER) return Answer.Refused
        val token = store.token() ?: return Answer.Refused
        val r = ask(s, token)
        if (r == Answer.Refused) lock.withLock { quiet = true; store.state()?.let { store.save(it.copy(error = SyncState.REFUSED)) } }
        return if (store.state()?.fanId == state.fanId) r else Answer.Refused
    }

    /**
     * Spec 037: Radio's two asks (names, one radio). A connected fan who is not a [guest] asks the fan's routes, with the standing of [scenes];
     * anyone else asks the open routes, with no token and no standing.
     */
    suspend fun <T> radio(guest: Boolean, ask: suspend (Server, String?) -> Answer<T>): Answer<T> =
        if (!guest && store.state() != null) scenes { s, t -> ask(s, t) } else ask(server ?: return Answer.Unreachable, null)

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
        var next = state.copy(heardSeq = seq, pushedAt = startedAt, syncedAt = now(), error = null)
        store.save(next)
        // After the heard record and apart from it, and from each other (spec 021): a part that fails costs none of what is
        // saved and holds back no part after it. Only a refused token stops the run, since every part would be refused.
        var failed = false
        for (part in listOf<suspend (SyncState) -> Answer<SyncState>>({ hidden(s, token, it) }, { playlists(s, token, it, startedAt) }, { plays(s, token, it, startedAt) }, { st -> send(actions, st, { Wire.sendable(it, startedAt) }) { s.actions(token, it) } }, { st -> send(misfits, st, { Wire.sendable(it, startedAt) }) { s.misfits(token, it) } }, { listed(s, token, it, HOUR_MS) })) {
            when (val r = part(next)) {
                is Answer.Ok -> { next = r.value; store.save(next) }
                Answer.Refused -> { quiet = true; store.save(next.copy(error = SyncState.REFUSED)); return Outcome.Refused }
                Answer.Unreachable -> failed = true
            }
        }
        if (failed) store.save(next.copy(error = SyncState.UNREACHABLE))
        return if (failed) Outcome.Unreachable else Outcome.Ok
    }

    /**
     * Not for me (spec 021 AC-11 to AC-15): what was hidden here and what was restored or cleared here go up, 5,000 entries a
     * request (the server's limit), and the whole set comes back and is merged, until nothing waits. The store reads what waits
     * off its own rows each round, so what the person does while a request is out goes up in the next one.
     */
    private suspend fun hidden(s: Server, token: String, state: SyncState): Answer<SyncState> {
        val port = negatives ?: return Answer.Ok(state)
        if (!port.belongsTo(state.fanId)) return Answer.Ok(state.copy(negOther = true))
        var seq = state.negSeq
        for (round in 0 until NEG_ROUNDS) {
            val (adds, removes) = port.waiting().let { (a, r) -> a.filter(Wire::sendable) to r.filter(Wire::sendable) }
            if (round > 0 && adds.isEmpty() && removes.isEmpty()) break
            val add = adds.take(Wire.MAX_MARKS)
            when (val r = s.negatives(token, seq, add, removes.take(Wire.MAX_MARKS - add.size))) {
                is Answer.Ok -> { r.value.set?.let { port.merge(it) }; seq = r.value.seq }
                Answer.Refused -> return Answer.Refused
                Answer.Unreachable -> return Answer.Unreachable
            }
        }
        return Answer.Ok(state.copy(negSeq = seq, negOther = false))
    }

    /**
     * The server's nightly list (spec 021 AC-4, AC-5), asked for with the kept copy's tag and no more often than [every].
     * When it was asked is saved before the request, so the limit holds across a restart. A list that did not come is the
     * list's own standing, shown where the list is, and never the sync's error.
     */
    private suspend fun listed(s: Server, token: String, state: SyncState, every: Long): Answer<SyncState> {
        val port = recs ?: return Answer.Ok(state)
        if (now() - state.recsTriedAt < every) return Answer.Ok(state)
        val tried = state.copy(recsTriedAt = now()); store.save(tried)
        return when (val r = s.recs(token, state.recsTag, state.fanId)) {
            is Answer.Ok -> Answer.Ok(when (val a = r.value) {
                is RecsAnswer.Fresh -> { port.replace(a.page.rows); port.fans(a.page.fans); tried.copy(recsTag = a.tag, recsBuiltAt = a.page.builtAt, recsStanding = null) }
                RecsAnswer.Same -> tried.copy(recsStanding = null)
                RecsAnswer.None -> { port.replace(emptyList()); port.fans(emptyList()); tried.copy(recsTag = "", recsBuiltAt = 0, recsStanding = SyncState.NONE) }
            })
            Answer.Refused -> Answer.Refused
            Answer.Unreachable -> Answer.Ok(tried.copy(recsStanding = SyncState.UNREACHABLE))
        }
    }

    /**
     * Playlists (AC-27): the rows changed here since the last push go up, marks included, and what other devices changed comes
     * back. The server keeps the last version it received, so a row sent in this sync is not overwritten by an older one read
     * in it; a delete is the exception and always lands (data/Playlists.merge).
     */
    private suspend fun playlists(s: Server, token: String, state: SyncState, startedAt: Long): Answer<SyncState> {
        val port = lists ?: return Answer.Ok(state)
        val (ps, ts) = port.changedSince(state.listPushedAt - 1000)
        val mine = ps.filter(Wire::sendable); val mineTracks = ts.filter(Wire::sendable)
        var seq = state.listSeq
        val got = ArrayList<Playlist>(); val gotTracks = ArrayList<PlaylistTrack>()
        var round = 0
        while (true) {
            if (round >= MAX_ROUNDS) return Answer.Unreachable
            when (val r = s.playlists(token, seq, mine.drop(round * Wire.MAX_LISTS).take(Wire.MAX_LISTS), mineTracks.drop(round * Wire.MAX_TRACKS).take(Wire.MAX_TRACKS))) {
                is Answer.Ok -> {
                    got += r.value.playlists; gotTracks += r.value.tracks; seq = r.value.seq; round++
                    // shortcut: a fan with more rows than this cannot sync playlists on the phone (they are held in memory until the merge); merge page by page if anyone gets there.
                    if (got.size + gotTracks.size > MAX_PULLED) return Answer.Unreachable
                    if (round * Wire.MAX_LISTS >= mine.size && round * Wire.MAX_TRACKS >= mineTracks.size && !r.value.more) break
                }
                Answer.Refused -> return Answer.Refused
                Answer.Unreachable -> return Answer.Unreachable
            }
        }
        val sent = mine.mapTo(HashSet()) { it.id }; val sentTracks = mineTracks.mapTo(HashSet()) { it.playlistId to it.trackId }
        port.merge(got.filter { it.deleted || it.id !in sent }, gotTracks.filter { (it.playlistId to it.trackId) !in sentTracks }, startedAt)
        return Answer.Ok(state.copy(listSeq = seq, listPushedAt = startedAt))
    }

    /**
     * The plays (AC-30), as the extension sends them: the last day's whenever one is newer than the newest sent, since the
     * server keeps a play once. A play dated ahead of now is left out: the server refuses a body that holds one.
     */
    private suspend fun plays(s: Server, token: String, state: SyncState, startedAt: Long): Answer<SyncState> {
        val port = listens ?: return Answer.Ok(state)
        val rows = port.since(if (state.listensResent) state.listenAt - DAY_MS else 0).filter { Wire.sendable(it, startedAt) }
        if (state.listensResent && rows.none { it.at > state.listenAt }) return Answer.Ok(state)
        for (chunk in rows.chunked(Wire.MAX_MARKS)) when (s.listens(token, chunk)) {
            is Answer.Ok -> Unit
            Answer.Refused -> return Answer.Refused
            Answer.Unreachable -> return Answer.Unreachable
        }
        return Answer.Ok(state.copy(listenAt = maxOf(state.listenAt, rows.maxOfOrNull { it.at } ?: 0), listensResent = true))
    }

    /** An outbox's rows, sent until the server took them, and only then dropped here. One the server would refuse stays here, unsent. */
    private suspend fun <T> send(port: Outbox<T>?, state: SyncState, sound: (T) -> Boolean, ask: suspend (List<T>) -> Answer<Long>): Answer<SyncState> {
        for (chunk in port?.waiting().orEmpty().filter(sound).chunked(Wire.MAX_MARKS)) when (ask(chunk)) {
            is Answer.Ok -> port!!.sent(chunk)
            Answer.Refused -> return Answer.Refused
            Answer.Unreachable -> return Answer.Unreachable
        }
        return Answer.Ok(state)
    }

    companion object {
        private val TOKEN = Regex("bp_[A-Za-z0-9_-]{20,100}")
        private const val MINUTE_MS = 60_000L
        private const val HOUR_MS = 3_600_000L
        private const val DAY_MS = 86_400_000L
        private const val MAX_PULLED = 50_000
        private const val MAX_ROUNDS = 50   // a quarter of a million marks in one sync, past the server's ceiling for a fan
        private const val NEG_ROUNDS = 10   // 20,000 adds and 20,000 removes, 5,000 a request, and two to spare

        /** The admin screen's one line, the extension's words (src/sync/client.ts statusLine). [waiting]: marks made here since the last push. */
        fun statusLine(state: SyncState?, waiting: Int, now: Long): String = when {
            state == null -> "Not connected"
            state.error == SyncState.REFUSED -> "Not connected. That token no longer works."
            state.error == SyncState.OTHER -> "This token belongs to another Bandcamp account."
            state.error == SyncState.UNREACHABLE -> (if (waiting > 0) "$waiting change${if (waiting == 1) "" else "s"} waiting. " else "") + dev.bandpass.Net.away("Cannot reach the server") + "."
            state.negOther -> "This phone's Not for me list belongs to another Bandcamp account."
            state.syncedAt == 0L -> "First sync running"
            else -> {
                val s = maxOf(0L, (now - state.syncedAt + 500) / 1000)
                if (s < 60) "Synced just now" else if (s < 3_600) "Synced ${(s + 30) / 60} min ago" else "Synced ${(s + 1_800) / 3_600} h ago"
            }
        }
    }
}
