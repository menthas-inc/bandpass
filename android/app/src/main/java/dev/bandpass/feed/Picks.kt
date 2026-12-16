package dev.bandpass.feed

import dev.bandpass.bandcamp.ReleaseTrack
import dev.bandpass.play.TrackRef
import dev.bandpass.sync.Picked
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Spec 036: the track an album starts on. */
object Picks {
    /** AC-12: the five words of a play, and the radio's second method. */
    val WORDS = setOf("fit", "taste", "bought", "featured", "first", "close")
    const val NONE_YET = "No picks yet. Albums start on their featured track."
    /** The third of Settings' "Radio albums start on" (the person may rename it). */
    const val RADIO_CLOSE = "Closest to the radio"

    /** The queue position a served track is told to: the playing item if it is that album, else the next copy onward, never the first copy in the queue. */
    fun adoptAt(ids: List<String>, current: Int, uri: String): Int? = (current.coerceAtLeast(0) until ids.size).firstOrNull { ids[it] == uri }

    /** The player's words for how a lead track was chosen, from the choice's own labels. */
    fun leadLabel(how: String) = when (how) {
        "first" -> "${Start.First.label} track"; "taste" -> Start.Taste.label; "fit" -> Start.Fit.label
        "bought" -> RadioStart.Popular.label; "close" -> RadioStart.Close.label; else -> "${Start.Featured.label} track"
    }

    /** What a play is: a track in the release it reads, and the word for how it was chosen. */
    data class Served(val id: Long, val how: String)

    /**
     * AC-3: the tracks to try for a lead, in order: the pick if it streams, else the featured track, else the first that
     * streams. A ref with no pick is today's play: its own track and nothing else.
     */
    fun candidates(ref: TrackRef, tracks: List<ReleaseTrack>, streams: Set<Long>): List<Served> {
        if (ref.pick == 0L) return listOf(Served(ref.trackId, ref.how))
        val first = tracks.filter { it.id in streams }.minByOrNull { it.num }?.id ?: streams.firstOrNull()
        return listOfNotNull(
            if (ref.pick == TrackRef.FIRST) first?.let { Served(it, "first") } else ref.pick.takeIf { it in streams }?.let { Served(it, ref.how) },
            Served(ref.trackId, "featured").takeIf { ref.trackId in streams },
            first?.let { Served(it, "first") },
        ).distinctBy { it.id }
    }

    /** AC-4, AC-7: the lead of an album is given its start, [how] being the word of the choice (a [Start]'s or a [RadioStart]'s); a track sold on its own, or chosen by hand, never is. */
    fun lead(ref: TrackRef, how: String, picks: Map<String, Long>?): TrackRef = when {
        !ref.lead || ref.type != "a" -> ref
        how == "first" -> ref.copy(pick = TrackRef.FIRST, how = "first")
        how == "featured" -> ref.copy(how = "featured")
        else -> picks?.get(ref.releaseKey)?.takeIf { it > 0 }?.let { ref.copy(pick = it, how = how) } ?: ref.copy(how = "featured")
    }

    /** The first release of an artist's Play all: from the pick once the choice was made, from its first track until then (AC-8). */
    fun playFrom(tracks: List<TrackRef>, lead: TrackRef, chosen: Boolean): List<TrackRef> = if (chosen) from(tracks, lead) else tracks

    /** AC-5: where a surface that plays the rest of an album starts it, the tracks before the start not played. */
    fun from(tracks: List<TrackRef>, lead: TrackRef): List<TrackRef> {
        val at = if (lead.pick > 0 && tracks.any { it.trackId == lead.pick }) lead.pick else if (lead.pick == TrackRef.FIRST) return tracks.take(1).map { it.copy(how = "first") } + tracks.drop(1) else lead.trackId
        val rest = tracks.dropWhile { it.trackId != at }.ifEmpty { tracks }
        val how = when { tracks.none { it.trackId == at } -> "first"; at == lead.pick -> lead.how; else -> "featured" }
        return listOf(rest.first().copy(how = how)) + rest.drop(1)
    }
}

/** One choice of "Albums start on". [how]: the word a play it makes says; Fit and Taste take what the server picks. */
enum class Start(val label: String, val how: String) {
    First("First", "first"), Featured("Featured", "featured"), Taste("Your taste", "taste"), Fit("Best fit", "fit");
    /** The server's method for it, or null when nothing is asked. */
    val by get() = when (this) { Taste -> "taste"; Fit -> "like"; else -> null }
}

