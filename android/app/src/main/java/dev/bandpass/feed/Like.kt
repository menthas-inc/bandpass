package dev.bandpass.feed

import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.data.RecRow
import dev.bandpass.sync.HeardSync
import dev.bandpass.sync.LikeItem
import dev.bandpass.sync.LikePage
import dev.bandpass.sync.Liked
import dev.bandpass.sync.SyncState
import dev.bandpass.sync.Wire

/**
 * Spec 020 slice B: what to find music like. A release is asked by its own id, a track of an album by its album; an artist
 * or a label by its twenty newest releases as a set (AC-8). The phone holds these ids already: nothing is looked up.
 */
data class LikeSeed(
    val title: String, val artist: String,
    /** What the server is asked by, `[type, id]`. */
    val seeds: List<Pair<String, Long>>,
    /** An artist's or label's own band id, whose releases the list leaves out; 0 for a release. */
    val band: Long = 0,
    /** What the server said it answered for (027 AC-12): `a` an album, `t` a track, "" when it did not say. */
    val what: String = "",
) {
    /** The web's own wording (src/recommend/wiring.ts seedLine): what was answered for, when the server said. */
    val heading get() = when {
        title.isEmpty() -> "Like this"
        band > 0 -> "Like $title"
        else -> "Like " + (when (what) { "a" -> "the album "; "t" -> "the track "; else -> "" }) + title + (if (artist.isEmpty()) "" else " by $artist")
    }
    /** Whose buyer lists a thin seed reads, a call each: the release sent, or the three newest of a set (AC-9). */
    val readable get() = seeds.take(3)
    /** The seed under the words the server's answer gave for what it answered (027 AC-12); an artist or a label, and an answer with no words, keep the phone's own. */
    fun named(title: String, artist: String, what: String = ""): LikeSeed = if (band > 0 || title.isEmpty()) this else copy(title = title, artist = artist, what = what)

    companion object {
        /** [albumId]: the album a track release belongs to, when known. [album]: its title when known, which names the seed whenever the album is what is asked by. */
        fun release(type: String, id: Long, albumId: Long, title: String, artist: String, album: String = ""): LikeSeed {
            val folded = type == "t" && albumId > 0
            return LikeSeed(if ((type == "a" || folded) && album.isNotEmpty()) album else title, artist, listOf(if (folded) "a" to albumId else type to id))
        }
        fun band(b: Band) = LikeSeed(b.name, "", b.releases.sortedByDescending { it.releasedAt }.take(Wire.MAX_SEEDS).map { it.type to it.id }, b.id)
    }
}

/** What a press came to: a list, or which of the reasons there is none. */
sealed interface LikeOutcome {
    /** [builtAt]: the server's night, in milliseconds. [origin]: the code its plays are logged with, or "". [title], [artist]: the answer's words for the seed, or "". */
    data class Listed(val rows: List<RecRow>, val builtAt: Long, val origin: String, val title: String = "", val artist: String = "", val what: String = "", val page: LikePage? = null) : LikeOutcome
    /** [retry]: whether asking again can help; a refused token asks nothing more (AC-26). */
    enum class None(val retry: Boolean) : LikeOutcome { Away(true), Refused(false), TooMany(true), NoData(true), Busy(true), NotEnough(false), AllYours(false) }
    /** A thin seed whose buyer lists Bandcamp would not give, with nothing else to show: said in Bandcamp's terms, not as Bandpass's data being short. */
    data class Unread(val failure: Failure) : LikeOutcome
}

/**
 * The Like this screen's list for one seed, held while the app runs and never synced. [seed]: null until a shared link is
 * resolved, [link] then being what to look up again. [asking]: the line of a press under way. [line], [retry]: why the last
 * press gave no list; [rows] stay under it (AC-26).
 * shortcut: lost with the process; keep it in Room beside `rec` if a list is missed after the app is closed.
 */
data class LikeList(
    val heading: String, val seed: LikeSeed?, val link: dev.bandpass.bandcamp.SeedLink? = null, val asking: String? = Like.ASKING,
    val rows: List<RecRow> = emptyList(), val builtAt: Long = 0, val origin: String = "", val line: String? = null, val retry: Boolean = false,
    /** Spec 027: the link record this list was asked for, which is also its screen's address. */
    val id: String = "",
    /** Spec 026 AC-8: the whole answer, held while the list is, so Your taste sorts all of it and not the 200 it was cut to. Memory only. */
    val page: LikePage? = null,
    /** A link's screen, opened before Bandcamp's search named a seed that turned out to have a record of its own: the screen this list moved from. */
    val from: String = "",
)

