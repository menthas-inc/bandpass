package dev.bandpass.feed

import dev.bandpass.sync.Tasted
import dev.bandpass.sync.Wire
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Spec 026: the order Your taste, the fan's own score for each item of a list, asked of the Bandpass server. */
object Taste {
    const val ASKING = "Sorting by your taste…"
    const val NEEDS_SERVER = "Your taste needs the Bandpass server."
    const val NOT_BUILT = "Your taste is built overnight. Nothing to sort by yet."
    val AWAY get() = if (dev.bandpass.Net.online.value) "Your taste: the server did not answer" else "Your taste: no connection"
    const val NONE_SCORED = "Nothing here has a score yet."
    /** AC-3: a sort over a few of many does not pass for a sort of all. */
    fun sorted(scored: Int, of: Int): String = "Sorted by your taste, %,d of %,d scored".format(scored, of)

    /** What an item is asked and sorted by (AC-2): its own key, or its album's when it is a track of one. */
    fun key(key: String, type: String, albumId: Long): String = if (type == "t" && albumId > 0) "a$albumId" else key

    /** A list in taste order: scored first, closest first or furthest first; the rest after, in the list's own order either way, as ties are. */
    fun <T> order(items: List<T>, reversed: Boolean, score: (T) -> Int?): List<T> {
        val (scored, rest) = items.partition { score(it) != null }
        return (if (reversed) scored.sortedBy { score(it) } else scored.sortedByDescending { score(it) }) + rest
    }
}

/** Where the order stands on a list: [line] under its controls, Try again when asking again can help, and how many of the list's items have a score. */
data class TasteNote(val line: String? = null, val retry: Boolean = false, val asking: Boolean = false, val scored: Int = 0)

/**
 * The fan's scores, in memory for as long as the app runs and nowhere else (AC-11): no table, no file. One holder for every
 * list, so a key scored for one costs nothing on another. Only one night's scores are ever held: an answer from another
 * night empties the map before it is taken. [ask]: the server, 2,000 keys at most a call.
 */
class TasteScores(private val ask: suspend (List<String>) -> Tasted) {
    private val lock = Mutex()
    private var fan = 0L
    private var builtAt = 0L
    /** Asked this night, scored or not: a key with no score is not asked for again. */
    private val asked = HashSet<String>()
    private val held = HashMap<String, Int>()
    /** What a list sorts by, by taste key; replaced whole as scores land. */
    val scores = MutableStateFlow<Map<String, Int>>(emptyMap())

    /**
     * The scores for a list's [keys], asked for in runs of 2,000, one at a time, for the keys not asked yet; then what the
     * list says. [fan]: who is connected, or null, and nobody is asked. A run that fails keeps what the runs before it gave.
     */
    suspend fun load(fan: Long?, keys: Collection<String>): TasteNote = lock.withLock {
        if (fan == null) return@withLock TasteNote(Taste.NEEDS_SERVER)
        if (fan != this.fan) { forget(); this.fan = fan }
        val want = keys.filter { KEY.matches(it) }.distinct()
        var failed: TasteNote? = null
        var nights = 0
        while (failed == null) {
            val run = want.filter { it !in asked }.take(Wire.MAX_TASTE)
            if (run.isEmpty()) break
            when (val r = ask(run)) {
                is Tasted.Ok -> {
                    // Another night than the one held: nothing of the old one is kept, and what was asked of it is asked again. Once:
                    // a night that changes again inside one sort is the server's trouble, said as that.
                    if (builtAt != 0L && r.page.builtAt != builtAt) { if (++nights > 1) { failed = TasteNote(Taste.AWAY, retry = true); continue }; forget() }
                    builtAt = r.page.builtAt; asked += run; held += r.page.scores
                    scores.value = HashMap(held)
                }
                Tasted.Refused -> failed = TasteNote(Taste.NEEDS_SERVER)
                Tasted.None -> failed = TasteNote(Taste.NOT_BUILT)
                Tasted.TooMany, Tasted.Away -> failed = TasteNote(Taste.AWAY, retry = true)
            }
        }
        val scored = want.count { it in held }
        failed?.copy(scored = scored) ?: if (scored == 0) TasteNote(Taste.NONE_SCORED) else TasteNote(Taste.sorted(scored, want.size), scored = scored)
    }

    private fun forget() { asked.clear(); held.clear(); builtAt = 0; scores.value = emptyMap() }

    private companion object { val KEY = Regex("[at]\\d{1,16}") }
}
