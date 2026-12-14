package dev.bandpass.play

import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Wishlist
import dev.bandpass.data.Db
import dev.bandpass.data.Mine
import dev.bandpass.data.QueuedAction
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The wishlist heart (feature spec item 14, AC-26): one state for every surface that draws an item. It fills on press,
 * is pending until Bandcamp answers, settles, or reverts. An album heart is the album, a track heart the track.
 */
class Hearts(private val db: Db, private val fanId: suspend (Call) -> Got<Long>) {
    data class Item(val key: String, val type: String, val id: Long, val bandId: Long)
    sealed interface State {
        data object Off : State
        data object On : State
        data class Pending(val on: Boolean) : State
    }

    private val pending = MutableStateFlow<Map<String, Boolean>>(emptyMap())
    private val decide = Mutex()

    fun state(key: String): Flow<State> = combine(db.mine().one(key), pending) { mine, p ->
        p[key]?.let { State.Pending(it) } ?: if (mine != null && !mine.owned) State.On else State.Off
    }

    suspend fun toggle(call: Call, item: Item): Got<Unit> {
        val fan = when (val me = fanId(call)) { is Got.Ok -> me.value; is Got.Fail -> return me.also { android.util.Log.i("Bandpass", "heart no fan") } }
        // Two surfaces pressing at once (the lock screen and the player) make one call.
        val on = decide.withLock {
            if (pending.value.containsKey(item.key)) return Got.Ok(Unit)
            (db.mine().one(item.key).first()?.let { !it.owned } != true).also { pending.value = pending.value + (item.key to it) }
        }
        // A press cancelled mid-call (the screen recreated) still frees the heart (the audit, 2026-12-14).
        try {
            val r = Wishlist.set(call, fan, item.type, item.id, item.bandId, on)
            // The outcome only: never the item (AC-2).
            android.util.Log.i("Bandpass", "heart type=${item.type} on=$on result=${(r as? Got.Fail)?.failure ?: "ok"}")
            // An add goes to the server's action log with the next sync (the shared contract); a removal is not logged.
            if (r is Got.Ok) { if (on) { db.mine().put(Mine(item.key, owned = false, bandId = item.bandId)); db.play().queueAction(QueuedAction(item.key, "wishlist", System.currentTimeMillis())) } else db.mine().remove(item.key) }
            return r
        } finally { pending.value = pending.value - item.key }
    }
}
