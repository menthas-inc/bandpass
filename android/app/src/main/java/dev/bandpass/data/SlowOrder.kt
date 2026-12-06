package dev.bandpass.data

import dev.bandpass.bandcamp.Buyers
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Collectors
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.Rankable

/** How a slow order's press ended: a refusal or null, and how many items it left unread past its 800. */
data class SlowRead(val failure: Failure?, val left: Int)

/**
 * Supporters and Bought by fans you follow need a buyer list per item where the list itself has no count (feature spec
 * item 11, AC-17). Read only when the person chooses the order, at most 800 a press, each list kept as it lands.
 */
object SlowOrder {
    const val PER_PRESS = 800

    /** The items this order cannot place yet; none for an order that needs no call. */
    fun missing(items: List<Rankable>, order: ListOrder, known: Set<String>): List<Rankable> = when (order) {
        ListOrder.Position, ListOrder.Random -> emptyList()
        ListOrder.Supporters -> items.filter { it.supporters < 0 && it.key !in known }
        ListOrder.Following -> items.filter { it.key !in known }
        // Spec 026: the scores are the Bandpass server's; nothing of Bandcamp's is read for them.
        ListOrder.Taste -> emptyList()
    }

    /** Buyer lists to rank by: a row left by a 404 or a changed answer is not asked again, and is not a count of zero. */
    fun known(rows: List<BuyersRow>): Map<String, List<Long>> =
        rows.filter { it.complete || it.fanIds.isNotEmpty() }.associate { b -> b.key to b.fanIds.split(',').mapNotNull(String::toLongOrNull) }

    /** One item's buyers for the cover's back: the held list, else one read kept as [read] keeps them; null where none can be had. */
    suspend fun buyersOf(call: Call, db: Db, type: String, id: Long, clock: () -> Long = System::currentTimeMillis): Buyers? {
        val key = "$type$id"
        db.cache().buyers(listOf(key)).firstOrNull()?.let { b ->
            return if (b.complete || b.fanIds.isNotEmpty()) Buyers(b.fanIds.split(',').mapNotNull(String::toLongOrNull), b.complete) else null
        }
        return when (val r = Collectors.fetch(call, type, id)) {
            is Got.Ok -> r.value.also { db.cache().putBuyers(BuyersRow(key, it.fanIds.joinToString(","), it.complete, clock())) }
            is Got.Fail -> null
        }
    }

    suspend fun read(call: Call, db: Db, missing: List<Rankable>, clock: () -> Long = System::currentTimeMillis, progress: (read: Int) -> Unit): SlowRead {
        val batch = missing.take(PER_PRESS)
        batch.forEachIndexed { i, item ->
            val id = item.key.drop(1).toLongOrNull()
            if (id != null) when (val r = Collectors.fetch(call, item.type, id)) {
                is Got.Ok -> db.cache().putBuyers(BuyersRow(item.key, r.value.fanIds.joinToString(","), r.value.complete, clock()))
                is Got.Fail -> {
                    // A 404 or a changed answer is this item's alone: kept as a row so no press asks again. Anything else stops the press.
                    if (!(r.failure is Failure.Http && r.failure.status < 500) && r.failure != Failure.Shape) return SlowRead(r.failure, missing.size - i)
                    db.cache().putBuyers(BuyersRow(item.key, "", complete = false, fetchedAt = clock()))
                }
            }
            progress(i + 1)
        }
        return SlowRead(null, missing.size - batch.size)
    }
}
