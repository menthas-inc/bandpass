package dev.bandpass.play

/** The desktop's rules (src/worker/player.ts, decisions.md): heard at three seconds, Bandcamp's free-play limit. */
object PlayRules {
    const val HEARD_MS = 3_000L
    fun heard(positionMs: Long) = positionMs >= HEARD_MS
    /** The track and its release are heard together (feature spec item 17). */
    fun heardKeys(ref: TrackRef) = setOf("t${ref.trackId}", ref.releaseKey)
    /** No limit when Bandcamp gives none; a play counts at its start. */
    fun mayPlay(limit: Int, plays: Int) = limit <= 0 || plays < limit

    enum class OnError { Retry, Skip, Hold }
    /** One retry, then the queue moves on (AC-23); a used-up track is skipped at once (AC-24); while calls are paused the queue holds, since every next track would fail the same way. */
    fun onError(causes: List<Throwable>, retried: Boolean): OnError = when {
        causes.any { it is CallsPaused } -> OnError.Hold
        causes.any { it is PlayLimitReached } -> OnError.Skip
        !retried -> OnError.Retry
        else -> OnError.Skip
    }
}
