package dev.bandpass.play

/** The desktop's rules (src/worker/player.ts, decisions.md): heard at three seconds, Bandcamp's free-play limit. */
object PlayRules {
    /** Three seconds sounded, as counted while playing (not the position: a seek is not a listen), so a logged play has at least three. */
    const val HEARD_MS = 3_000L
    fun heard(soundedMs: Long) = soundedMs >= HEARD_MS
    /** The track and its release are heard together (feature spec item 17). */
    fun heardKeys(ref: TrackRef) = setOf("t${ref.trackId}", ref.releaseKey)
    /** 006 AC-30: a play is logged once it crossed the heard mark, when it is over: [ended] by itself, or passed over. As the extension's log (src/worker/recommend.ts). */
    fun listen(ref: TrackRef, heard: Boolean, seconds: Int, ended: Boolean, at: Long, duration: Int? = null): dev.bandpass.data.Listen? =
        if (!heard) null else dev.bandpass.data.Listen("t${ref.trackId}", at, seconds.coerceIn(0, 86_400), if (ended) "ended" else "skipped", ref.origin.ifEmpty { null },
            album = if (ref.type == "a") "a${ref.tralbumId}" else if (ref.albumId > 0) "a${ref.albumId}" else null, duration = duration?.takeIf { it in 0..86_400 }, how = ref.how.ifEmpty { null })
    /** Spec 037 AC-4: a guest's track is recorded nowhere unless the session is In by the time it sounds. */
    fun records(ref: TrackRef, signedIn: Boolean) = !ref.guest || signedIn
    /** No limit when Bandcamp gives none; a play counts at its start. */
    fun mayPlay(limit: Int, plays: Int) = limit <= 0 || plays < limit

    enum class OnError { Retry, Skip, Hold, Stop, Wait }
    /** How many tracks in a row may fail before the queue stops, where each next one would ask Bandcamp again (spec 021: a list's lead tracks come from the archive, and may be stale). */
    const val SKIPS_MAX = 3
    /**
     * One retry, then the queue moves on (AC-23); a used-up track is skipped at once (AC-24); while calls are paused the queue holds,
     * since every next track would fail the same way, and with no connection it waits for one; after [SKIPS_MAX] failures in a row ([skipped]) it stops instead of moving on.
     */
    fun onError(causes: List<Throwable>, retried: Boolean, skipped: Int = 0, network: Boolean = false): OnError = when {
        causes.any { it is CallsPaused } -> OnError.Hold
        // [network]: the player's own code for a lost or timed-out connection; a socket reset or a broken TLS read mid-track is one too.
        network || causes.any { it is Offline || it is java.net.UnknownHostException || it is java.net.SocketTimeoutException || it is java.net.SocketException || it is javax.net.ssl.SSLException } -> OnError.Wait
        causes.any { it is PlayLimitReached } -> OnError.Skip
        !retried -> OnError.Retry
        skipped >= SKIPS_MAX -> OnError.Stop
        else -> OnError.Skip
    }
}