/** What the screen at a record's id is to the list in memory (027 AC-11): its own, its own under another record's id, or another screen's. */
sealed interface LikeShown {
    data object Mine : LikeShown
    data class Moved(val to: String) : LikeShown
    data object Other : LikeShown
}

object Like {
    fun shown(held: LikeList?, screen: String): LikeShown = when {
        held == null -> LikeShown.Other
        held.id == screen -> LikeShown.Mine
        held.from == screen -> LikeShown.Moved(held.id)
        else -> LikeShown.Other
    }
    const val ASKING = "Finding similar…"
    const val THIN = "This one is new to Bandpass. Reading who bought it…"
    const val LOOKING = "Looking it up…"
    const val NOT_A_LINK = "Paste a link to an album, a track, an artist or a label."
    /** A second link shared inside the half minute (S6 live pass 2026-11-19: it was dropped without a word). */
    const val SHARED_SOON = "One shared link every half minute. Share it again in a moment."
    /** A link shared to a phone with no token: Like this is offered nowhere on it (AC-26), so the share says why. */
    const val NOT_CONNECTED = "Like this needs the Bandpass server. Connect it under Sync."
    const val MISS = "Bandcamp's search did not find that page."
    const val NO_RELEASES = "Bandcamp lists no releases for this artist or label. Paste one of their release links."
    const val LOOKUP_FAILED = "Could not look it up. Try again."
    const val ARTIST_MISS = "Bandcamp's search did not find that artist. Paste one of their release links."
    const val SEARCH_CHANGED = "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated."
    const val BUYERS_CHANGED = "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."
    const val LOGGED_OUT = "Log in to Bandcamp, then share the link again."
    private const val KEEP = 200
    private const val PAGE = 20
    private const val PER = 3

    /**
     * One press. The server is asked; for a seed it flags as thin, the first page of each of [LikeSeed.readable]'s buyer
     * lists is read through [buyers] (null: it could not be read) and the server is asked once more with the first 200 fan
     * ids in Bandcamp's order, never [me]. The second answer's list is drawn, or the first's when the second has none, did
     * not come, or nothing could be read (AC-9, AC-24). No fan page is ever read for this.
     */
    suspend fun ask(
        seed: LikeSeed, me: Long?, like: suspend (List<Pair<String, Long>>, List<Long>) -> Liked, buyers: suspend (String, Long) -> Got<List<Long>>,
        cut: (LikePage) -> List<RecRow>, onThin: () -> Unit = {},
    ): LikeOutcome {
        fun why(r: Liked) = when (r) {
            is Liked.Ok -> LikeOutcome.None.NotEnough
            Liked.Refused -> LikeOutcome.None.Refused
            Liked.TooMany -> LikeOutcome.None.TooMany
            Liked.NoData -> LikeOutcome.None.NoData
            Liked.Busy -> LikeOutcome.None.Busy
            Liked.Away -> LikeOutcome.None.Away
        }
        var page = when (val r = like(seed.seeds, emptyList())) { is Liked.Ok -> r.page; else -> return why(r) }
        if (page.thin) {
            onThin()
            val ids = LinkedHashSet<Long>()
            var unread: Failure? = null
            for ((type, id) in seed.readable) when (val g = buyers(type, id)) { is Got.Ok -> ids += g.value; is Got.Fail -> unread = g.failure }
            val supplied = ids.filter { it > 0 && it != me }.take(Wire.MAX_BUYERS)
            val second = if (supplied.isNotEmpty()) like(seed.seeds, supplied) else null
            (second as? Liked.Ok)?.page?.takeIf { it.items.isNotEmpty() }?.let { page = it }
            // Nothing to show at all: what went wrong on the way, rather than "not enough fans" (the extension's order: the second ask's failure, then the read's).
            if (page.items.isEmpty()) {
                if (second != null && second !is Liked.Ok) return why(second)
                if (ids.isEmpty()) unread?.takeIf { it != Failure.Network }?.let { return LikeOutcome.Unread(it) }
            }
        }
        if (page.items.isEmpty()) return LikeOutcome.None.NotEnough
        val rows = cut(page)
        return if (rows.isEmpty()) LikeOutcome.None.AllYours else LikeOutcome.Listed(rows, page.builtAt, Wire.listCode(page.version), page.seedTitle, page.seedArtist, page.seedType, page)
    }

