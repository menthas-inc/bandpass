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
    private val tally = Tally()
    private val link by lazy { Bandpass.link(this) }
    /** Stopped for want of a connection: the queue starts again when the network is back. */
    private var waiting = false
    /** The pause [hold] made, not yet seen by onPlayWhenReadyChanged. */
    private var ownPause = false
    private var slowLine: kotlinx.coroutines.Job? = null
    private val playlists by lazy { Playlists(Bandpass.db(this)) }
    private val sources by lazy { LibrarySources(this) }
    private val library by lazy { Library(sources) }

    @kotlin.OptIn(ExperimentalCoroutinesApi::class)
    override fun onCreate() {
        super.onCreate()
        // Media3 logs a failed source with its URI, and a resolved stream is signed: release builds log nothing of it (AC-2).
        if (!BuildConfig.DEBUG) androidx.media3.common.util.Log.setLogLevel(androidx.media3.common.util.Log.LOG_LEVEL_OFF)
        val db = Bandpass.db(this)
        dev.bandpass.Net.watch(this)
        // The release read to play a track is the album page's too, so the playing and the next tracks' albums open with no connection.
        val resolver = Resolver(call = Bandpass.press(this),
            owned = { ref -> ownedPurchase(db, ref) }, background = scope,
            keep = { db.cache().putRelease(dev.bandpass.data.ReleaseRow(it.key, kotlinx.serialization.json.Json.encodeToString(dev.bandpass.bandcamp.Release.serializer(), it), System.currentTimeMillis())) })
        // Spec 036: what really plays is the pick, the featured track or the first that streams: the item, the notification, the heard mark, the saved queue and the listen row follow it.
        resolver.served = { ref, s, title -> scope.launch { adopt(ref, s, title) } }
        val streams = ResolvingDataSource.Factory(DefaultHttpDataSource.Factory()) { spec ->
            val ref = TrackRef.parse(spec.uri) ?: return@Factory spec
            // The loader thread waits on the engine, which runs on the main thread; nothing here holds a main-thread lock.
            val url = try { runBlocking { withTimeout(Engine.TIMEOUT_MS) { resolver.url(ref) } } } catch (e: kotlinx.coroutines.TimeoutCancellationException) { throw Offline() }
            spec.withUri(Uri.parse(url))
        }
        val player = ExoPlayer.Builder(this)
            // Offline, a failed load is not tried again three more times (each up to the engine's 15 s): it fails now, waits
            // for the network and plays when it is back (on the Pixel, 2026-12-14: 35 s of a bare ring before "No connection").
            .setMediaSourceFactory(DefaultMediaSourceFactory(streams).setLoadErrorHandlingPolicy(object : androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy() {
                override fun getRetryDelayMsFor(info: androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy.LoadErrorInfo) =
                    if (dev.bandpass.Net.online.value) super.getRetryDelayMsFor(info) else androidx.media3.common.C.TIME_UNSET
            }))
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            // Ten minutes read ahead, not fifty seconds: the playing track whole and the next one or two begun, so a gap in the
            // signal (the subway, 2026-12-13) plays on from what is held. MP3 V0 is about 1.8 MB a minute, 128 was one; the
            // default 12.5 MB cap would stop at about seven minutes of V0, so time decides, not bytes.
            .setLoadControl(androidx.media3.exoplayer.DefaultLoadControl.Builder().setBufferDurationsMs(AHEAD_MS, AHEAD_MS,
                androidx.media3.exoplayer.DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_MS, androidx.media3.exoplayer.DefaultLoadControl.DEFAULT_BUFFER_FOR_PLAYBACK_AFTER_REBUFFER_MS).setPrioritizeTimeOverSizeThresholds(true).build())
            .build()
        forgetItem = { item -> TrackRef.parse(Uri.parse(item.mediaId))?.let(resolver::forget) }
        var leaving: MediaItem? = null
        player.addListener(object : Player.Listener {
            override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
                leaving?.let(forgetItem)                      // that play is over: its album opened again later is chosen afresh (spec 036)
                leaving = item
                val ref = item?.let(::refOf)
                logListen(ended = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT)
                current.value = ref
                tally.transition(ref?.trackId)
                Playing.note.value = null
                save(player)
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (!isPlaying) { save(player); return }
                skipped = 0
                waiting = false
            }
            // A pause by the person ends a wait: nothing starts again behind their back. The service's own pause, from inside
            // onPlayerError, arrives here after the handler set the wait (Media3 defers nested events), so it is passed over once.
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                slowWatch(player)
                // 038: only the person starts sound for the link; audio focus lost and returned, a headset unplugged and a track ending are not them.
                if (startsByPerson(playWhenReady, reason)) link.started()
                if (playWhenReady) return
                if (ownPause) ownPause = false else waiting = false
            }
            /** One change of the real player, for the link to post once. */
            override fun onEvents(p: Player, events: Player.Events) { link.changed() }
            /** The last track of a queue ends with no transition after it. */
            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) logListen(ended = true)
                slowWatch(player)
            }
            override fun onPlayerError(error: PlaybackException) {
                val id = player.currentMediaItem?.mediaId ?: return
                val causes = generateSequence(error as Throwable) { it.cause }.toList()
                val network = error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED || error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT
                val action = PlayRules.onError(causes, retried = id in retried, skipped = skipped, network = network)
                Log.i(TAG, "play error code=${error.errorCodeName} action=$action")
                when (action) {
                    PlayRules.OnError.Retry -> { retried += id; player.prepare() }
                    // Calls paused: stay on this track, say who paused them and until when, and start again when the pause ends (the audit, 2026-12-14).
                    PlayRules.OnError.Hold -> {
                        val p = causes.firstNotNullOf { it as? CallsPaused }
                        hold(player)
                        Playing.note.value = if (p.until > 0) dev.bandpass.ui.statusText(dev.bandpass.ui.Status.Paused(p.until, p.why), "") else "Paused by Bandcamp's limit"
                        if (p.until > 0) again(player, p.until - System.currentTimeMillis())
                    }
                    // No connection: stay on this track and start it again once the network is back, rather than skip through the queue;
                    // a connection that is up but too slow is tried again in a little while.
                    PlayRules.OnError.Wait -> {
                        hold(player)
                        val up = dev.bandpass.Net.online.value
                        Playing.note.value = if (up) "The connection is too slow. Trying again shortly" else "No connection. Plays again when it's back"
                        if (up) again(player, SLOW_AGAIN_MS)
                    }
                    // Three in a row failed: the queue stays here, paused, rather than asking Bandcamp for every track after it.
                    PlayRules.OnError.Stop -> { skipped = 0; player.pause(); Playing.note.value = "Couldn't play these tracks" }
                    PlayRules.OnError.Skip -> {
                        skipped++
                        Playing.note.value = "Couldn't play this track"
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
        val asked = SessionPlayer(player) { session?.let { s -> s.controllerForCurrentRequest?.let { !ours(s, it) && link.playByOther() } } ?: false }
        session = MediaLibrarySession.Builder(this, asked, Callback()).setSessionActivity(open).build()
        // 038: the real player is the link's; the service holds the link while this phone is the player, the activity while it is in front.
        link.local = ServiceLocal(player, tally)
        val settings = Bandpass.settings(this)
        scope.launch {
            combine(settings.devices, settings.sync, link.role) { on, sync, role -> on && sync != null && role == RemoteLink.Role.Player }
                .distinctUntilChanged().collect { link.hold("service", it) { Bandpass.remote(this@PlaybackService) } }
        }
        // Loading slowly, No connection: the line changes with no word from the player.
        scope.launch { Playing.note.collect { link.changed() } }
        dev.bandpass.work.Backfill.start(this)
        scope.launch {
            dev.bandpass.Net.online.collect { up -> if (up && waiting) { waiting = false; Playing.note.value = null; link.again { player.prepare(); player.play() } } }
        }

        // Heard at three seconds sounded, with its release (AC-25): the same count the play is logged with, so a logged play has at least three.
        scope.launch {
            while (true) {
                delay(1_000)
                val ref = current.value ?: continue
                if (player.duration != C.TIME_UNSET) tally.durationS = (player.duration / 1000).toInt()
                if (player.isPlaying) tally.playedS++
                // Spec 037 AC-4: a guest's track leaves no heard mark, and with none no listen row (logListen needs it).
                if (player.isPlaying && tally.heardFor != ref.trackId && PlayRules.heard(tally.playedS * 1_000L) && PlayRules.records(ref, Session.current.value is Session.State.In)) {
                    tally.heardFor = ref.trackId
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
                else combine(Bandpass.hearts(this@PlaybackService).state("t${ref.trackId}"), playlists.topThree(), playlists.holding(listOf(ref.trackId)), Session.current) { h, top, held, session ->
                    NowPlaying.buttonsFor(this@PlaybackService, ref, session is Session.State.In, h == Hearts.State.On || (h as? Hearts.State.Pending)?.on == true,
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
        val row = PlayRules.listen(ref, tally.heardFor == ref.trackId, tally.playedS, ended, System.currentTimeMillis(), tally.durationS) ?: return
        tally.heardFor = -1; tally.playedS = 0; tally.durationS = null
        scope.launch {
            Bandpass.db(this@PlaybackService).play().run { listen(row); dropListens(row.at - LISTENS_KEPT_MS) }
            Bandpass.syncNow(this@PlaybackService)
        }
    }

    /**
     * Waiting on the network for a while says so, and the line goes when sound comes back. Armed by both the state and the
     * press: a press on a track already buffering changes only playWhenReady (on the Pixel, 2026-12-14).
     */
    private fun slowWatch(player: Player) {
        slowLine?.cancel()
        if (player.playbackState == Player.STATE_BUFFERING && player.playWhenReady)
            slowLine = scope.launch { delay(SLOW_MS); Playing.note.value = if (dev.bandpass.Net.online.value) SLOW else NO_NET_YET }
        else if (Playing.note.value in LOADING) Playing.note.value = null
    }

    /** Pauses on the track and waits: for the network, the end of a pause or a later try. */
    private fun hold(player: Player) {
        if (player.playWhenReady) ownPause = true
        player.pause(); waiting = true
    }

    /** Starts the held track again after [afterMs], unless it started meanwhile or the person moved on. */
    private fun again(player: Player, afterMs: Long) {
        val id = player.currentMediaItem?.mediaId
        scope.launch {
            delay(afterMs.coerceAtLeast(0))
            if (waiting && player.currentMediaItem?.mediaId == id) { waiting = false; Playing.note.value = null; link.again { player.prepare(); player.play() } }
        }
    }

    /** Spec 036: the item keeps its address and takes the served track's words, so no reload; the playing one is the current track from here on. */
    private var forgetItem: (MediaItem) -> Unit = {}

    private fun adopt(ref: TrackRef, s: dev.bandpass.feed.Picks.Served, title: String) {
        val p = session?.player ?: return
        val i = dev.bandpass.feed.Picks.adoptAt((0 until p.mediaItemCount).map { p.getMediaItemAt(it).mediaId }, p.currentMediaItemIndex, ref.uri) ?: return
        val old = p.getMediaItemAt(i)
        val x = old.mediaMetadata.extras
        if (x?.getLong("played", 0) == s.id && x.getString("how") == s.how) return
        val md = adoptedMetadata(old.mediaMetadata, s, title)
        p.replaceMediaItem(i, old.buildUpon().setMediaMetadata(md).build())
        if (i == p.currentMediaItemIndex) current.value = refOf(p.getMediaItemAt(i))
        save(p)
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
                items.forEach(forgetItem)                         // a new play: the choice and the limit apply again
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
                }.also { if (!ours(session, controller)) link.startedElsewhere() }      // 038: a list picked in the car or by voice plays here and claims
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
            scope.future { if (isForPlayback && link.playByOther()) error("this phone is a remote: the music goes on from here instead"); resumption() ?: error("no queue") }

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

    /** This app's own screen (not the notification, which is the phone's own controls). */
    private fun ours(session: MediaSession, controller: MediaSession.ControllerInfo) = controller.packageName == packageName && !session.isMediaNotificationController(controller)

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
        link.hold("service", false) { null }
        link.local = NoLocal
        session?.run { player.release(); release() }
        session = null
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        /** The purchase to ask [ref]'s MP3 V0 streams of: its row in the owned list (release, else the track alone, else its album), or null for a guest, a track not owned, or an owned list never read. */
        internal suspend fun ownedPurchase(db: dev.bandpass.data.Db, ref: TrackRef): dev.bandpass.bandcamp.Owned? {
            val fan = Bandpass.fan()?.takeIf { !ref.guest } ?: return null
            val dao = db.collection()
            val row = dao.one("owned", ref.releaseKey) ?: dao.one("owned", "t${ref.trackId}") ?: ref.albumId.takeIf { it > 0 }?.let { dao.one("owned", "a$it") } ?: return null
            if (row.added <= 0) return null
            return dev.bandpass.bandcamp.Owned(fan, row.key, row.added, dao.boughtAt("owned", row.added), db.cache().release(ref.releaseKey) != null)
        }
        private const val LISTENS_KEPT_MS = 90 * 86_400_000L
        private const val AHEAD_MS = 10 * 60_000
        private const val SLOW_MS = 5_000L
        private const val SLOW_AGAIN_MS = 15_000L
        const val SLOW = "Slow connection. Loading…"
        const val NO_NET_YET = "No connection. Still trying…"
        /** The notes said while a press still waits for sound: the ring stays under them. */
        val LOADING = setOf(SLOW, NO_NET_YET)
        const val HEART = "dev.bandpass.HEART"
        private const val TAG = "Bandpass"

        /** A track as a media item: ids in the URI, words in the metadata, the cover from Bandcamp's image host. */
        fun itemOf(ref: TrackRef): MediaItem = MediaItem.Builder()
            .setMediaId(ref.uri).setUri(ref.uri)
            .setMediaMetadata(MediaMetadata.Builder().setTitle(ref.title).setArtist(ref.artist).setAlbumTitle(ref.album)
                .setArtworkUri(TrackRef.artUrl(ref.artId)?.let(Uri::parse)).setExtras(Bundle().apply { putLong("artId", ref.artId); putBoolean("lead", ref.lead); putLong("albumId", ref.albumId); putBoolean("queued", ref.queued); putString("origin", ref.origin); putString("how", ref.how); putBoolean("guest", ref.guest); putLong("scene", ref.scene); putString("sceneName", ref.sceneName) })
                .setIsPlayable(true).setIsBrowsable(false).build())
            .build()

        /** Only bandpass:// tracks may be queued; anything else would make the player fetch an arbitrary URL. */
        fun adoptedMetadata(old: MediaMetadata, s: dev.bandpass.feed.Picks.Served, title: String): MediaMetadata = old.buildUpon().apply {
            if (title.isNotEmpty()) {
                // A list's lead names the album as its title: it stays, as the album, once.
                if (old.extras?.getBoolean("lead") == true && old.albumTitle.isNullOrEmpty() && !old.title.isNullOrEmpty()) setAlbumTitle(old.title)
                setTitle(title)
            }
            setExtras(Bundle(old.extras ?: Bundle()).apply { putLong("played", s.id); putString("how", s.how) })
        }.build()

        fun accept(items: List<MediaItem>): List<MediaItem> = items.filter { TrackRef.parse(Uri.parse(it.mediaId)) != null }.map { it.buildUpon().setUri(it.mediaId).build() }

        fun refOf(item: MediaItem): TrackRef? = TrackRef.parse(Uri.parse(item.mediaId))?.let { r -> item.mediaMetadata.extras?.getLong("played", 0)?.takeIf { it > 0 }?.let { r.copy(trackId = it, pick = 0) } ?: r }?.copy(
            how = item.mediaMetadata.extras?.getString("how").orEmpty(),
            title = item.mediaMetadata.title?.toString() ?: "", artist = item.mediaMetadata.artist?.toString() ?: "",
            album = item.mediaMetadata.albumTitle?.toString() ?: "", artId = item.mediaMetadata.extras?.getLong("artId") ?: 0,
            lead = item.mediaMetadata.extras?.getBoolean("lead") ?: false, albumId = item.mediaMetadata.extras?.getLong("albumId") ?: 0,
            queued = item.mediaMetadata.extras?.getBoolean("queued") ?: false, guest = item.mediaMetadata.extras?.getBoolean("guest") ?: false, origin = item.mediaMetadata.extras?.getString("origin").orEmpty(),
            scene = item.mediaMetadata.extras?.getLong("scene", -1) ?: -1, sceneName = item.mediaMetadata.extras?.getString("sceneName").orEmpty(),
        )
    }
}

/** What the player says that the screens draw: a failed or skipped track (AC-23, AC-24). */
object Playing {
    val note = MutableStateFlow<String?>(null)
}
