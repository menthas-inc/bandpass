package dev.bandpass.bandcamp

import android.util.Log
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

enum class Pace(val intervalMs: Long) { Background(2_000), Press(1_000) }

data class PacingState(
    val hourKey: Long = 0, val hourCount: Int = 0,
    val dayKey: Long = 0, val dayCount: Int = 0,
    val pausedUntil: Long = 0,
    /** The pause is Bandcamp's 429, not the back-off. */
    val limited: Boolean = false,
)

interface PacingStore {
    suspend fun load(): PacingState
    suspend fun save(state: PacingState)
}

/**
 * Every Bandcamp call goes through here (feature spec item 21, AC-32): one at a time, background 2 s apart and
 * presses 1 s, at most 2,000 an hour and 5,000 a day; a 429 stops everything for three hours (or Retry-After).
 */
class Pacer(
    private val caller: Caller,
    private val store: PacingStore,
    private val clock: () -> Long = System::currentTimeMillis,
    private val sleep: suspend (Long) -> Unit = { delay(it) },
    private val reload: suspend () -> Unit,
) {
    private val lock = Mutex()
    private var lastStart = 0L
    private var challenged = false
    private var failures = 0

    // shortcut: fixed hour and UTC-day windows, not rolling; upgrade if Bandcamp's limit is rolling and we meet it at an edge.
    // shortcut: a press waits behind at most the call in flight; no priority queue, since runs release the lock per call.
    suspend fun call(request: Request, pace: Pace): Got<Reply> = lock.withLock {
        var s = store.load()
        val now = clock()
        if (now < s.pausedUntil) return Got.Fail(Failure.Paused(s.pausedUntil, if (s.limited) Pause.Limit else Pause.Unanswered))
        if (s.hourKey != now / HOUR) s = s.copy(hourKey = now / HOUR, hourCount = 0)
        if (s.dayKey != now / DAY) s = s.copy(dayKey = now / DAY, dayCount = 0)
        // The last slice of each window is the person's, so background work never spends their presses and plays.
        val hourCap = if (pace == Pace.Background) HOURLY - HOUR_RESERVE else HOURLY
        val dayCap = if (pace == Pace.Background) DAILY - DAY_RESERVE else DAILY
        if (s.hourCount >= hourCap) return Got.Fail(Failure.Paused((s.hourKey + 1) * HOUR, Pause.Own))
        if (s.dayCount >= dayCap) return Got.Fail(Failure.Paused((s.dayKey + 1) * DAY, Pause.Own))

        val wait = lastStart + pace.intervalMs - now
        if (lastStart > 0 && wait > 0) sleep(wait)
        lastStart = clock()
        val started = lastStart
        val reply = caller.call(request)
        s = s.copy(hourCount = s.hourCount + 1, dayCount = s.dayCount + 1)
        val at = clock()
        Log.i(TAG, "call status=${reply.status} ms=${at - started} hour=${s.hourCount} day=${s.dayCount}")

        when {
            reply.status == 429 -> {
                val retry = reply.retryAfter?.toLongOrNull()?.times(1_000) ?: 0
                store.save(s.copy(pausedUntil = started + maxOf(PAUSE_MS, retry), limited = true))
                Got.Fail(Failure.RateLimited)
            }
            reply.status >= 500 -> { store.save(backOff(s, started)); Got.Fail(Failure.Http(reply.status)) }
            reply.type.startsWith("text/html") && !(request.asOwner && reply.status == 404) -> { // the owner's stream refused is a 404 page: an answer, and the 128 plays
                store.save(backOff(s, started))
                // Reload the parked page once; a second challenge before any good answer just fails the call.
                if (!challenged) { challenged = true; reload() }
                Got.Fail(Failure.Challenge)
            }
            // The phone's connection, not Bandcamp's answer: nothing is paused, so Retry (or the next call) goes out (the subway, 2026-12-13).
            reply.status == 0 -> { store.save(s); Got.Fail(Failure.Network) }
            else -> { store.save(s); challenged = false; failures = 0; Got.Ok(reply) }
        }
    }

    /** 30 s, then doubling to 15 min, on server errors or a challenge; a good answer clears it. */
    private fun backOff(s: PacingState, started: Long): PacingState {
        failures++
        return s.copy(pausedUntil = maxOf(s.pausedUntil, started + minOf(BACKOFF_MS shl (failures - 1).coerceAtMost(5), BACKOFF_MAX_MS)), limited = s.limited && s.pausedUntil > started)
    }

    suspend fun reset() = lock.withLock { failures = 0; store.save(PacingState()) }

    /** Usability scenario S3's hook, offered in debug builds only: the pause a 429 would leave. */
    suspend fun pretend429() = lock.withLock { store.save(store.load().copy(pausedUntil = clock() + PAUSE_MS, limited = true)) }

    companion object {
        const val HOURLY = 2_000
        const val DAILY = 5_000
        const val PAUSE_MS = 3 * 3_600_000L
        const val HOUR_RESERVE = 200
        const val DAY_RESERVE = 500
        private const val BACKOFF_MS = 30_000L
        private const val BACKOFF_MAX_MS = 15 * 60_000L
        private const val HOUR = 3_600_000L
        private const val DAY = 86_400_000L
        private const val TAG = "Bandpass"
    }
}
