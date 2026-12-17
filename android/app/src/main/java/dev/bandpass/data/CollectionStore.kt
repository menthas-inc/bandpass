package dev.bandpass.data

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.CollectionItem
import dev.bandpass.bandcamp.Collections
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got

/**
 * Owned and Wishlist (feature spec item 10, AC-16): read only when the person opens them, a hundred a call. The first read
 * takes the whole list; while it is complete and under thirty days old, later opens read newest back until a known item.
 * A Stop (cancellation) keeps what landed and where it got to, so the next open reads on from there, not from the top.
 */
class CollectionStore(private val db: Db, private val clock: () -> Long = System::currentTimeMillis) {
    private val dao = db.collection()

    /** Null once the list is current; otherwise the failure that stopped the read, with the list kept as it was. */
    /** [listed]: how many the summary counts; when the held list differs, it is read whole, at most once a day. */
    suspend fun read(call: Call, kind: Collections.Kind, fanId: Long, listed: Int? = null, list: String = listOf(kind), progress: (read: Int) -> Unit = {}): Failure? {
        val start = clock()
        val state = dao.read(list)
        // Something left the list elsewhere (bought, or taken off on the web): only a whole read drops it (live pass, 2026-12-03).
        val differs = listed != null && start - (state?.wholeAt ?: 0) >= DAY_MS && dao.keys(list).size != listed
        // Rows read before then have the day a record was wished for, not bought, and its MP3 V0 is asked by the second it was bought: read whole once more.
        val undated = kind == Collections.Kind.Owned && (state?.wholeAt ?: 0) < BOUGHT_SINCE
        if (state?.complete == true && start - state.readAt < KEEP_MS && !differs && !undated) return newest(call, kind, fanId, list, start, state.wholeAt, progress)
        val resumed = state?.cursor != null
        // A resumed read missed what arrived above its first pages while it was stopped: one newest-first read catches it.
        return whole(call, kind, fanId, list, start, state, progress) ?: if (resumed) newest(call, kind, fanId, list, start, dao.read(list)?.wholeAt ?: start) {} else null
    }

    /** [state]: a whole read cut short ([CollectionRead.cursor] set) goes on from its cursor, keeping its start and positions. */
    private suspend fun whole(call: Call, kind: Collections.Kind, fanId: Long, list: String, start: Long, state: CollectionRead?, progress: (Int) -> Unit): Failure? {
        val from = state?.cursor
        val began = if (from != null) state.wholeStart else start
        var cursor: String? = from
        var read = if (from != null) state.done else 0
        if (from == null) dao.putRead(CollectionRead(list, complete = false, readAt = start, wholeStart = began))
        val seen = HashSet<String>()
        for (n in 0 until MAX_PAGES) {
            val page = when (val p = Collections.fetch(call, kind, fanId, cursor, began)) { is Got.Fail -> return p.failure; is Got.Ok -> p.value }
            // A page of nothing new this read means the cursor moved but the list did not: stop, keep the list (013's stuck rule),
            // and start over next time rather than resume a walk that is stuck.
            if (page.items.isNotEmpty() && page.items.none { seen.add(it.key) }) return Failure.Shape.also { dao.putRead(CollectionRead(list, complete = false, readAt = start)) }
            dao.upsert(page.items.mapIndexed { i, it -> row(list, it, (read + i).toLong(), began) })
            read += page.items.size
            progress(read)
            if (!page.more || page.next == null || page.next == cursor) break
            if (n == MAX_PAGES - 1) return Failure.Shape.also { dao.putRead(CollectionRead(list, complete = false, readAt = start)) }
            cursor = page.next
            dao.putRead(CollectionRead(list, complete = false, readAt = start, cursor = cursor, wholeStart = began, done = read))
        }
        // A whole read that reached the end is the list: what was not in it has left it.
        dao.dropOlder(list, began)
        dao.putRead(CollectionRead(list, complete = true, readAt = start, wholeAt = began))
        return null
    }