    /**
     * The answer as the list's rows (AC-11, AC-8), in this order: an artist's or label's own releases out; what the person
     * owns ([mine]) and hid out; three a band and three a label a page of twenty; 200 kept. A row needs its band and its lead
     * track, as 021's rows do. [taste]: the fan's scores, when the list is in that order; null for the engine's own.
     * shortcut: a single (type `t`) is still left out. A list row can be a track since 025 slice 4 (RecRow.type); let singles through here when they are missed.
     */
    fun rows(page: LikePage, seed: LikeSeed, mine: Set<String>, hidden: Set<String>, taste: Map<String, Int>? = null, reversed: Boolean = false): List<RecRow> {
        val kept = page.items.filter { it.type == "a" && it.band > 0 && it.track > 0 && (seed.band == 0L || (it.band != seed.band && it.label != seed.band)) && it.key !in mine && it.key !in hidden }
        // 026 AC-8: an order is applied to the whole answer, before the caps and the cut, which both go by order.
        return variety(if (taste == null) kept else Taste.order(kept, reversed) { taste[it.key] }).mapIndexed { i, it ->
            RecRow(i + 1, it.id, it.band, it.title, it.artist, it.art, it.track,
                if (it.k > 0 && page.looked > 0) "%,d of %,d fans who bought it also bought this".format(it.k, page.looked) else "Fans who bought it also bought this", isNew = false)
        }
    }

    /**
     * Variety, page by page, as the extension's (src/recommend/model.ts `variety`): each page of twenty carries at most
     * three from one band or one label; what a page turns away waits for the next, and a page the caps close early fills with
     * diminishing returns. The answer's order stands in for a score, as it does there for a set walk.
     */
    private fun variety(items: List<LikeItem>): List<LikeItem> {
        val score = HashMap<String, Double>(); items.forEachIndexed { i, it -> score[it.key] = 1.0 / (i + 1) }
        val ordered = ArrayList<LikeItem>()
        var waiting = items
        while (waiting.isNotEmpty() && ordered.size < KEEP) {
            val perBand = HashMap<Long, Int>(); val perLabel = HashMap<Long, Int>()
            val page = ArrayList<LikeItem>(); val later = ArrayList<LikeItem>()
            fun take(x: LikeItem) { page += x; perBand.merge(x.band, 1, Int::plus); if (x.label > 0) perLabel.merge(x.label, 1, Int::plus) }
            for (x in waiting) if (page.size < PAGE && (perBand[x.band] ?: 0) < PER && (x.label == 0L || (perLabel[x.label] ?: 0) < PER)) take(x) else later += x
            while (page.size < PAGE && later.isNotEmpty()) take(later.removeAt(later.indices.maxBy { i -> later[i].let { x -> score.getValue(x.key) - Math.log1p(((perBand[x.band] ?: 0) + (if (x.label > 0) perLabel[x.label] ?: 0 else 0)).toDouble()) } }))
            ordered += page; waiting = later
        }
        return ordered.take(KEEP)
    }

    /**
     * What stands over the list or in its place (AC-25, AC-26): the press's line while it runs; why it gave no list, with
     * Retry, over that seed's last list when there is one; else the list's age, in 006's words. [left]: the rows still shown
     * once what was hidden since is out.
     */
    fun standing(l: LikeList, left: Int, now: Long, zone: java.time.ZoneId = java.time.ZoneId.systemDefault()): RecStanding = when {
        l.asking != null -> RecStanding(l.asking, list = l.rows.isNotEmpty())
        l.line != null -> RecStanding(l.line, list = l.rows.isNotEmpty(), retry = l.retry)
        left == 0 -> RecStanding(line(LikeOutcome.None.AllYours), list = false)
        else -> RecStanding(Wire.listNote(l.builtAt, kept = false, now = now, zone = zone), list = true)
    }

    /** The one line for a press that gave no list, in the extension's words (AC-14, AC-26, the States); a refused token's is the Sync section's own. */
    fun line(why: LikeOutcome.None?): String? = when (why) {
        null -> null
        LikeOutcome.None.Away -> "The server did not answer."
        LikeOutcome.None.Refused -> HeardSync.statusLine(SyncState(0, error = SyncState.REFUSED), 0, 0)
        LikeOutcome.None.TooMany -> "Too many requests just now. Try again in a minute."
        LikeOutcome.None.NoData -> "No data yet. The server builds it overnight."
        // The phone's own control is Like this; the extension's is Find similar.
        LikeOutcome.None.Busy -> "A Like this is already running."
        LikeOutcome.None.NotEnough -> "Not enough fans who bought this are in Bandpass's data yet."
        LikeOutcome.None.AllYours -> "Everything similar is already yours or hidden."
    }
}
