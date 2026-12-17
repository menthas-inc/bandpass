package dev.bandpass.play

import androidx.media3.common.Player

/**
 * What the playing track has earned so far: the seconds that sounded and its heard mark (006 AC-30).
 * A move to this device (038 AC-11) brings the other's: set once the track change has cleared them, so the track is logged once between the two.
 */
class Tally {
    var heardFor = -1L
    var playedS = 0
    var durationS: Int? = null
    private var moved: Pair<Long, Moved>? = null

    /** What the track [id], when it becomes the current one, takes over from another device. shortcut: a move whose track is already the current one brings nothing, as no change of track clears it. */
    fun bring(id: Long, m: Moved) { moved = id to m }

    /** A new current track: nothing carries over but what a move brought. */
    fun transition(id: Long?) {
        heardFor = -1; playedS = 0; durationS = null
        val (to, m) = moved ?: return
        moved = null
        if (id != to) return
        playedS = m.playedS
        if (m.heard) heardFor = id
    }

    /** What this device gives up with [id]: its seconds and its heard mark. */
    fun carry(id: Long?): Moved = if (id == null) Moved(0, false) else Moved(playedS, heardFor == id)

    /** Given up to another device: what it played goes with the track, so no listen row is written here. */
    fun handedOver() { playedS = 0; heardFor = -1 }
}

/** The service's player as the link needs it: the same calls as the screens', and a move's seconds and heard mark kept in the [tally]. */
class ServiceLocal(private val p: Player, private val tally: Tally) : Local, PlayerControls by SessionControls(p) {
    override fun start(q: SavedQueue, moved: Moved?, paused: Boolean) {
        q.items.getOrNull(q.index)?.let { r -> moved?.let { tally.bring(r.trackId, it) } }
        p.playlistMetadata = androidx.media3.common.MediaMetadata.Builder().setTitle(q.source).build()
        p.setMediaItems(q.items.map(PlaybackService::itemOf), q.index, q.positionMs)
        p.prepare()
        if (paused) p.pause() else p.play()
    }
    override suspend fun carry() = tally.carry(current?.trackId)
    override fun handedOver() = tally.handedOver()
}
