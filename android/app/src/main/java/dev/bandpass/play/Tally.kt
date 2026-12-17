package dev.bandpass.play

import androidx.media3.common.Player

/**
 * What the playing track has earned so far: its count behind Bandcamp's free limit, the seconds that sounded and its heard mark (006 AC-30).
 * A move to this device (038 AC-11) brings the other's: set once the track change has cleared them, or the sound starting would count the track again.
 */
class Tally {
    var countedFor = -1L
    var heardFor = -1L
    var playedS = 0
    var durationS: Int? = null
    private var moved: Pair<Long, Moved>? = null

    /** What the track [id], when it becomes the current one, takes over from another device. shortcut: a move whose track is already the current one brings nothing, as no change of track clears it. */
    fun bring(id: Long, m: Moved) { moved = id to m }

    /** A new current track: nothing carries over but what a move brought. Answers the count that came along, to be kept when it is more than this device holds (0: none). */
    fun transition(id: Long?): Int {
        countedFor = -1; heardFor = -1; playedS = 0; durationS = null
        val (to, m) = moved ?: return 0
        moved = null
        if (id != to) return 0
        playedS = m.playedS
        if (m.heard) heardFor = id
        if (m.plays > 0) countedFor = id
        return m.plays
    }

    /** What this device gives up with [id]: its count when it counted it ([plays] reads it), its seconds and its heard mark. */
    suspend fun carry(id: Long?, plays: suspend (Long) -> Int): Moved =
        if (id == null) Moved(0, 0, false) else Moved(if (countedFor == id) plays(id) else 0, playedS, heardFor == id)

    /** Given up to another device: what it played goes with the track, so no listen row is written here. */
    fun handedOver() { playedS = 0; heardFor = -1 }
}

/** The service's player as the link needs it: the same calls as the screens', and a move's count, seconds and heard mark kept in the [tally]. */
class ServiceLocal(private val p: Player, private val tally: Tally, private val plays: suspend (Long) -> Int) : Local, PlayerControls by SessionControls(p) {
    override fun start(q: SavedQueue, moved: Moved?, paused: Boolean) {
        q.items.getOrNull(q.index)?.let { r -> moved?.let { tally.bring(r.trackId, it) } }
        p.playlistMetadata = androidx.media3.common.MediaMetadata.Builder().setTitle(q.source).build()
        p.setMediaItems(q.items.map(PlaybackService::itemOf), q.index, q.positionMs)
        p.prepare()
        if (paused) p.pause() else p.play()
    }
    override suspend fun carry() = tally.carry(current?.trackId, plays)
    override fun handedOver() = tally.handedOver()
}
