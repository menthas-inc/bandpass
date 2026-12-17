package dev.bandpass.play

import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import java.lang.reflect.Proxy

/** A media3 [Player] that answers from a few fields and writes down the calls made on it: the queue's own calls and the transport's. */
class FakePlayer(var items: List<MediaItem> = emptyList(), var index: Int = 0) {
    val calls = mutableListOf<String>()
    var playWhenReady = false
    var state = Player.STATE_IDLE
    var isPlaying = false
    var title = ""
    var position = 0L
    var duration = 0L

    private fun ids(l: Any?) = (l as List<*>).map { (it as MediaItem).mediaId.substringAfterLast('/') }

    val player: Player = Proxy.newProxyInstance(Player::class.java.classLoader, arrayOf(Player::class.java)) { _, m, a ->
        when (m.name) {
            "getMediaItemCount" -> items.size
            "getMediaItemAt" -> items[a[0] as Int]
            "getCurrentMediaItem" -> items.getOrNull(index)
            "getCurrentMediaItemIndex" -> index
            "getPlayWhenReady" -> playWhenReady
            "getPlaybackState" -> state
            "isPlaying" -> isPlaying
            "getCurrentPosition" -> position
            "getDuration" -> duration
            "getPlaylistMetadata" -> MediaMetadata.Builder().setTitle(title).build()
            "setPlaylistMetadata" -> { title = (a[0] as MediaMetadata).title.toString(); calls += "title($title)"; null }
            "setMediaItems" -> { items = (a[0] as List<*>).map { it as MediaItem }; index = a[1] as Int; calls += "setMediaItems(${ids(a[0])},${a[1]},${a[2]})"; null }
            "addMediaItems" -> { calls += "addMediaItems(${a[0]},${ids(a[1])})"; null }
            "addMediaItem" -> { calls += "addMediaItem(${(a[0] as MediaItem).mediaId.substringAfterLast('/')})"; null }
            "removeMediaItem" -> { calls += "removeMediaItem(${a[0]})"; null }
            "removeMediaItems" -> { calls += "removeMediaItems(${a[0]},${a[1]})"; null }
            "moveMediaItem" -> { calls += "moveMediaItem(${a[0]},${a[1]})"; null }
            "seekTo" -> { calls += "seekTo(${a.joinToString(",")})"; null }
            "prepare", "play", "pause", "seekToNext", "seekToPrevious" -> { calls += m.name; null }
            else -> when (m.returnType) { Boolean::class.javaPrimitiveType -> false; Int::class.javaPrimitiveType -> 0; Long::class.javaPrimitiveType -> 0L; Float::class.javaPrimitiveType -> 0f; else -> null }
        }
    } as Player
}
