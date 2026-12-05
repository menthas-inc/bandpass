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

/** What became of a hide: done, refused because the set is full, or refused because the set on this phone is another fan's. */
enum class Hid { Done, Full, NotYours }

class Negatives(private val db: Db, private val owner: FanBox = FanBox()) : NegativePort {
    private val dao = db.negatives()

    /** The hidden releases' item keys; hidden fans are kept and synced and never among them. */
    val items: Flow<Set<String>> = dao.items().map { it.toSet() }
    /** Everything in the set, releases and fans: the Hidden line's number. */
    val count: Flow<Int> = dao.count()

    /** [fan]: the connected fan. The set is theirs from the first hide on, and nobody else's to add to (AC-15). Full at the extension's cap, 10,000 of a kind. */
    suspend fun hide(itemKey: String, fan: Long): Hid = hideAs(ITEM, itemKey, fan)

    private suspend fun hideAs(kind: String, id: String, fan: Long): Hid = db.withTransaction {
        if (!belongsTo(fan)) return@withTransaction Hid.NotYours
        val row = dao.one(kind, id)
        when {
            row?.mine == true -> Hid.Done
            dao.held(kind) >= CAP -> Hid.Full
            else -> { dao.put(listOf(Negative(kind, id, mine = true, seen = row?.seen ?: false))); Hid.Done }
        }
    }

    /** Spec 030: the fans taken off Fans to follow, here or on another device. */
    // shortcut: re-reads the table whenever it changes; a query of its own in NegativeDao is the upgrade if the set grows large.
    val fans: Flow<Set<Long>> = dao.count().map { dao.all().filter { it.kind == FAN && it.mine }.mapNotNullTo(HashSet()) { it.id.toLongOrNull() } }
    /** Spec 030 AC-7: a fan taken off Fans to follow, sent as Not for me of kind fan. */
    suspend fun hideFan(fanId: Long, fan: Long): Hid = hideAs(FAN, fanId.toString(), fan)
    suspend fun restoreFan(fanId: Long) = dao.restore(FAN, fanId.toString())

    /** Undo. The row stays: if the hide already went up, the next answer makes this a removal to send. */
    suspend fun restore(itemKey: String) = dao.restore(ITEM, itemKey)

    /**
     * Clear: everything the server has seen becomes a removal, fans included; what was never sent is simply gone.
     * [connected]: the fan the phone is connected as, or null. Connected as someone other than the set's fan, the rows just
     * go: they were never this account's to remove, and an emptied set passes to whoever connects next.
     */
    suspend fun clear(connected: Long?) = db.withTransaction { if (connected != null && owner.get() != connected) dao.deleteAll() else dao.clear() }

    override suspend fun pending(): Int = dao.waiting()

    /**
     * A set that holds nothing becomes this fan's; one that holds anything stays its fan's. Rows with no fan on record (the
     * settings lost and the table kept) are nobody's: they are never sent, and a Clear is the way out.
     */
    override suspend fun belongsTo(fan: Long): Boolean {
        if (owner.get() == fan) return true
        if (dao.all().isNotEmpty()) return false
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
        const val FAN = "fan"
        const val CAP = 10_000
    }
}
