package dev.bandpass.data

import androidx.room.withTransaction
import dev.bandpass.sync.Hidden
import dev.bandpass.sync.NegativePort
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/**
 * Not for me on the phone (spec 021 item 8, AC-9 to AC-14): one set with the extension's, through the server. Local first: a
 * hide is a row written here and shows at once. Each row says whether the entry is in this phone's set (mine) and whether
 * the server's set held it at its last answer (seen), so what waits to go up is read off the rows and nothing else: a hide
 * not yet sent is mine and unseen, and a removal is seen and not mine, which only [restore] and [clear] make. A wiped or
 * rebuilt table therefore holds no removal, and can never be a Clear for the other devices.
 */
/** Whose set it is: the fan it was first hidden or merged as (AC-15). DataStore on the phone (data/Settings); memory in a test. */
open class FanBox { private var id: Long? = null; open suspend fun get(): Long? = id; open suspend fun set(fan: Long) { id = fan } }

class Negatives(private val db: Db, private val owner: FanBox = FanBox()) : NegativePort {
    private val dao = db.negatives()

    /** The hidden releases' item keys; hidden fans are kept and synced and never among them. */
    val items: Flow<Set<String>> = dao.items().map { it.toSet() }
    /** Everything in the set, releases and fans: the Hidden line's number. */
    val count: Flow<Int> = dao.count()

    /** [fan]: the connected fan, whose set this is from the first hide on. False when the set is full (the extension's cap, 10,000 of a kind). */
    suspend fun hide(itemKey: String, fan: Long): Boolean = db.withTransaction {
        if (owner.get() == null) owner.set(fan)
        val row = dao.one(ITEM, itemKey)
        when {
            row?.mine == true -> true
            dao.held(ITEM) >= CAP -> false
            else -> { dao.put(listOf(Negative(ITEM, itemKey, mine = true, seen = row?.seen ?: false))); true }
        }
    }

    /** Undo. The row stays: if the hide already went up, the next answer makes this a removal to send. */
    suspend fun restore(itemKey: String) = dao.restore(ITEM, itemKey)

    /** Clear: everything the server has seen becomes a removal, fans included; what was never sent is simply gone. */
    suspend fun clear() = dao.clear()

    override suspend fun pending(): Int = dao.waiting()

    /** A set that holds nothing, or was never claimed, becomes this fan's; one made as another fan stays theirs. */
    override suspend fun belongsTo(fan: Long): Boolean {
        val whose = owner.get()
        if (whose == fan) return true
        if (whose != null && dao.all().isNotEmpty()) return false
        owner.set(fan); return true
    }

    override suspend fun waiting(): Pair<List<Hidden>, List<Hidden>> {
        val all = dao.all()
        return all.filter { it.mine && !it.seen }.map { Hidden(it.kind, it.id) } to all.filter { !it.mine && it.seen }.map { Hidden(it.kind, it.id) }
    }

    /**
     * The server's whole set, after a request. What the person did while it was out is read from the rows as they are now:
     * an entry restored here stays a removal, one hidden here and not in the answer stays an add.
     */
    override suspend fun merge(set: List<Hidden>) = db.withTransaction {
        val have = dao.all().associateBy { it.kind to it.id }
        dao.put(set.map { e -> Negative(e.kind, e.id, mine = have[e.kind to e.id]?.mine ?: true, seen = true) })
        val there = set.mapTo(HashSet()) { it.kind to it.id }
        // Not in the server's set: seen there before means removed elsewhere, or our removal landed; neither flag means an undo of something never sent.
        for (r in have.values) if ((r.kind to r.id) !in there && (r.seen || !r.mine)) dao.drop(r.kind, r.id)
    }

    companion object {
        const val ITEM = "item"
        const val CAP = 10_000
    }
}
