package dev.bandpass.play

import dev.bandpass.BuildConfig
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.source.LoadEventInfo
import androidx.media3.exoplayer.source.MediaLoadData
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import dev.bandpass.Bandpass
import dev.bandpass.MainActivity
import dev.bandpass.R
import dev.bandpass.bandcamp.Engine
import dev.bandpass.data.Heard
import dev.bandpass.data.Plays
import dev.bandpass.data.QueueRow
import dev.bandpass.data.Playlists
import dev.bandpass.session.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout

/**
 * Playback with the screen off, the notification, the lock screen and the car (impl-spec, Playback).
 * Items are bandpass:// URIs; the resolving data source turns each into a stream on ExoPlayer's loader thread.
 */
@OptIn(UnstableApi::class)
class PlaybackService : MediaLibraryService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var session: MediaLibrarySession? = null
    private val retried = mutableSetOf<String>()
    /** Tracks that failed one after another with none sounding between them (PlayRules.SKIPS_MAX). */
    private var skipped = 0
    private val current = MutableStateFlow<TrackRef?>(null)
    private var heardFor = -1L
    private var countedFor = -1L
    /** Seconds the current track has sounded: what its play is logged with (006 AC-30). */
    private var playedS = 0
    /** The current track's length in whole seconds, read while it is current: at a transition the player has moved on. */
    private var durationS: Int? = null
    private val playlists by lazy { Playlists(Bandpass.db(this)) }
    private val sources by lazy { LibrarySources(this) }
    private val library by lazy { Library(sources) }

    @kotlin.OptIn(ExperimentalCoroutinesApi::class)
    override fun onCreate() {
        super.onCreate()
        // Media3 logs a failed source with its URI, and a resolved stream is signed: release builds log nothing of it (AC-2).
        if (!BuildConfig.DEBUG) androidx.media3.common.util.Log.setLogLevel(androidx.media3.common.util.Log.LOG_LEVEL_OFF)
        val db = Bandpass.db(this)
        val resolver = Resolver(call = Bandpass.press(this), plays = { db.play().plays(it)?.count ?: 0 })
        val streams = ResolvingDataSource.Factory(DefaultHttpDataSource.Factory()) { spec ->
            val ref = TrackRef.parse(spec.uri) ?: return@Factory spec
            // The loader thread waits on the engine, which runs on the main thread; nothing here holds a main-thread lock.
            spec.withUri(Uri.parse(runBlocking { withTimeout(Engine.TIMEOUT_MS) { resolver.url(ref) } }))
        }
        val player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(streams))
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        player.addListener(object : Player.Listener {
            override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
                val ref = item?.let(::refOf)
                logListen(ended = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT)
                current.value = ref
                heardFor = -1
                playedS = 0
                durationS = null
                countedFor = -1
                Playing.note.value = null
                save(player)
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (!isPlaying) { save(player); return }
                skipped = 0
                // A play counts once its track sounds, not when the queue passes over it (S3: a paused queue skipped through every track).
                val ref = current.value ?: return
                if (countedFor == ref.trackId) return
                countedFor = ref.trackId
                scope.launch { db.play().putPlays(Plays(ref.trackId, (db.play().plays(ref.trackId)?.count ?: 0) + 1)) }
            }
            /** The last track of a queue ends with no transition after it. */
            override fun onPlaybackStateChanged(state: Int) { if (state == Player.STATE_ENDED) logListen(ended = true) }
            override fun onPlayerError(error: PlaybackException) {
                val id = player.currentMediaItem?.mediaId ?: return
                val causes = generateSequence(error as Throwable) { it.cause }.toList()
                val action = PlayRules.onError(causes, retried = id in retried, skipped = skipped)
                Log.i(TAG, "play error code=${error.errorCodeName} action=$action")
                when (action) {
                    PlayRules.OnError.Retry -> { retried += id; player.prepare() }
                    // Paused by Bandcamp's limit: stay on this track, paused; Retry or play starts it once the pause ends.
                    PlayRules.OnError.Hold -> { player.pause(); Playing.note.value = "Paused by Bandcamp's limit" }
                    // Three in a row failed: the queue stays here, paused, rather than asking Bandcamp for every track after it.
                    PlayRules.OnError.Stop -> { skipped = 0; player.pause(); Playing.note.value = "Couldn't play these tracks" }
                    PlayRules.OnError.Skip -> {
                        if (causes.none { it is PlayLimitReached }) skipped++
                        Playing.note.value = if (causes.any { it is PlayLimitReached }) "Play limit reached" else "Couldn't play this track"
                        if (player.hasNextMediaItem()) { player.seekToNextMediaItem(); player.prepare(); player.play() }
                    }
                }
            }
        })
        // Why sound stopped, in counts and class names only (AC-2): a stall with what was buffered, a failed load, a starved audio track.
        player.addAnalyticsListener(object : AnalyticsListener {
            override fun onPlaybackStateChanged(t: AnalyticsListener.EventTime, state: Int) {
                if (state == Player.STATE_BUFFERING && player.playWhenReady) Log.i(TAG, "stall ahead=${player.totalBufferedDuration}ms")
            }
            override fun onLoadError(t: AnalyticsListener.EventTime, load: LoadEventInfo, media: MediaLoadData, error: java.io.IOException, cancelled: Boolean) {
                Log.i(TAG, "load error ${error.javaClass.simpleName}")
            }
            override fun onAudioUnderrun(t: AnalyticsListener.EventTime, size: Int, sizeMs: Long, sinceFeedMs: Long) {
                Log.i(TAG, "underrun sinceFeed=${sinceFeedMs}ms")
            }
        })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        session = MediaLibrarySession.Builder(this, player, Callback()).setSessionActivity(open).build()
        dev.bandpass.work.Backfill.start(this)

        // Heard at three seconds sounded, with its release (AC-25): the same count the play is logged with, so a logged play has at least three.
        scope.launch {
            while (true) {
                delay(1_000)
                val ref = current.value ?: continue
                if (player.duration != C.TIME_UNSET) durationS = (player.duration / 1000).toInt()
                if (player.isPlaying) playedS++
                if (player.isPlaying && heardFor != ref.trackId && PlayRules.heard(playedS * 1_000L)) {
                    heardFor = ref.trackId
                    val at = System.currentTimeMillis()
                    db.play().heard(PlayRules.heardKeys(ref).map { Heard(it, at) })
                    // 006: what was just heard goes up now, screen on or off, so another device hides it (at most one sync a minute).
                    scope.launch { Bandpass.syncNow(this@PlaybackService) }
                }
            }
        }
        // The heart and the top three follow the playing track: two on the lock screen, four in the car (AC-30, AC-31).
        scope.launch {
            current.flatMapLatest { ref ->
                if (ref == null) flowOf(NowPlaying.buttons(this@PlaybackService, false, emptyList()))
                else combine(Bandpass.hearts(this@PlaybackService).state("t${ref.trackId}"), playlists.topThree(), playlists.holding(listOf(ref.trackId))) { h, top, held ->
                    NowPlaying.buttons(this@PlaybackService, h == Hearts.State.On || (h as? Hearts.State.Pending)?.on == true,
                        top.map { NowPlaying.Slot(it.id, it.name, (held[it.id] ?: 0) > 0) })
                }
            }.collect { session?.setMediaButtonPreferences(ImmutableList.copyOf(it)) }
        }
        // The car keeps the levels it has read until told they changed (the person, 2026-11-04).
        scope.launch {
            playlists.all().distinctUntilChanged().collect { lists -> Library.changed(lists).forEach { (id, n) -> session?.notifyChildrenChanged(id, n, null) } }
        }
    }

    /**
     * The play of the current track, written once when it is over. Ids and numbers only.
     * shortcut: a play still going when the service is destroyed is not logged; write it in onDestroy if the count is ever seen to be short.
     */
    private fun logListen(ended: Boolean) {
        val ref = current.value ?: return
        val row = PlayRules.listen(ref, heardFor == ref.trackId, playedS, ended, System.currentTimeMillis(), durationS) ?: return
        heardFor = -1; playedS = 0; durationS = null
        scope.launch {
            Bandpass.db(this@PlaybackService).play().run { listen(row); dropListens(row.at - LISTENS_KEPT_MS) }
            Bandpass.syncNow(this@PlaybackService)
        }
    }

    private fun save(player: Player) {
        val items = (0 until player.mediaItemCount).mapNotNull { refOf(player.getMediaItemAt(it)) }
        if (items.isEmpty()) return
        val q = SavedQueue(player.playlistMetadata.title?.toString() ?: "", items, player.currentMediaItemIndex, player.currentPosition)
        scope.launch { Bandpass.db(this@PlaybackService).play().putQueue(QueueRow(0, q.encode())) }
    }

    private inner class Callback : MediaLibrarySession.Callback {
        override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
            // Our app, the car and the system's media controls (impl-spec, Permissions; AC-31).
            if (!ControllerGate.admits(controller.packageName, packageName, controller.isTrusted)) return MediaSession.ConnectionResult.reject()
            // A trusted third party (any notification listener) may play and pause, but neither read the person's lists nor write to them.
            val commands = (if (ControllerGate.mayBrowse(controller.packageName, packageName)) MediaSession.ConnectionResult.DEFAULT_SESSION_AND_LIBRARY_COMMANDS
                else MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS).buildUpon()
            if (ControllerGate.mayAct(controller.packageName, packageName)) NowPlaying.commands().forEach(commands::add)
            return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailableSessionCommands(commands.build()).build()
        }

        override fun onAddMediaItems(session: MediaSession, controller: MediaSession.ControllerInfo, items: MutableList<MediaItem>): ListenableFuture<MutableList<MediaItem>> =
            Futures.immediateFuture(accept(items).toMutableList())

        override fun onSetMediaItems(session: MediaSession, controller: MediaSession.ControllerInfo, items: MutableList<MediaItem>, startIndex: Int, startPositionMs: Long): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            scope.future {
                fun refuse(message: String): Nothing {
                    session.sendError(controller, SessionError(SessionError.ERROR_SESSION_AUTHENTICATION_EXPIRED.takeIf { message.startsWith("Log in") } ?: SessionError.ERROR_NOT_SUPPORTED, message))
                    throw IllegalStateException(message)
                }
                val asGiven = MediaSession.MediaItemsWithStartPosition(accept(items), startIndex, startPositionMs)
                when (val d = CarPlay.decide(Session.current.value == Session.State.Lapsed, ControllerGate.mayBrowse(controller.packageName, packageName), items)) {
                    CarPlay.Refuse -> refuse("Log in on your phone")
                    // "Play" alone resumes the stored queue; with nothing played yet there is none to resume.
                    CarPlay.Resume -> resumption() ?: refuse("Nothing to resume yet")
                    // "Play …": the best match (AC-31).
                    is CarPlay.Search -> library.search(d.query).takeIf { it.isNotEmpty() }?.let { MediaSession.MediaItemsWithStartPosition(accept(it), 0, C.TIME_UNSET) }
                        ?: refuse("No match for that")
                    // A press in the car's tree: its level from that track, with the words.
                    is CarPlay.Expand -> library.queueFor(d.mediaId)?.let { (queue, at) ->
                        player().playlistMetadata = MediaMetadata.Builder().setTitle(library.sourceOf(d.mediaId)).build()
                        MediaSession.MediaItemsWithStartPosition(accept(queue), at, C.TIME_UNSET)
                    } ?: asGiven
                    CarPlay.AsGiven -> asGiven
                }
            }

        override fun onCustomCommand(session: MediaSession, controller: MediaSession.ControllerInfo, command: SessionCommand, args: Bundle): ListenableFuture<SessionResult> =
            scope.future {
                val ref = current.value
                if (ref == null || !ControllerGate.mayAct(controller.packageName, packageName)) return@future SessionResult(SessionError.ERROR_BAD_VALUE)
                val slot = NowPlaying.slotOf(command.customAction)
                when {
                    command.customAction == HEART ->
                        Bandpass.hearts(this@PlaybackService).toggle(Bandpass.press(this@PlaybackService), Hearts.Item("t${ref.trackId}", "t", ref.trackId, ref.bandId))
                    // Playlist 1 to 3 add the playing track, or take it out again when it is there (AC-27).
                    slot != null -> playlists.topThree().first().getOrNull(slot)?.let { playlists.toggle(it.id, listOf(ref)) }
                        ?: return@future SessionResult(SessionError.ERROR_BAD_VALUE)
                    else -> return@future SessionResult(SessionError.ERROR_BAD_VALUE)
                }
                SessionResult(SessionResult.RESULT_SUCCESS)
            }

        override fun onPlaybackResumption(session: MediaSession, controller: MediaSession.ControllerInfo, isForPlayback: Boolean): ListenableFuture<MediaSession.MediaItemsWithStartPosition> =
            scope.future { resumption() ?: error("no queue") }

        override fun onGetLibraryRoot(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, params: LibraryParams?): ListenableFuture<LibraryResult<MediaItem>> =
            Futures.immediateFuture(LibraryResult.ofItem(MediaItem.Builder().setMediaId(Library.ROOT).setMediaMetadata(MediaMetadata.Builder().setIsBrowsable(true).setIsPlayable(false).build()).build(), params))

        // AC-3 [C]: with the session lapsed the car says so and makes no call; a release that could not be read says so too.
        override fun onGetChildren(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, parentId: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            scope.future {
                lapsedError<ImmutableList<MediaItem>>(params)?.let { return@future it }
                // Owned and Wishlist are read when the car opens them; the tab says "Reading…" and fills when the read lands.
                if (sources.begin(parentId)) scope.launch { sources.read(parentId); session.notifyChildrenChanged(parentId, Int.MAX_VALUE, null) }
                library.childrenOrNull(parentId, page, pageSize)?.let { LibraryResult.ofItemList(it, params) }
                    ?: libraryError(SessionError(SessionError.ERROR_IO, "Couldn't open this right now"), params)
            }

        override fun onSearch(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, params: LibraryParams?): ListenableFuture<LibraryResult<Void>> =
            scope.future {
                lapsedError<Void>(params) ?: run {
                    session.notifySearchResultChanged(browser, query, library.search(query).size, params)
                    LibraryResult.ofVoid()
                }
            }

        override fun onGetSearchResult(session: MediaLibrarySession, browser: MediaSession.ControllerInfo, query: String, page: Int, pageSize: Int, params: LibraryParams?): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            scope.future { lapsedError<ImmutableList<MediaItem>>(params) ?: LibraryResult.ofItemList(library.search(query).drop((page.toLong() * pageSize).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()).take(pageSize), params) }
    }

    private suspend fun resumption(): MediaSession.MediaItemsWithStartPosition? {
        val q = Bandpass.db(this).play().queue()?.state?.let(SavedQueue::decode) ?: return null
        return MediaSession.MediaItemsWithStartPosition(q.items.map(::itemOf), q.index, q.positionMs)
    }

    private fun player() = session!!.player

    private fun <T : Any> lapsedError(params: MediaLibraryService.LibraryParams?): LibraryResult<T>? =
        if (Session.current.value == Session.State.Lapsed) libraryError(SessionError(SessionError.ERROR_SESSION_AUTHENTICATION_EXPIRED, "Log in on your phone"), params) else null

    private fun <T : Any> libraryError(e: SessionError, params: MediaLibraryService.LibraryParams?): LibraryResult<T> =
        if (params != null) LibraryResult.ofError<T>(e, params) else LibraryResult.ofError<T>(e)

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onDestroy() {
        session?.run { player.release(); release() }
        session = null
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val LISTENS_KEPT_MS = 90 * 86_400_000L
        const val HEART = "dev.bandpass.HEART"
        private const val TAG = "Bandpass"

        /** A track as a media item: ids in the URI, words in the metadata, the cover from Bandcamp's image host. */
        fun itemOf(ref: TrackRef): MediaItem = MediaItem.Builder()
            .setMediaId(ref.uri).setUri(ref.uri)
            .setMediaMetadata(MediaMetadata.Builder().setTitle(ref.title).setArtist(ref.artist).setAlbumTitle(ref.album)
                .setArtworkUri(TrackRef.artUrl(ref.artId)?.let(Uri::parse)).setExtras(Bundle().apply { putLong("artId", ref.artId); putBoolean("lead", ref.lead); putLong("albumId", ref.albumId); putBoolean("queued", ref.queued); putString("origin", ref.origin) })
                .setIsPlayable(true).setIsBrowsable(false).build())
            .build()

        /** Only bandpass:// tracks may be queued; anything else would make the player fetch an arbitrary URL. */
        fun accept(items: List<MediaItem>): List<MediaItem> = items.filter { TrackRef.parse(Uri.parse(it.mediaId)) != null }.map { it.buildUpon().setUri(it.mediaId).build() }

        fun refOf(item: MediaItem): TrackRef? = TrackRef.parse(Uri.parse(item.mediaId))?.copy(
            title = item.mediaMetadata.title?.toString() ?: "", artist = item.mediaMetadata.artist?.toString() ?: "",
            album = item.mediaMetadata.albumTitle?.toString() ?: "", artId = item.mediaMetadata.extras?.getLong("artId") ?: 0,
            lead = item.mediaMetadata.extras?.getBoolean("lead") ?: false, albumId = item.mediaMetadata.extras?.getLong("albumId") ?: 0,
            queued = item.mediaMetadata.extras?.getBoolean("queued") ?: false, origin = item.mediaMetadata.extras?.getString("origin").orEmpty(),
        )
    }
}

/** What the player says that the screens draw: a failed or skipped track (AC-23, AC-24). */
object Playing {
    val note = MutableStateFlow<String?>(null)
}