/** The lists that keep a choice each (AC-8). [default]: where it stands until touched; [offers]: what the group shows. */
enum class PickList(val code: String, val default: Start, val offers: List<Start>) {
    Feed("feed", Start.Featured, listOf(Start.First, Start.Featured, Start.Taste)),
    ForYou("foryou", Start.Taste, listOf(Start.First, Start.Featured, Start.Taste)),
    Like("like", Start.Fit, listOf(Start.First, Start.Featured, Start.Taste, Start.Fit)),
    Owned("owned", Start.Featured, listOf(Start.First, Start.Featured, Start.Taste)),
    Wishlist("wishlist", Start.Featured, listOf(Start.First, Start.Featured, Start.Taste)),
    Fan("fan", Start.Featured, listOf(Start.First, Start.Featured, Start.Taste)),
    Artist("artist", Start.Featured, listOf(Start.First, Start.Featured, Start.Taste));
}

/** Settings' "Radio albums start on" (decision 4): [by] is the server's method, null for the featured track. */
enum class RadioStart(val label: String, val by: String?, val how: String) {
    Default("Default", null, "featured"), Popular("Popular track", "popular", "bought"), Close(Picks.RADIO_CLOSE, "second", "close")
}

/** What a list's picks are asked by. [radio]: a radio's atlas id, which starts at 0; -1 for none. */
data class PickAsk(val by: String, val seeds: List<String> = emptyList(), val radio: Long = -1) {
    val id get() = "$by|${seeds.sorted().joinToString(",")}|$radio"
}

/** Where a list's picks stand: the line to draw under the group (AC-11), and the picks held. */
data class PickNote(val line: String? = null)

/**
 * AC-6: the picks, in memory for as long as the app runs. Asked as a list is drawn; a press never waits on this, and one before
 * the answer plays what [of] says then (nothing). One holder for every list; a key held for an ask is not asked again.
 */
class PickBook(private val ask: suspend (PickAsk, List<String>) -> Picked) {
    private val lock = Mutex()
    private var fan = 0L
    private val asked = HashMap<String, HashSet<String>>()
    private val held = HashMap<String, HashMap<String, Long>>()
    val picks = MutableStateFlow<Map<String, Map<String, Long>>>(emptyMap())

    fun of(a: PickAsk?): Map<String, Long>? = a?.let { picks.value[it.id] }

    /** Asks for the album keys of [keys] not asked yet, 2,000 at most a call. The line to say where a pick was chosen: null when picks came. */
    suspend fun load(fan: Long?, a: PickAsk, keys: Collection<String>): PickNote = lock.withLock {
        if (fan == null) { asked.clear(); held.clear(); picks.value = emptyMap(); this.fan = 0; return@withLock PickNote(Picks.NONE_YET) }
        if (fan != this.fan) { asked.clear(); held.clear(); picks.value = emptyMap(); this.fan = fan }
        val seen = asked.getOrPut(a.id) { HashSet() }
        val want = keys.filter { KEY.matches(it) }.distinct()
        while (true) {
            val run = want.filter { it !in seen }.take(dev.bandpass.sync.Wire.MAX_TASTE)
            if (run.isEmpty()) break
            when (val r = ask(a, run)) {
                is Picked.Ok -> { seen += run; held.getOrPut(a.id) { HashMap() } += r.page.picks; picks.value = held.mapValues { HashMap(it.value) } }
                else -> return@withLock if (held[a.id].isNullOrEmpty()) PickNote(Picks.NONE_YET) else PickNote()   // picks held and in use: no "none yet"
            }
        }
        if (held[a.id].isNullOrEmpty()) PickNote(Picks.NONE_YET) else PickNote()
    }

    /** AC-6: asks as [load] does, but a caller waits at most [ms]: the answer that comes later still lands, for the next press. Null when it did not come in time. */
    suspend fun loadWithin(scope: kotlinx.coroutines.CoroutineScope, ms: Long, fan: Long?, a: PickAsk, keys: Collection<String>): PickNote? =
        scope.async { load(fan, a, keys) }.let { job -> kotlinx.coroutines.withTimeoutOrNull(ms) { job.await() } }

    private companion object { val KEY = Regex("a\\d{1,16}") }
}
