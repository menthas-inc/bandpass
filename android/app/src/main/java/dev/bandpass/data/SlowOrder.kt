package dev.bandpass.data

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
        ListOrder.Position -> emptyList()
        ListOrder.Supporters -> items.filter { it.supporters < 0 && it.key !in known }
        ListOrder.Following -> items.filter { it.key !in known }
    }

    suspend fun read(call: Call, db: Db, missing: List<Rankable>, clock: () -> Long = System::currentTimeMillis, progress: (read: Int) -> Unit): SlowRead {
        val batch = missing.take(PER_PRESS)
        batch.forEachIndexed { i, item ->
            when (val r = Collectors.fetch(call, item.type, item.key.drop(1).toLong())) {
                is Got.Ok -> db.cache().putBuyers(BuyersRow(item.key, r.value.fanIds.joinToString(","), r.value.complete, clock()))
                // A 404 or a changed answer is this item's alone; anything else stops the press.
                is Got.Fail -> if (!(r.failure is Failure.Http && r.failure.status < 500) && r.failure != Failure.Shape) return SlowRead(r.failure, missing.size - i)
            }
            progress(i + 1)
        }
        return SlowRead(null, missing.size - batch.size)
    }
}
