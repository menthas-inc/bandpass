package dev.bandpass

import android.content.Context
import dev.bandpass.bandcamp.Call
import dev.bandpass.bandcamp.Engine
import dev.bandpass.bandcamp.Pace
import dev.bandpass.bandcamp.Pacer
import dev.bandpass.data.Db
import dev.bandpass.data.RoomPacingStore
import dev.bandpass.data.Settings
import dev.bandpass.play.Hearts
import dev.bandpass.session.Session
import dev.bandpass.sync.HeardPort
import dev.bandpass.sync.HeardSync
import dev.bandpass.sync.HttpServer

/** The app's one graph: the database, the engine and the pacer every Bandcamp call goes through (AC-32). */
object Bandpass {
    /** Work that outlives a screen: the backfill. */
    val scope = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Default)
    @Volatile private var pacer: Pacer? = null
    @Volatile private var hearts: Hearts? = null
    @Volatile private var sync: HeardSync? = null
    @Volatile private var negatives: dev.bandpass.data.Negatives? = null
    @Volatile private var taste: dev.bandpass.feed.TasteScores? = null
    @Volatile private var sceneCuts: dev.bandpass.feed.TasteScores? = null
    @Volatile private var picks: dev.bandpass.feed.PickBook? = null
    @Volatile private var fanPicks: dev.bandpass.data.FanPicks? = null
    @Volatile private var sceneNames: dev.bandpass.data.KeptAnswer? = null
    @Volatile private var sceneMine: dev.bandpass.data.KeptAnswer? = null

    fun db(context: Context) = Db.get(context)
    fun settings(context: Context) = Settings(context.applicationContext)

    fun pacer(context: Context): Pacer = pacer ?: synchronized(this) {
        pacer ?: Engine.get(context).let { engine ->
            Pacer(caller = engine, store = RoomPacingStore(db(context).pacing()), reload = { engine.reload() })
        }.also { pacer = it }
    }

    /** 021: Not for me, one store for the screens and the sync. */
    fun negatives(context: Context): dev.bandpass.data.Negatives = negatives ?: synchronized(this) {
        negatives ?: dev.bandpass.data.Negatives(db(context), settings(context).negativesFan).also { negatives = it }
    }

    /** 030: the night's fans to follow, kept in a file beside the database. */
    fun fanPicks(context: Context): dev.bandpass.data.FanPicks = fanPicks ?: synchronized(this) {
        fanPicks ?: dev.bandpass.data.FanPicks(java.io.File(context.applicationContext.filesDir, "fans.json")).also { fanPicks = it }
    }

    /** 034: Radio's names and the fan's own radios as the server last sent them. */
    fun sceneNames(context: Context) = sceneNames ?: synchronized(this) { sceneNames ?: dev.bandpass.data.KeptAnswer(java.io.File(context.applicationContext.filesDir, "scene-names.txt")).also { sceneNames = it } }
    fun sceneMine(context: Context) = sceneMine ?: synchronized(this) { sceneMine ?: dev.bandpass.data.KeptAnswer(java.io.File(context.applicationContext.filesDir, "scene-mine.txt")).also { sceneMine = it } }

    fun hearts(context: Context): Hearts = hearts ?: synchronized(this) {
        hearts ?: Hearts(db(context)) { call -> dev.bandpass.session.Who.fanId(call) }.also { hearts = it }
    }

    /**
     * 006: the heard record, the playlists and the plays synced with the Bandpass server. The server's address is the build's (`bandpass.server` in
     * local.properties, https only); without one this does nothing and sends nothing.
     */
    fun sync(context: Context): HeardSync = sync ?: synchronized(this) {
        sync ?: context.applicationContext.let { app ->
            HeardSync(
                BuildConfig.SYNC_SERVER.takeIf { serverAllowed(it, BuildConfig.DEBUG) }?.let { HttpServer(it.trimEnd('/')) },
                settings(app).syncStore,
                object : HeardPort {
                    override suspend fun since(afterMs: Long) = db(app).play().heardSince(afterMs)
                    override suspend fun add(rows: List<dev.bandpass.data.Heard>) = db(app).play().heard(rows)
                },
                dev.bandpass.data.Playlists(db(app)),
                { after -> db(app).play().listensSince(after) },
                negatives = negatives(app),
                recs = object : dev.bandpass.sync.RecPort {
                    override suspend fun replace(rows: List<dev.bandpass.data.RecRow>) = db(app).recs().replace(rows)
                    override suspend fun fans(list: List<dev.bandpass.sync.FanPick>) = fanPicks(app).replace(list)
                },
                actions = object : dev.bandpass.sync.Outbox<dev.bandpass.data.QueuedAction> {
                    override suspend fun waiting() = db(app).play().actions()
                    override suspend fun sent(rows: List<dev.bandpass.data.QueuedAction>) = db(app).play().dropActions(rows)
                },
                misfits = object : dev.bandpass.sync.Outbox<dev.bandpass.data.QueuedMisfit> {
                    override suspend fun waiting() = db(app).play().misfits()
                    override suspend fun sent(rows: List<dev.bandpass.data.QueuedMisfit>) = db(app).play().dropMisfits(rows)
                },
            )
        }.also { sync = it }
    }
    /** 026: the fan's taste scores, asked of the server through the sync's own standing and held in memory for as long as the app runs. */
    fun taste(context: Context): dev.bandpass.feed.TasteScores = taste ?: synchronized(this) {
        taste ?: context.applicationContext.let { app -> dev.bandpass.feed.TasteScores { keys -> sync(app).taste(keys) } }.also { taste = it }
    }

    /** 038: this device among the fan's others; one a process, on the main thread as the player is. */
    @Volatile private var link: dev.bandpass.play.RemoteLink? = null
    fun link(context: Context): dev.bandpass.play.RemoteLink = link ?: synchronized(this) {
        link ?: dev.bandpass.play.RemoteLink(dev.bandpass.play.HandlerTimers, android.os.SystemClock::elapsedRealtime,
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.Main)).also { link = it }
    }
    /** 038: the three routes of this device. The token is read at each call; its id is its own, its name the kind the system gives (AC-4). Null with no server in this build. */
    fun remote(context: Context): dev.bandpass.sync.RemoteTransport? = BuildConfig.SYNC_SERVER.takeIf { serverAllowed(it, BuildConfig.DEBUG) }?.let { base ->
        val store = settings(context)
        dev.bandpass.sync.HttpRemote(base, { store.syncStore.token() }, { store.deviceId() }, dev.bandpass.sync.RemoteWire.kind(android.os.Build.MODEL))
    }

    /** 036: https only; a debug build also takes plain http to the emulator's host or localhost, the two the debug network config lets through. */
    fun serverAllowed(url: String, debug: Boolean) = url.startsWith("https://") || (debug && Regex("http://(10\\.0\\.2\\.2|localhost)(:\\d{1,5})?(/.*)?").matches(url))

    /** 036: the picks of the lists' albums, asked of the server as a list is drawn and held in memory. */
    fun picks(context: Context): dev.bandpass.feed.PickBook = picks ?: synchronized(this) {
        picks ?: context.applicationContext.let { app -> dev.bandpass.feed.PickBook { ask, keys -> sync(app).picks(ask, keys) } }.also { picks = it }
    }

    /** 033: each list's scene cuts, asked of `POST /scenes/album` with the taste's standing, held in memory as the taste scores are. */
    fun sceneCuts(context: Context): dev.bandpass.feed.TasteScores = sceneCuts ?: synchronized(this) {
        sceneCuts ?: context.applicationContext.let { app -> dev.bandpass.feed.TasteScores { keys -> sync(app).sceneAlbum(keys) } }.also { sceneCuts = it }
    }

    /** One sync from a trigger (the app's open, the refresh job). A failure is the admin screen's line and the next trigger's to retry; a cancellation is passed on. */
    suspend fun syncNow(context: Context) {
        try { sync(context).run(fan()) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { /* next time */ }
    }
    /** The fan logged in to Bandcamp on this phone, when the app knows. */
    fun fan(): Long? = (Session.current.value as? Session.State.In)?.fanId

    /** Work the person did not press: two seconds apart. */
    fun background(context: Context): Call = { pacer(context).call(it, Pace.Background) }
    /** The person's own press: one second apart. */
    fun press(context: Context): Call = { pacer(context).call(it, Pace.Press) }

}