    private suspend fun newest(call: Call, kind: Collections.Kind, fanId: Long, list: String, start: Long, wholeAt: Long, progress: (Int) -> Unit): Failure? {
        val known = dao.keys(list).toSet()
        // Each page lands as it is read, above what was held; a Stop after one landed leaves the list incomplete so the next
        // open reads it whole (a gap may sit under it); a Stop before anything landed changes nothing.
        val base = (dao.minPosition(list) ?: 0) - CATCH_UP
        var cursor: String? = null
        var landed = 0
        for (n in 0 until MAX_PAGES) {
            val page = when (val p = Collections.fetch(call, kind, fanId, cursor, start)) { is Got.Fail -> return p.failure; is Got.Ok -> p.value }
            val unseen = page.items.takeWhile { it.key !in known }
            if (landed == 0 && unseen.isNotEmpty()) dao.putRead(CollectionRead(list, complete = false, readAt = start, wholeAt = wholeAt))
            dao.upsert(unseen.mapIndexed { i, it -> row(list, it, base + landed + i, start) })
            landed += unseen.size
            if (unseen.size < page.items.size || !page.more || page.next == null || page.next == cursor) break
            progress(landed)
            if (n == MAX_PAGES - 1) return Failure.Shape
            cursor = page.next
        }
        dao.putRead(CollectionRead(list, complete = true, readAt = start, wholeAt = wholeAt))
        return null
    }

    /**
     * Spec 030 AC-8: another fan's purchases, downloaded whole on the first open and kept on the device under [fanList] for a
     * week from that download, so an album and back, or a later open, starts from them; inside the week an open reads newest
     * back. A Stop or a failure keeps what landed and leaves the list incomplete; the next open downloads it whole again.
     */
    suspend fun openFan(call: Call, fanId: Long, progress: (read: Int) -> Unit = {}): Failure? {
        val list = fanList(fanId)
        val start = clock()
        val state = dao.read(list)
        return if (state?.complete == true && start - state.wholeAt < FAN_KEEP_MS) newest(call, Collections.Kind.Owned, fanId, list, start, state.wholeAt) {}
        else { progress(0); whole(call, Collections.Kind.Owned, fanId, list, start, state, progress) }
    }

    /** Other fans' lists go a week after their download (the person, 2026-12-05), so the ones looked at once do not pile up. */
    suspend fun sweepFans() { val before = clock() - FAN_KEEP_MS; dao.dropFans(before); dao.dropFanReads(before) }

    companion object {
        fun fanList(fanId: Long) = "fan:$fanId"
        /** An item as a list holds it. */
        fun row(list: String, i: CollectionItem, position: Long, at: Long) = CollectionRow(
            list = list, key = i.key, type = i.type, itemId = i.id, bandId = i.bandId, albumId = i.albumId, artId = i.artId,
            featuredTrackId = i.featuredTrackId, title = i.title, artist = i.artist, supporters = i.supporters, purchasable = i.purchasable,
            preorder = i.preorder, trackCount = i.trackCount ?: -1, price = i.price ?: 0.0, currency = i.currency.orEmpty(), added = i.added,
            position = position, fetchedAt = at, kind = i.kind, hidden = i.hidden,
        )

        const val KEEP_MS = 30 * 86_400_000L
        const val FAN_KEEP_MS = 7 * 86_400_000L
        private const val DAY_MS = 86_400_000L
        /** 2026-12-17, 9:50 AM EST: owned rows read since hold the purchase date. */
        private const val BOUGHT_SINCE = 1_797_519_000_000L
        /** A list Bandcamp says is 20,000 long is 200 pages; past that the walk is stuck, not long. */
        private const val MAX_PAGES = 250
        /** Room above the held list for a catch-up's new items, newest first. */
        private const val CATCH_UP = 1_000_000L
        fun listOf(kind: Collections.Kind) = if (kind == Collections.Kind.Owned) "owned" else "wishlist"
    }
}
