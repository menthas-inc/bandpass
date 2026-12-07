package dev.bandpass.feed

import dev.bandpass.data.RecRow
import dev.bandpass.play.TrackRef
import dev.bandpass.sync.HeardSync
import dev.bandpass.sync.SyncState
import dev.bandpass.sync.Wire
import java.time.ZoneId
import kotlinx.serialization.Serializable

/** Spec 021 item 7: the list's three filters, remembered across launches. */
@Serializable
data class RecSelection(val unheardOnly: Boolean = false, val newToMe: Boolean = false, val newOnly: Boolean = false) {
    val filtered get() = unheardOnly || newToMe || newOnly
}

/** What the phone holds about the listed albums: the view reads, never fetches. */
data class RecFacts(
    /** Owned or on the wishlist, as last read: always left out. The screen passes these as they were when it opened, so a row hearted on it stays. */
    val mine: Set<String> = emptySet(),
    /** Not for me: always left out. */
    val hidden: Set<String> = emptySet(),
    val heard: Set<String> = emptySet(),
    /** The item key now playing: Unheard only never hides it. */
    val playing: String? = null,
    /** The bands the person has something from, owned or wished, or follows: New to me leaves these out. */
    val bands: Set<Long> = emptySet(),
    /** Spec 033: the scenes on, kept by item key. */
    val scenes: SceneOn = SceneOn(),
)

/** Spec 026 AC-9: a Like this list's order: the engine's own, or the fan's taste, which runs both ways. */
data class RecOrder(val taste: Boolean = false, val reversed: Boolean = false) {
    val label get() = when { !taste -> "List order"; reversed -> Order.Taste.backward; else -> Order.Taste.forward }
    /** 027 AC-21: a play's code, the web's likeOrigin for the walk (Fans also bought): List order `.1`, Your taste `.3` either way. */
    val origin: String get() = if (taste) "like@027.3" else "like@027.1"
}

/** How many albums each filter would keep on its own. */
data class RecCounts(val unheard: Int, val newToMe: Int, val newOnly: Int)
data class RecEntry(val row: RecRow, val heard: Boolean)
/** Why a list shows no row. */
enum class RecEmpty { NoList, NothingLeft, Filtered }

/**
 * A list of recommendations as a screen draws it. [total]: what is left once owned, wished and hidden albums are out, the
 * result line's second number. [drawable]: the albums the list could draw at all.
 */
data class RecView(val rows: List<RecEntry>, val total: Int, val drawable: Int, val counts: RecCounts) {
    val shown get() = rows.size
    val empty get() = when { rows.isNotEmpty() -> null; drawable == 0 -> RecEmpty.NoList; total == 0 -> RecEmpty.NothingLeft; else -> RecEmpty.Filtered }
}

/** What stands where the list is: the note above it, whether there is a list to draw, and whether Retry is offered. */
data class RecStanding(val note: String?, val list: Boolean, val retry: Boolean = false, val loading: Boolean = false)

/**
 * A list of recommended albums with a reason each: the server's nightly list (021), and any other source that hands over
 * the same rows (020's Like this). The order is the list's own.
 */
object Recs {
    /** Each row's lead track, in the list's order; a play started from the list is logged with the list's code [origin] (021 AC-8). */
    fun refs(rows: List<RecRow>, origin: String): List<TrackRef> = rows.map { TrackRef(it.bandId, it.type, it.itemId, it.trackId, it.title, it.artist, it.artId, lead = true, origin = origin) }

    fun view(rows: List<RecRow>, sel: RecSelection, facts: RecFacts): RecView {
        val drawable = rows.filter { it.drawable }
        val left = drawable.filter { it.key !in facts.mine && it.key !in facts.hidden }
        fun unheard(r: RecRow) = r.key !in facts.heard || r.key == facts.playing
        fun newToMe(r: RecRow) = r.bandId !in facts.bands
        val kept = left.filter { (!sel.unheardOnly || unheard(it)) && (!sel.newToMe || newToMe(it)) && (!sel.newOnly || it.isNew) && facts.scenes.keeps(it.key) }
        return RecView(kept.map { RecEntry(it, it.key in facts.heard) }, left.size, drawable.size, RecCounts(left.count(::unheard), left.count(::newToMe), left.count { it.isNew }))
    }

    /** Feature spec item 10, in the extension's words. [drawable]: how many of the kept list's albums can be drawn. */
    fun standing(state: SyncState, drawable: Int, now: Long, zone: ZoneId = ZoneId.systemDefault()): RecStanding = when {
        // Another account's token: its list is never shown.
        state.error == SyncState.OTHER -> RecStanding(HeardSync.statusLine(state, 0, now), list = false)
        state.error == SyncState.REFUSED -> RecStanding(HeardSync.statusLine(state, 0, now), list = drawable > 0)
        drawable > 0 -> RecStanding(Wire.listNote(state.recsBuiltAt, kept = state.recsStanding == SyncState.UNREACHABLE, now = now, zone = zone), list = true)
        state.recsStanding == SyncState.UNREACHABLE -> RecStanding("The server did not answer", list = false, retry = true)
        state.recsTriedAt == 0L -> RecStanding(null, list = false, loading = true)
        else -> RecStanding("No list yet.", list = false)
    }
}
