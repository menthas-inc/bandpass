package dev.bandpass.data

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Following
import dev.bandpass.bandcamp.Got

/** Feature spec item 8: Name, Followed most recently, Most recent release. */
enum class FollowOrder(val label: String) { Name("Name"), Followed("Followed most recently"), Release("Most recent release") }

/**
 * The artists and labels the person follows (feature spec item 8, AC-14): read whole on open, a hundred a call, and kept
 * a day. A Stop keeps the list held before; Most recent release reads a band's page per band, as a slow order.
 */
class FollowingStore(private val db: Db, private val clock: () -> Long = System::currentTimeMillis) {
    private val dao = db.following()

    suspend fun read(call: Call, fanId: Long): Failure? {
        val now = clock()
        val state = db.collection().read(LIST)
        if (state?.complete == true && now - state.readAt < BandStore.DAY_MS && dao.all().isNotEmpty()) return null
        val rows = mutableListOf<FollowedBandRow>()
        var cursor: String? = null
        val seen = HashSet<Long>()
        for (n in 0 until MAX_PAGES) {
            val page = when (val p = Following.fetch(call, fanId, cursor, now)) { is Got.Fail -> return p.failure; is Got.Ok -> p.value }
            // Nothing new on a page: the cursor moved but the list did not. Stop and keep the list held before.
            if (page.bands.isNotEmpty() && page.bands.none { seen.add(it.bandId) }) return Failure.Shape
            page.bands.forEach { b -> if (rows.none { it.bandId == b.bandId }) rows += FollowedBandRow(b.bandId, b.name, b.imageId, b.followedAt, rows.size) }
            if (!page.more || page.next == null || page.next == cursor) break
            if (n == MAX_PAGES - 1) return Failure.Shape
            cursor = page.next
        }
        dao.replace(rows)
        db.collection().putRead(CollectionRead(LIST, complete = true, readAt = now))
        return null
    }

    companion object {
        private const val LIST = "following"
        private const val MAX_PAGES = 100

        fun missing(held: List<FollowedBandRow>, order: FollowOrder, bandsHeld: Set<Long>): List<FollowedBandRow> =
            if (order == FollowOrder.Release) held.filter { it.bandId !in bandsHeld } else emptyList()

        /** Each order both ways; a band whose newest release is not read yet sorts last either way, ties keep follow order. */
        fun order(held: List<FollowedBandRow>, order: FollowOrder, reversed: Boolean, newest: Map<Long, Long>): List<FollowedBandRow> = when (order) {
            FollowOrder.Name -> held.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name }).let { if (reversed) it.reversed() else it }
            FollowOrder.Followed -> held.sortedBy { it.position }.let { if (reversed) it.reversed() else it }
            FollowOrder.Release -> {
                val dir = if (reversed) -1 else 1
                held.sortedWith { a, b ->
                    val na = newest[a.bandId]; val nb = newest[b.bandId]
                    when {
                        (na == null) != (nb == null) -> if (na == null) 1 else -1
                        else -> (dir * (nb ?: 0).compareTo(na ?: 0)).takeIf { it != 0 } ?: a.position.compareTo(b.position)
                    }
                }
            }
        }
    }
}
