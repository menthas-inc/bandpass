package dev.bandpass.play

import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player

/** What a move to another device takes along (038 AC-11): the track's count behind Bandcamp's free limit (0 when this device had not counted it), the seconds really played and whether it was heard. */
data class Moved(val plays: Int, val playedS: Int, val heard: Boolean)

/** 038: what the screens read and press, so another device's player can stand where this one's does. [SessionControls] is the device's own; the lock screen, the car and the audio session stay on it. */
interface PlayerControls {
    val index: Int
    val source: String
    val wantsToPlay: Boolean
    val playing: Boolean
    val starting: Boolean
    val note: String?
    val positionMs: Long
    val durationMs: Long
    val queue: List<TrackRef>
    val current: TrackRef?

    fun play(refs: List<TrackRef>, source: String, start: Int = 0)
    fun insertAlbum(refs: List<TrackRef>, source: String)
    /** Behind the adds before it, after the playing item; the place is the player's own to work out. */
    fun add(refs: List<TrackRef>)
    fun append(refs: List<TrackRef>)
    fun remove(i: Int)
    fun move(from: Int, to: Int)
    /** The playing track stays, with its place and its sound; what is before and after it goes. */
    fun clear()
    fun jump(i: Int)
    fun seek(ms: Long)
    fun play()
    fun pause()
    fun toggle()
    fun next()
    fun previous()
    fun albumStep(delta: Int)
    fun retry()
}

/** The device's own player: the calls `MainActivity` made on its controller, moved here unchanged. [p] is the activity's controller, or the service's own player. */
class SessionControls(private val p: Player) : PlayerControls {
    override val index get() = p.currentMediaItemIndex
    override val source get() = p.playlistMetadata.title?.toString() ?: ""
    override val wantsToPlay get() = p.playWhenReady
    override val playing get() = p.isPlaying
    /** Waiting to sound, after a resume, a seek or a skip too: the ring, not a Play that seems to do nothing (2026-12-13). */
    override val starting get() = p.playWhenReady && p.playbackState == Player.STATE_BUFFERING
    override val note get() = Playing.note.value
    override val positionMs get() = p.currentPosition.coerceAtLeast(0)
    override val durationMs get() = p.duration.coerceAtLeast(0)
    override val queue get() = (0 until p.mediaItemCount).mapNotNull { PlaybackService.refOf(p.getMediaItemAt(it)) }
    override val current get() = p.currentMediaItem?.let(PlaybackService::refOf)

    override fun play(refs: List<TrackRef>, source: String, start: Int) {
        p.playlistMetadata = MediaMetadata.Builder().setTitle(source).build()
        p.setMediaItems(refs.map(PlaybackService::itemOf), start, 0)
        p.prepare(); p.play()
    }
    override fun insertAlbum(refs: List<TrackRef>, source: String) {
        val (next, start) = Tracks.insertAlbum(queue, p.currentMediaItemIndex, refs)
        p.setMediaItems(next.map(PlaybackService::itemOf), start, 0)
        p.prepare(); p.play()
    }
    override fun add(refs: List<TrackRef>) { p.addMediaItems(Tracks.queueAt(queue, p.currentMediaItemIndex), refs.map(PlaybackService::itemOf)) }
    override fun append(refs: List<TrackRef>) { refs.forEach { p.addMediaItem(PlaybackService.itemOf(it)) } }
    override fun remove(i: Int) = p.removeMediaItem(i)
    override fun move(from: Int, to: Int) = p.moveMediaItem(from, to)
    override fun clear() { val i = p.currentMediaItemIndex; p.removeMediaItems(i + 1, p.mediaItemCount); if (i > 0) p.removeMediaItems(0, i) }
    override fun jump(i: Int) { p.seekTo(i, 0); p.play() }
    override fun seek(ms: Long) = p.seekTo(ms)
    override fun play() {
        Playing.note.value = null
        if (p.playbackState == Player.STATE_IDLE) p.prepare()
        p.play()
    }
    override fun pause() = p.pause()
    /** Pause stops a wait as well as sound; Play after a failure loads the track again, as Retry does. */
    override fun toggle() { if (p.playWhenReady && p.playbackState != Player.STATE_IDLE && p.playbackState != Player.STATE_ENDED) p.pause() else play() }
    override fun next() = p.seekToNext()
    override fun previous() = p.seekToPrevious()
    /** The player's |<< and >>|: to the next release in the queue, or back to the start of the one before. */
    override fun albumStep(delta: Int) {
        val all = (0 until p.mediaItemCount).map { PlaybackService.refOf(p.getMediaItemAt(it)) ?: TrackRef(0, "", 0, 0) }
        Tracks.albumStep(all, p.currentMediaItemIndex, delta)?.let { p.seekTo(it, 0) }
    }
    override fun retry() { Playing.note.value = null; p.prepare(); p.play() }
}

/**
 * 038 AC-12: the player the media session holds. A play from the lock screen, a headset or the car while this phone is a remote is [elsewhere]'s to do (Switch here), and goes no further.
 * Here and not in onPlayerCommandRequest, which is told play and pause as one command: a car's pause would have started the music.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class SessionPlayer(p: Player, private val elsewhere: () -> Boolean) : androidx.media3.common.ForwardingPlayer(p) {
    override fun play() { if (!elsewhere()) super.play() }
    override fun setPlayWhenReady(playWhenReady: Boolean) { if (!playWhenReady || !elsewhere()) super.setPlayWhenReady(playWhenReady) }
}
