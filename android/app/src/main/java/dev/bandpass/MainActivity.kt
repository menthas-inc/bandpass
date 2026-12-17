package dev.bandpass

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import android.webkit.WebStorage
import androidx.compose.ui.input.pointer.pointerInput
import dev.bandpass.bandcamp.Engine
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import dev.bandpass.ui.Notices
import dev.bandpass.ui.WithShare
import dev.bandpass.ui.brief
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import dev.bandpass.ui.ListSelectionSaver
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import dev.bandpass.BuildConfig
import dev.bandpass.bandcamp.Failure
import dev.bandpass.bandcamp.Got
import dev.bandpass.bandcamp.Release
import dev.bandpass.bandcamp.Releases
import dev.bandpass.data.FeedItem
import dev.bandpass.data.FeedStore
import dev.bandpass.bandcamp.Search
import dev.bandpass.feed.SearchQuery
import dev.bandpass.ui.SearchScreen
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.data.BandRead
import dev.bandpass.data.BandRow
import dev.bandpass.data.BandStore
import dev.bandpass.data.FollowOrder
import dev.bandpass.data.FollowingStore
import dev.bandpass.ui.BandItem
import dev.bandpass.ui.BandScreen
import dev.bandpass.ui.BandState
import dev.bandpass.ui.FollowingScreen
import dev.bandpass.ui.FollowingState
import dev.bandpass.bandcamp.Collections
import dev.bandpass.data.CollectionStore
import dev.bandpass.data.SlowOrder
import dev.bandpass.feed.Kinds
import dev.bandpass.feed.Known
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.ListRanking
import dev.bandpass.feed.ListSelection
import dev.bandpass.ui.CollectionScreen
import dev.bandpass.ui.CollectionState
import dev.bandpass.ui.CollectionTab
import dev.bandpass.ui.Reading
import dev.bandpass.data.RefreshResult
import dev.bandpass.feed.Facts
import dev.bandpass.feed.Order
import dev.bandpass.feed.Range
import dev.bandpass.feed.Selection
import dev.bandpass.ui.Walk
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.withContext
import dev.bandpass.data.Prefs
import dev.bandpass.data.ReleaseRow
import dev.bandpass.play.Hearts
import dev.bandpass.play.PlaybackService
import dev.bandpass.play.PlayerControls
import dev.bandpass.play.RemoteLink
import dev.bandpass.play.SessionControls
import dev.bandpass.play.Playing
import dev.bandpass.play.TrackRef
import dev.bandpass.play.Tracks
import dev.bandpass.data.Playlists
import dev.bandpass.data.PlaylistSummary
import dev.bandpass.ui.PlayerSlot
import dev.bandpass.ui.PlaylistScreen
import dev.bandpass.ui.PlaylistSheet
import dev.bandpass.ui.PlaylistsScreen
import androidx.compose.material3.SnackbarDuration
import java.io.IOException
import dev.bandpass.session.LoginActivity
import dev.bandpass.session.LoginRules
import dev.bandpass.session.Session
import dev.bandpass.session.Who
import dev.bandpass.ui.AdminScreen
import dev.bandpass.ui.AdminState
import dev.bandpass.ui.AlbumScreen
import dev.bandpass.ui.AlbumState
import dev.bandpass.ui.FeedEntry
import dev.bandpass.ui.FeedModel
import dev.bandpass.ui.FeedScreen
import dev.bandpass.ui.FeedState
import dev.bandpass.ui.Heart
import dev.bandpass.ui.HomeScreen
import dev.bandpass.ui.HomeState
import dev.bandpass.ui.LapsedScreen
import dev.bandpass.ui.MiniPlayer
import dev.bandpass.ui.PlayerScreen
import dev.bandpass.ui.CoverBack
import dev.bandpass.ui.PlayerState
import dev.bandpass.ui.QueueSheet
import dev.bandpass.ui.Status
import dev.bandpass.ui.theme.TideTheme
import dev.bandpass.ui.theme.rememberCoverLines
import dev.bandpass.ui.theme.tideBackground
import dev.bandpass.work.FeedSchedule
import dev.bandpass.work.refreshFeed
import dev.bandpass.data.RecRow
import dev.bandpass.feed.Ranking
import dev.bandpass.feed.RecFacts
import dev.bandpass.feed.RecOrder
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.Taste
import dev.bandpass.feed.TasteNote
import androidx.compose.runtime.rememberUpdatedState
import dev.bandpass.feed.RecView
import dev.bandpass.feed.Recs
import dev.bandpass.play.Origins
import dev.bandpass.ui.ForYouCard
import dev.bandpass.ui.RecList
import dev.bandpass.ui.RadioScreen
import dev.bandpass.ui.RadioState
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.SceneHit
import dev.bandpass.feed.SceneIndex
import dev.bandpass.feed.SceneOrder
import dev.bandpass.feed.SceneRadio
import dev.bandpass.feed.Scenes
import dev.bandpass.sync.Answer
import dev.bandpass.sync.Tagged
import dev.bandpass.ui.RecentScreen
import dev.bandpass.data.LikeLinks
import kotlinx.coroutines.flow.update
import dev.bandpass.ui.RecsState
import dev.bandpass.bandcamp.Collectors
import dev.bandpass.bandcamp.SeedLink
import dev.bandpass.feed.Like
import dev.bandpass.feed.LikeList
import dev.bandpass.feed.LikeOutcome
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.LikeSeed
import dev.bandpass.feed.LikeShown
import dev.bandpass.ui.statusText
import dev.bandpass.ui.statusOf
import dev.bandpass.ui.failedLine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

// Exported as the launcher. It reads one extra, the text of a share (spec 020 AC-23), and nothing else of an intent.
private const val PLAY_ALL = 20

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Dark only: light bar icons whatever the phone's own mode.
        enableEdgeToEdge(SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        Net.watch(this)
        // 006: nothing on these screens is for an autofill service, and the sync's token least of all: a masked field is still
        // offered to one, which could save it to a password manager's cloud. Bandcamp's own login is another activity.
        window.decorView.importantForAutofill = android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        // Only on a fresh start: a screen rebuilt by the system is handed the same intent again.
        if (savedInstanceState == null) Shared.take(intent)
        setContent { TideTheme { App() } }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); Shared.take(intent) }

    override fun onPause() {
        CookieManager.getInstance().flush()
        super.onPause()
    }
}

/**
 * Spec 020 AC-23: text another app shared, held until the screen reads it, once. Never logged, never fetched, never sent
 * to the Bandpass server; only a Bandcamp link in it is used (Search.shared, which cuts it to 2 KB first).
 */
internal object Shared {
    val text = MutableStateFlow<String?>(null)
    /** A tapped Bandcamp link (the VIEW filter): opened in the app, not asked for more like it. */
    val opened = MutableStateFlow<String?>(null)
    private const val GAP_MS = 30_000L
    private var lastAt = 0L
    fun take(intent: Intent?) {
        // Reopened from recents, the activity is handed its last intent again: a share already acted on is not replayed (security review).
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        if (intent.action == Intent.ACTION_VIEW) { opened.value = intent.dataString; return }
        if (intent.action != Intent.ACTION_SEND || intent.type != "text/plain") return
        // Another app's extras may hold a class this app does not have, which throws when unparcelled: such a share is no share.
        text.value = runCatching { intent.getStringExtra(Intent.EXTRA_TEXT) }.getOrNull().orEmpty()
    }
    /** Whether a shared link may be looked up now: one a half minute. */
    fun due(now: Long = System.currentTimeMillis()): Boolean = (now - lastAt >= GAP_MS).also { if (it) lastAt = now }
    /** What a share is answered with, in this order; null when its link is to be looked up now. A share is never dropped
        without a word (S6 live pass 2026-11-19). The half minute is counted only for a link that would be looked up. */
    fun answer(lapsed: Boolean, connected: Boolean, isLink: Boolean, now: Long = System.currentTimeMillis(), guest: Boolean = false): String? = when {
        lapsed || guest -> Like.LOGGED_OUT
        !connected -> Like.NOT_CONNECTED
        !isLink -> Like.NOT_A_LINK
        // Another app sharing again and again would spend the person's Bandcamp calls: one shared link a half minute (security review).
        !due(now) -> Like.SHARED_SOON
        else -> null
    }
}

/**
 * Spec 020: the Like this list and its press, held for the process (see LikeList's shortcut), so a rotation keeps both. Never synced, never stored.
 * Spec 027: one list, the last one asked for, with the link record it is for ([LikeList.id]); a screen of another record asks again.
 */
/** Spec 032: Radio's scenes, held while the app runs and never synced (AC-10). */
internal object SceneHold {
    val index = MutableStateFlow<SceneIndex?>(null)
    var tag = ""
    /** false: the server has no atlas yet; null: not known yet. */
    val atlas = MutableStateFlow<Boolean?>(null)
    /** The scene list's order and, for Random, its shuffle's seed: the person's last choice, for every scene this visit. */
    val order = MutableStateFlow(SceneOrder.Supporters to 0)
    val mine = MutableStateFlow<List<MyScene>?>(null)
    val failed = MutableStateFlow(false)
    /** The token was refused: said as the Sync section says it (the UX review). */
    val refused = MutableStateFlow(false)
    var mineTag = ""
    /** Whose [mine] is, and whether the server has answered for it since the app started: until then it is the phone's copy (034). */
    var mineOf: Long? = null
    var mineAsked = false
    /** 034 AC-2: the three to discover, picked when Radio is opened from Home and kept until it is opened again. */
    val discover = MutableStateFlow(emptyList<Long>())
    /** AC-1: the play counts as they were when Radio was opened: a first play would else draw Your usual over the row just pressed. */
    val plays = MutableStateFlow<List<dev.bandpass.data.ScenePlay>?>(null)
    val query = MutableStateFlow("")
    /** The scene list last opened, and whether its last ask failed. */
    val list = MutableStateFlow<SceneRadio?>(null)
    val listFailed = MutableStateFlow(false)
    var wanted = -1L
    val selection = MutableStateFlow(RecSelection())
}

internal object Liking {
    val list = MutableStateFlow<LikeList?>(null)
    val selection = MutableStateFlow(RecSelection())
    /** Spec 026 AC-9: the order Like this lists are drawn in, for as long as the app runs. */
    val order = MutableStateFlow(RecOrder())
    /** Owned as it was at the press: what the list on screen left out (AC-11). */
    val owned = MutableStateFlow(emptySet<String>())
    var job: Job? = null
}


/** A Like this list's screen. The id is declared, which is what lets one list's entry be told from another's on the back stack. */
internal const val LIKE_ROUTE = "like/{id}"
internal val LIKE_ARGS = listOf(navArgument("id") { type = NavType.StringType })

/**
 * Spec 027 AC-11: a list's screen, at its record's id, on the back stack once. A list asked for again while it is further
 * down takes the screens over it away with its old entry (an entry cannot be lifted out of the middle of a back stack).
 * [from]: a link's screen, opened before its seed turned out to have a record of its own; it gives way to that record's.
 */
internal fun androidx.navigation.NavController.showLike(id: String, from: String? = null) {
    // Exact only because LIKE_ARGS declares the id: with no declared argument the library takes any list's screen for the one named.
    val held = runCatching { getBackStackEntry("like/$id") }.isSuccess
    navigate("like/$id") { popUpTo("like/${if (held || from == null) id else from}") { inclusive = true } }
}

/** An overlay takes every touch, so nothing reaches the screen under the player or the queue (UX review). */
private fun Modifier.blockTouches() = pointerInput(Unit) { awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } } }


@Composable
private fun App() {
    val context = LocalContext.current
    val db = remember { Bandpass.db(context) }
    val settings = remember { Bandpass.settings(context) }
    val hearts = remember { Bandpass.hearts(context) }
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    val nav = rememberNavController()
    /** Spec 037: the guest app's own navigation, in the place of the full one. */
    val guestNav = rememberNavController()
    val route by nav.currentBackStackEntryAsState()

    val playlists = remember { Playlists(db) }
    // Null until the first read, so a playlist opened cold says "Opening…" rather than "gone" (UX review).
    val playlistsOrNull by remember { playlists.all() }.collectAsState(null as List<PlaylistSummary>?)
    val allPlaylists = playlistsOrNull.orEmpty()
    // The add-to-playlist sheet (frame 04): what is being added, and its tracks.
    var adding by remember { mutableStateOf<Pair<String, List<TrackRef>>?>(null) }
    // An add offers Undo for about four seconds (AC-27); a press on a filled playlist takes the tracks out instead.
    fun togglePlaylist(p: PlaylistSummary, refs: List<TrackRef>) = scope.launch {
        val added = playlists.toggle(p.id, refs)
        // The latest add's Undo replaces the one before, rather than queueing behind it (UX review).
        snackbar.currentSnackbarData?.dismiss()
        if (added.isNotEmpty() && snackbar.showSnackbar("Added to ${p.name}", "Undo", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed) playlists.remove(p.id, added)
    }
    fun createPlaylist(name: String, refs: List<TrackRef>) = scope.launch {
        val id = playlists.create(name, refs) ?: return@launch
        // Undo of a playlist made for this add takes the playlist away too, not only the tracks (code review).
        if (refs.isNotEmpty() && snackbar.showSnackbar("Added to $name", "Undo", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed) playlists.delete(id)
    }
    // Export and import through the system's file picker, never anywhere else (AC-29).
    val exportFile = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri != null) scope.launch {
            val text = playlists.export()
            val ok = withContext(Dispatchers.IO) { runCatching { context.contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) } != null }.getOrDefault(false) }
            snackbar.showSnackbar(if (ok) "Playlists exported" else "Couldn't save the file")
        }
    }
    val importFile = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            val text = withContext(Dispatchers.IO) {
                try { context.contentResolver.openInputStream(uri)?.use { String(it.readNBytes(8_000_001)) } } catch (e: IOException) { null }
            }
            val n = text?.let { playlists.import(it) }
            snackbar.showSnackbar(when { text == null -> "Couldn't read that file"; n == null -> "That file has no playlists"; n == 0 -> "Those playlists are already here"; n == 1 -> "Imported 1 playlist"; else -> "Imported $n playlists" })
        }
    }

    val session by Session.current.collectAsState()
    val prefs by settings.prefs.collectAsState(Prefs())
    // Spec 037: what the app shows. Null until "ever refreshed" is read: only the background is drawn till then, so a fan never sees the guest app flash.
    val refreshed by remember { settings.prefs.map { it.refreshedAt > 0 } }.collectAsState(null as Boolean?)
    var listening by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(session) { if (session is Session.State.In) listening = false }
    val mode = refreshed?.let { LoginRules.shown(session, it, listening) }
    val guest = mode == LoginRules.Shown.Guest
    val radioNav = if (guest) guestNav else nav
    var feedStatus by remember { mutableStateOf<Status>(Status.Ready) }
    // "Updated …" reads the last refresh that landed, the background job's included; a line said before it is out of date.
    LaunchedEffect(prefs.refreshedAt) { feedStatus = FeedModel.landed(feedStatus) }

    // The player: a controller on the media service; position read twice a second while something is loaded.
    // Released with the screen: a controller left behind crashed the app when the service stopped (HeldTest).
    val controller by dev.bandpass.ui.rememberHeld(
        // The app's context, not the screen's: Media3 unbinds a moment after release(), and a screen already destroyed by then
        // has had its bindings taken away, which crashed the app ("Service not registered", seen live when it was started twice within a second).
        { context.applicationContext.let { app -> MediaController.Builder(app, SessionToken(app, ComponentName(app, PlaybackService::class.java))).buildAsync().await() } },
        { it.release() },
    )
    // 038: the screens read and press `shown`, a start goes to `out`; both are the session's own until another device plays.
    val own = remember(controller) { controller?.let(::SessionControls) }
    val link = remember { Bandpass.link(context) }
    val role by link.role.collectAsState()
    val moving by link.moving.collectAsState()
    val remote = link.remote
    val remoteSeen by remote.changes.collectAsState()      // what the other device says is drawn at once, not at the next tick
    val away = role is RemoteLink.Role.Remote || role is RemoteLink.Role.Quiet
    val shown: PlayerControls? = link.shown(own)
    /** The same two as they are now, for what runs on after a press (Play all reads for minutes, and the music may move meanwhile). */
    val ownNow by androidx.compose.runtime.rememberUpdatedState(own)
    fun shownNow() = link.shown(ownNow)
    fun outNow() = link.out(ownNow)
    var stripHeight by remember { mutableStateOf(0.dp) }
    var tick by remember { mutableStateOf(0) }
    LaunchedEffect(controller) { while (true) { delay(500); tick++ } }
    var starting by remember { mutableStateOf<String?>(null) }
    /** A Play all reading its first release: the ring stays though nothing plays yet. */
    var firstRead by remember { mutableStateOf(false) }
    /** Which Play all owns [firstRead]: a cancelled one's finally runs after the next press set it. */
    var playGen by remember { mutableStateOf(0) }
    val ownNote by Playing.note.collectAsState()
    val note = if (away) remote.note else ownNote
    val player = shown?.let { c ->
        tick.let { } // read the ticker so position and state recompose twice a second
        remoteSeen.let { }
        // The ring ends when sound starts, or when the start failed or was paused (UX review); a slow load is not a failure.
        if (!firstRead && (c.playing || (note != null && note !in PlaybackService.LOADING) || !c.wantsToPlay)) starting = null
        // Waiting to sound, after a resume, a seek or a skip too: the ring, not a Play that seems to do nothing (2026-12-13).
        PlayerState(c.current, if (away) remote.line else c.source, c.playing, starting != null || c.starting, c.positionMs, c.durationMs, note)
    }
    // The background's lines take the loaded track's cover; graphite with nothing loaded.
    val coverLines = rememberCoverLines(player?.ref?.let { TrackRef.artUrl(it.artId, 16) })
    var expanded by rememberSaveable { mutableStateOf(false) }
    var queueOpen by rememberSaveable { mutableStateOf(false) }
    // 038: what the person hears of a role (AC-22), and no player left open on nothing when it ends (AC-20).
    val view = androidx.compose.ui.platform.LocalView.current
    var wasAway by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(role) {
        val device = link.strip(false)?.device
        val before = wasAway
        @Suppress("DEPRECATION")
        (link.spoken ?: before?.let { "No longer controlling $it" })?.let(view::announceForAccessibility)
        wasAway = device
        if (device == null && before != null && own?.current == null) { expanded = false; queueOpen = false }
    }
    androidx.compose.runtime.DisposableEffect(link) { link.say = { m -> scope.launch { snackbar.brief(m) } }; onDispose { link.say = {} } }
    // The activity holds the connection while it is in front, with the switch on and a token (AC-24).
    val devicesOn by settings.devices.collectAsState(false)
    val syncFan by remember { settings.sync.map { it?.fanId } }.collectAsState(null)
    var linkFan by remember { mutableStateOf<Long?>(null) }
    var front by remember { mutableStateOf(true) }
    androidx.lifecycle.compose.LifecycleEventEffect(androidx.lifecycle.Lifecycle.Event.ON_START) { front = true }
    androidx.lifecycle.compose.LifecycleEventEffect(androidx.lifecycle.Lifecycle.Event.ON_STOP) { front = false }
    LaunchedEffect(devicesOn, syncFan, front) {
        // Another fan's token put in place of this one's: the held connection is the old fan's.
        if (syncFan != null && linkFan != null && syncFan != linkFan) link.disconnect()
        if (syncFan != null) linkFan = syncFan
        link.hold("front", devicesOn && syncFan != null && front) { Bandpass.remote(context) }
    }
    val strip = link.strip(shown?.wantsToPlay == true)?.let { w -> dev.bandpass.ui.StripUi(w.words, w.device, w.button, moving, w.quiet, { stripHeight = it }) { scope.launch { link.takeHere() } } }
    val stripRoom = if (strip != null) stripHeight + 8.dp else 0.dp

    val notifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}

    // Owned's or Wishlist's read outlives its screen, so opening an album mid-read does not cut it (Nima, 2026-12-14).
    var collectionJob by remember { mutableStateOf<Job?>(null) }
    var collectionList by remember { mutableStateOf<String?>(null) }
    var collectionReading by remember { mutableStateOf<Reading?>(null) }
    var collectionStatus by remember { mutableStateOf<Status>(Status.Ready) }
    // A range walk or a Rebuild: one at a time, Stop cancels it, and what landed stays (AC-10).
    var walk by remember { mutableStateOf<Walk?>(null) }
    var walkJob by remember { mutableStateOf<Job?>(null) }
    /** A failed range walk or Rebuild: the feed's Retry runs it again, not a refresh (the audit, 2026-12-14). */
    var retryWalk by remember { mutableStateOf<(() -> Unit)?>(null) }
    /** A refresh or a Load is running: a second press waits for it rather than running beside it. */
    var feedWorking by remember { mutableStateOf(false) }
    /** Another feed run (the background job) holds the feed: said to a press, never to the open's own refresh; the line is kept. */
    fun landed(r: RefreshResult, before: Status, quiet: Boolean = false) {
        if (r.busy) { feedStatus = before; if (!quiet) scope.launch { snackbar.brief("The feed is already being read. Try again in a moment.") } }
        else feedStatus = statusOf(r.failure)
    }
    fun startWalk(block: suspend (progress: (Long, Long) -> Unit) -> RefreshResult) {
        walkJob?.cancel()
        retryWalk = null
        walkJob = scope.launch {
            try {
                val r = block { done, of -> walk = Walk(done / 86_400, maxOf(1, of / 86_400)) }
                landed(r, feedStatus)
                if (r.failure != null) retryWalk = { startWalk(block) }
            } finally { walk = null }
        }
    }
    /** The fan's feed work, or why it cannot start (no connection, logged out): never a press that ends with no word. */
    suspend fun withFan(block: suspend (Long) -> RefreshResult): RefreshResult = when (val me = Who.fanId(Bandpass.press(context))) {
        is Got.Ok -> block(me.value)
        is Got.Fail -> RefreshResult(me.failure)
    }
    /** [work]: a refresh or a Load; one at a time, "Refreshing…" while it runs. */
    suspend fun feedRun(quiet: Boolean = false, work: suspend () -> RefreshResult) {
        if (feedWorking) return
        feedWorking = true
        val before = feedStatus
        try { retryWalk = null; feedStatus = Status.Loading; landed(work(), before, quiet) } finally { feedWorking = false }
    }

    suspend fun refresh(pressed: Boolean) = feedRun(quiet = !pressed) { refreshFeed(context, if (pressed) Bandpass.press(context) else Bandpass.background(context)) }
    // Opening the app refreshes a feed older than five minutes (AC-7); the job follows the switch (AC-8).
    suspend fun opened() {
        val p = settings.prefs.first()
        if (System.currentTimeMillis() - p.refreshedAt > 5 * 60_000L) refresh(pressed = false)
        // Someone who never logged in has no feed to read in the background (037).
        FeedSchedule.apply(context, p.background && settings.prefs.first().refreshedAt > 0)
        dev.bandpass.work.Backfill.start(context)
    }
    LaunchedEffect(Unit) { opened() }
    // A login from the guest app is an opening of the full one: its feed is read now, not at the next start (037 AC-5).
    val login = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> feedStatus = Status.Ready; if (r.resultCode == android.app.Activity.RESULT_OK) scope.launch { opened() } }
    // 006: every time the app comes to the front, not only when it is first drawn (the live pass: a playlist made here waited
    // for the next cold start). At most once a minute; a failure is a line on the admin screen.
    androidx.lifecycle.compose.LifecycleEventEffect(androidx.lifecycle.Lifecycle.Event.ON_START) { scope.launch { Bandpass.syncNow(context) } }

    // Play all's appending job: any other play replaces the queue, so it stops appending.
    var playAllJob by remember { mutableStateOf<Job?>(null) }
    /** The player connects a moment after the app opens: a press before then says so rather than doing nothing (the audit, 2026-12-14). */
    fun playerOrSay(): PlayerControls? = outNow() ?: null.also { scope.launch { snackbar.brief("The player is starting. Try again in a moment.") } }
    /** 038 AC-5: a press waits (two seconds at most) for the first word of where the music is, so it goes to the right device; not while this one already plays. */
    fun settled(press: () -> Unit) { if (link.settled.value || ownNow?.wantsToPlay == true) press() else scope.launch { link.settled.first { it }; press() } }
    fun startQueue(refs: List<TrackRef>, source: String, startKey: String) = settled(fun() {
        val c = playerOrSay() ?: return
        if (refs.isEmpty()) { scope.launch { snackbar.brief("Nothing here can play") }; return }
        if (Build.VERSION.SDK_INT >= 33) notifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        if (c === ownNow) starting = startKey
        c.play(refs, source)
    })
    fun togglePlay() = settled { (shownNow() ?: playerOrSay())?.toggle() }
    // The current release's row pauses and resumes it, as its Pause and Play say, rather than starting it again (2026-12-14).
    fun play(refs: List<TrackRef>, source: String, startKey: String) {
        playAllJob?.cancel()
        if (Scenes.starts(startKey, player?.ref?.releaseKey, starting != null)) startQueue(refs, source, startKey) else togglePlay()
    }
    // A press inside an album goes into the queue after the playing item; the list it came from carries on after it (2026-11-17).
    /** The player's |<< and >>|: to the next release in the queue, or back to the start of the one before. */
    fun albumStep(delta: Int) { shown?.albumStep(delta) }

    /** A press on an album's tracks (its screen, or the album behind the player): logged as from the album. */
    fun playInQueue(tracks: List<TrackRef>, source: String, startKey: String) = settled(fun() {
        val refs = tracks.map { it.copy(origin = Origins.ALBUM) }
        val c = playerOrSay() ?: return
        if (refs.isEmpty()) return
        if (c.queue.isEmpty()) { play(refs, source, startKey); return }
        playAllJob?.cancel()
        starting = startKey
        c.insertAlbum(refs, c.source)
    })

    // The system's share sheet with the item's page; the link is read for this press and not kept.
    // One at a time, with a notice while the link is read (up to 16 s on a slow line), and why it failed (the audit, 2026-12-14).
    var sharing by remember { mutableStateOf(false) }
    fun share(ref: TrackRef) {
        if (sharing) return
        sharing = true
        scope.launch {
            try {
                val notice = launch { snackbar.brief("Getting the link…") }
                val r = Tracks.share(Bandpass.press(context), ref)
                notice.cancel()
                when (r) {
                    is Got.Ok -> context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, r.value), null))
                    is Got.Fail -> snackbar.brief(failedLine(r.failure, "Couldn't share this"))
                }
            } finally { sharing = false }
        }
    }

    fun heartOf(key: String, type: String, id: Long, bandId: Long, name: String, onOff: suspend () -> Unit = {}): @Composable () -> Unit = {
        // One subscription per item, kept across the player's twice-a-second recomposition (code review).
        val state by remember(key) { hearts.state(key) }.collectAsState(Hearts.State.Off)
        Heart(state, name, {
            scope.launch {
                val wasOn = state == Hearts.State.On
                val r = hearts.toggle(Bandpass.press(context), Hearts.Item(key, type, id, bandId))
                if (r is Got.Ok && wasOn) onOff()
                if (r is Got.Fail && snackbar.brief(failedLine(r.failure, "Couldn't update your wishlist"), "Retry") == SnackbarResult.ActionPerformed)
                    hearts.toggle(Bandpass.press(context), Hearts.Item(key, type, id, bandId))
            }
        })
    }

    suspend fun releaseOf(type: String, id: Long, bandId: Long) = Tracks.releaseOf(db, Bandpass.press(context), type, id, bandId)
    fun refsOf(rel: Release, bandId: Long) = Tracks.refsOf(rel, bandId)
    fun leadOf(rel: Release, bandId: Long) = Tracks.leadOf(rel, bandId)

    // ---- Spec 036: the track an album starts on. A choice a list, kept on the device; the picks asked as a list is drawn, never at a press (AC-6). ----
    val pickBook = remember { Bandpass.picks(context) }
    val starts by settings.starts.collectAsState(emptyMap())
    val chosenLists by settings.chosen.collectAsState(emptySet())
    val radioStart by settings.radioStart.collectAsState(dev.bandpass.feed.RadioStart.Default)
    fun startOf(l: dev.bandpass.feed.PickList) = starts[l] ?: l.default
    /** What a list's choice is asked of the server by; null for First and Featured, which ask nothing. [seeds]: Like this's, as item keys. */
    fun askOf(l: dev.bandpass.feed.PickList, seeds: List<String> = emptyList()): dev.bandpass.feed.PickAsk? = when (startOf(l).by) {
        "taste" -> dev.bandpass.feed.PickAsk("taste")
        "like" -> seeds.takeIf { it.isNotEmpty() }?.let { dev.bandpass.feed.PickAsk("like", it.take(10)) }
        else -> null
    }
    /** Decision 4: one setting for every radio. A radio's id starts at 0. */
    fun radioAsk(id: Long) = radioStart.by?.let { dev.bandpass.feed.PickAsk(it, radio = id) }
    /** The lead refs of a list given their start, from the picks held now: with none yet, the featured track. */
    fun started(refs: List<TrackRef>, how: String, ask: dev.bandpass.feed.PickAsk?) = refs.map { dev.bandpass.feed.Picks.lead(it, how, pickBook.of(ask)) }
    fun started(refs: List<TrackRef>, l: dev.bandpass.feed.PickList, seeds: List<String> = emptyList()) = started(refs, startOf(l).how, askOf(l, seeds))

    // Play all on an artist: the newest release now, then each next one's lead track as its details land, at the press pace.
    fun playReleases(releases: List<BandRelease>, source: String, origin: String = Origins.BAND) {
        playAllJob?.cancel()
        val shown = releases.take(PLAY_ALL) // a label's discography runs to hundreds: at most twenty detail reads a press (host-page review)
        // The ring shows on the release that started it while its details load (AC-18); nothing clears it until the queue starts (the audit, 2026-12-14).
        starting = shown.firstOrNull()?.key
        firstRead = true
        val gen = ++playGen
        playAllJob = scope.launch {
            var first: Pair<BandRelease, Release>? = null
            var why: Failure? = null
            try {
                for (r in shown) when (val g = Tracks.read(db, Bandpass.press(context), r.type, r.id, r.bandId)) {
                    is Got.Ok -> if (refsOf(g.value, r.bandId).isNotEmpty()) { first = r to g.value; break }
                    // No connection or a pause stops the run: every next release would wait and fail the same way.
                    is Got.Fail -> { why = g.failure; if (g.failure == Failure.Network || g.failure is Failure.Paused || g.failure == Failure.RateLimited) break }
                }
            } finally { if (playGen == gen) firstRead = false }
            if (first == null) { starting = null; snackbar.brief(failedLine(why, "Couldn't play this")); return@launch }
            // AC-5: the first release plays on from its start, the tracks before it not played.
            val all = refsOf(first.second, first.first.bandId).map { it.copy(origin = origin) }
            val head = leadOf(first.second, first.first.bandId)?.let { started(listOf(it), dev.bandpass.feed.PickList.Artist).first() }
            startQueue(if (head != null && first.first.type == "a") dev.bandpass.feed.Picks.playFrom(all, head, dev.bandpass.feed.PickList.Artist in chosenLists) else all, source, first.first.key)
            for (r in shown.dropWhile { it != first.first }.drop(1)) {
                val lead = releaseOf(r.type, r.id, r.bandId)?.let { leadOf(it, r.bandId) } ?: continue
                outNow()?.append(started(listOf(lead.copy(origin = origin)), dev.bandpass.feed.PickList.Artist))
            }
        }
    }

    // An album's tracks go next, behind earlier adds; with nothing queued they start.
    // [origin]: the list the row is on, when its plays are logged with one (021: For you).
    fun addToQueue(type: String, id: Long, bandId: Long, title: String, origin: String = "", radio: Pair<Long, String> = -1L to "") { scope.launch {
        val key = "$type$id"
        val notice = launch { snackbar.brief("Adding to the queue…") }
        val got = Tracks.read(db, Bandpass.press(context), type, id, bandId)
        notice.cancel()
        val refs = (got as? Got.Ok)?.value?.let { refsOf(it, bandId) }.orEmpty().map { it.copy(queued = true, origin = origin, scene = radio.first, sceneName = radio.second, guest = guest) }
        link.settled.first { it }
        val c = outNow()
        if (refs.isEmpty() || c == null) { snackbar.brief(failedLine((got as? Got.Fail)?.failure, "Couldn't add this to the queue")); return@launch }
        if (c.queue.isEmpty()) { play(refs, title, key); return@launch }
        if (c.queue.drop(c.index + 1).any { it.queued && it.releaseKey == key }) { snackbar.brief("Already in the queue"); return@launch }
        c.add(refs)
        snackbar.brief("Added to the queue")
    } }

    fun feedRefs(from: List<FeedItem>, origin: String = Origins.FEED): List<TrackRef> = started(from.filter { it.featuredTrackId > 0 }.map {
        TrackRef(it.bandId, it.type, it.itemId, it.featuredTrackId, it.title, it.artist, it.artId, lead = true, albumId = it.albumId, origin = origin)
    }, dev.bandpass.feed.PickList.Feed)

    // ---- Spec 021: For you, the server's nightly list, and Not for me ----
    val negatives = remember { Bandpass.negatives(context) }
    val connected by settings.sync.collectAsState(null)

    // ---- Spec 026 slice D: the order Your taste. The scores are the server's, held in memory for the process and never stored. ----
    val tasteScores = remember { Bandpass.taste(context) }
    @Composable fun tasteFor(keys: List<String>, chosen: Boolean, owner: Any = Unit, apply: () -> Unit) =
        dev.bandpass.ui.rememberTaste(tasteScores, connected?.fanId, owner, keys, chosen, apply)
    // ---- Spec 033: Your scenes on every list, asked as the list arrives; the cuts held in memory as the taste scores are ----
    val sceneCuts = remember { Bandpass.sceneCuts(context) }
    /** 036: Albums start on for one list, with the picks of its [albumKeys] asked as it is drawn and again when the choice changes. */
    @Composable fun startFor(list: dev.bandpass.feed.PickList, albumKeys: List<String>, seeds: List<String> = emptyList()): dev.bandpass.ui.StartUi {
        val note = dev.bandpass.ui.rememberPicks(pickBook, connected?.fanId, askOf(list, seeds), albumKeys)
        return dev.bandpass.ui.StartUi(list, startOf(list), connected != null, note) { s -> scope.launch { settings.start(list, s) } }
    }
    @Composable fun scenesFor(keys: List<String>, owner: Any = Unit) =
        dev.bandpass.ui.rememberScenes(sceneCuts, connected?.fanId, SceneHold.mine.collectAsState().value, owner, keys)
    /** 034 AC-5: what the phone keeps of Radio, read once a start and a fan: the names, and the own radios of [fan] alone. */
    suspend fun holdScenes(fan: Long?) {
        if (SceneHold.index.value == null) Bandpass.sceneNames(context).read()?.let { (tag, text) ->
            withContext(Dispatchers.Default) { dev.bandpass.sync.Wire.sceneNames(text) }?.let { if (SceneHold.index.value == null) { SceneHold.tag = tag; SceneHold.atlas.value = true; SceneHold.index.value = it } }
        }
        if (fan == null || SceneHold.mineOf == fan) return
        SceneHold.mineOf = fan; SceneHold.mineAsked = false; SceneHold.mineTag = ""; SceneHold.mine.value = null
        val (head, text) = Bandpass.sceneMine(context).read() ?: return
        if (head.substringBefore(' ') == "$fan" && SceneHold.mineOf == fan && SceneHold.mine.value == null)
            dev.bandpass.sync.Wire.sceneMine(text)?.let { SceneHold.mineTag = head.substringAfter(' '); SceneHold.mine.value = it }
    }
    /** 032: the fan's own scenes, asked with the kept copy's tag. */
    suspend fun loadMine(sync: dev.bandpass.sync.HeardSync) {
        val fan = SceneHold.mineOf ?: return
        val r = sync.scenes { s, t -> s.sceneMine(t, SceneHold.mineTag) }
        if (SceneHold.mineOf != fan) return
        when (r) {
            is Answer.Ok -> { SceneHold.mineAsked = true; when (val v = r.value) {
                is Tagged.Fresh -> { SceneHold.mine.value = v.value; SceneHold.mineTag = v.tag; Bandpass.sceneMine(context).keep("$fan ${v.tag}", v.raw) }
                Tagged.Same -> if (SceneHold.mine.value == null) { SceneHold.mineTag = ""; SceneHold.mine.value = emptyList() }
                Tagged.None -> { SceneHold.mine.value = emptyList(); SceneHold.mineTag = ""; Bandpass.sceneMine(context).forget() }
            } }
            Answer.Unreachable -> SceneHold.failed.value = true
            Answer.Refused -> SceneHold.refused.value = true
        }
    }
    // The fan's own scenes, once a connection (032 asked them only on Radio's open).
    val online by Net.online.collectAsState()
    // Spec 037: the names are held for everyone, the own radios only for a connected fan who is logged in.
    LaunchedEffect(connected?.fanId, online, guest) {
        val fan = connected?.fanId?.takeIf { !guest }
        holdScenes(fan)
        if (fan != null && online && !SceneHold.mineAsked) loadMine(Bandpass.sync(context))
    }
    // 26: the background read of release details stops at a lost connection; it goes on when the connection is back (the audit, 2026-12-14).
    LaunchedEffect(online) { if (online) dev.bandpass.work.Backfill.start(context) }

    /** A list row's lead track; a play started from the list is logged with the list's code (AC-8). */
    fun recRefs(from: List<RecRow>, origin: String = Origins.FOR_YOU, list: dev.bandpass.feed.PickList = dev.bandpass.feed.PickList.ForYou, seeds: List<String> = emptyList()) = started(Recs.refs(from, origin), list, seeds)
    /** Not for me: stored at once, then the notice with Undo; it teaches the lists and hides nothing (the person, 2026-12-13). */
    suspend fun hide(row: RecRow): Boolean {
        val fan = connected?.fanId ?: return false
        when (negatives.hide(row.key, fan)) {
            dev.bandpass.data.Hid.Done -> Unit
            dev.bandpass.data.Hid.Full -> { scope.launch { snackbar.brief("Not for me is full.") }; return false }
            // The set on this phone was made as another fan (AC-15): nothing is added to it.
            dev.bandpass.data.Hid.NotYours -> { scope.launch { snackbar.brief("This phone's Not for me list belongs to another Bandcamp account.") }; return false }
        }
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            if (snackbar.showSnackbar("Not for me: ${row.title}", "Undo", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed) negatives.restore(row.key)
            Bandpass.syncNow(context)
        }
        return true
    }
    // Spec 030: the night's fans to follow less the ones taken off, here or on another device.
    val fanPicks = remember { Bandpass.fanPicks(context) }
    val allFans by fanPicks.list.collectAsState()
    val hiddenFans by negatives.fans.collectAsState(emptySet())
    val fansLeft = remember(allFans, hiddenFans) { allFans.filterNot { it.fanId in hiddenFans } }
    /** Remove on Fans to follow: as Not for me, with Undo. */
    fun hideFan(f: dev.bandpass.sync.FanPick) {
        val fan = connected?.fanId ?: return
        scope.launch {
            when (negatives.hideFan(f.fanId, fan)) {
                dev.bandpass.data.Hid.Done -> Unit
                dev.bandpass.data.Hid.Full -> { snackbar.brief("Not for me is full."); return@launch }
                dev.bandpass.data.Hid.NotYours -> { snackbar.brief("This phone's Not for me list belongs to another Bandcamp account."); return@launch }
            }
            snackbar.currentSnackbarData?.dismiss()
            if (snackbar.showSnackbar("Removed ${f.name}", "Undo", duration = SnackbarDuration.Short) == SnackbarResult.ActionPerformed) negatives.restoreFan(f.fanId)
            Bandpass.syncNow(context)
        }
    }
    /** The list as a screen draws it now. [mine]: the owned and wished keys to leave out; the screen passes them as they were when it opened. */
    @Composable fun recsView(rows: List<RecRow>, selection: RecSelection, mine: Set<String>, playingKey: String?, scenes: dev.bandpass.feed.SceneOn = dev.bandpass.feed.SceneOn()): RecView {
        // Spec 037: a guest's list is given nothing of the fan's own: no heard, owned or followed, and a fresh selection.
        if (guest) return remember(rows, playingKey, scenes) { Recs.view(rows, RecSelection(), RecFacts(emptySet(), emptySet(), playingKey, emptySet(), scenes)) }
        val heard by db.play().heardFlow().collectAsState(emptyList())
        val owned by db.mine().flow().collectAsState(emptyList())
        val followed by db.following().flow().collectAsState(emptyList())
        return remember(rows, selection, mine, heard, owned, followed, playingKey, scenes) {
            Recs.view(rows, selection, RecFacts(mine, heard.toSet(), playingKey, owned.mapNotNullTo(HashSet()) { it.bandId.takeIf { b -> b > 0 } } + followed.map { it.bandId }, scenes))
        }
    }

    // ---- Spec 020 slice B: Like this, asked of the Bandpass server on a press ----
    // The list and its press live outside the screen (Liking), so a rotation or a fold neither loses the list nor stops the ask (UX review).
    val like by Liking.list.collectAsState()
    val likeSelection by Liking.selection.collectAsState()
    val likeOwned by Liking.owned.collectAsState()

    // ---- Spec 032: scene radio ----
    val sceneIndex by SceneHold.index.collectAsState()
    val sceneAtlas by SceneHold.atlas.collectAsState()
    val heldScenes by SceneHold.mine.collectAsState()
    /** Spec 037: the fan's own radios, for a connected fan who is logged in; for no one else, whatever the process still holds. */
    val ownRadios = connected != null && !guest
    val myScenes = if (ownRadios) heldScenes else null
    val scenesFailed by SceneHold.failed.collectAsState()
    val scenesRefused by SceneHold.refused.collectAsState()
    val sceneQuery by SceneHold.query.collectAsState()
    val sceneList by SceneHold.list.collectAsState()
    val sceneListFailed by SceneHold.listFailed.collectAsState()
    val sceneSelection by SceneHold.selection.collectAsState()
    var startingScene by remember { mutableStateOf<Long?>(null) }
    /** AC-10: the index once an open, asked with the kept copy's tag, and the fan's own scenes beside it. */
    fun loadScenes() = scope.launch {
        val sync = Bandpass.sync(context)
        SceneHold.failed.value = false; SceneHold.refused.value = false
        when (val r = sync.radio(guest) { s, t -> s.sceneNames(t, SceneHold.tag) }) {
            is Answer.Ok -> when (val v = r.value) {
                is Tagged.Fresh -> { SceneHold.index.value = v.value; SceneHold.tag = v.tag; SceneHold.atlas.value = true; Bandpass.sceneNames(context).keep(v.tag, v.raw) }
                Tagged.Same -> SceneHold.atlas.value = true
                Tagged.None -> { SceneHold.index.value = null; SceneHold.tag = ""; SceneHold.atlas.value = false; Bandpass.sceneNames(context).forget() }
            }
            Answer.Unreachable -> SceneHold.failed.value = true
            Answer.Refused -> { SceneHold.refused.value = true; return@launch }
        }
        if (ownRadios) loadMine(sync)
    }
    suspend fun sceneRadio(id: Long): SceneRadio? = when (val r = Bandpass.sync(context).radio(guest) { s, t -> s.sceneRadio(t, id) }) {
        is Answer.Ok -> r.value
        Answer.Refused -> { SceneHold.refused.value = true; null }
        Answer.Unreachable -> null
    }
    /** AC-7: a scene's list, asked on its screen's open and its Retry; an answer for a scene no longer wanted is dropped. */
    fun openScene(id: Long) = scope.launch {
        SceneHold.wanted = id; SceneHold.listFailed.value = false
        if (SceneHold.list.value?.id != id) SceneHold.list.value = null
        val got = sceneRadio(id)
        if (SceneHold.wanted != id) return@launch
        if (got != null) SceneHold.list.value = got else SceneHold.listFailed.value = true
    }
    /** A play of a scene's: it is the scene on the player, and it counts (034 AC-1), unless the press only pauses what plays. */
    fun startScene(id: Long, name: String, rows: List<RecRow>, key: String) {
        // Spec 037 AC-4, AC-11: a guest's play adds no count and asks no picks: the featured track.
        if (!guest && controller != null && Scenes.starts(key, player?.ref?.releaseKey, starting != null)) scope.launch { db.scenePlays().count(id, System.currentTimeMillis()) }
        play(started(Recs.refs(rows, Origins.SCENE), if (guest) "featured" else radioStart.how, if (guest) null else radioAsk(id)).map { it.copy(scene = id, sceneName = name, guest = guest) }, "Playing from $name", key)
    }
    /** The track Doesn't belong was pressed on: another may be playing by the time its reason is written. */
    var misfitOf by remember { mutableStateOf<TrackRef?>(null) }
    /** 034 AC-7: [ref] does not belong in the radio it plays from: kept here until the server took it, for the atlas's next build. */
    fun misfit(ref: TrackRef, why: String?) = scope.launch {
        db.play().queueMisfit(dev.bandpass.data.QueuedMisfit(ref.scene, ref.sceneName, ref.releaseKey, ref.trackId, System.currentTimeMillis(), why))
        launch { snackbar.brief("Noted: not ${ref.sceneName}") }
        Bandpass.syncNow(context)
    }
    /** AC-6: Play on a scene: its rows shuffled; owned stay, played after the rest. The ring is the last press's alone. [shown]: the rows its open list draws, played as filtered. */
    fun playScene(h: SceneHit, shown: List<RecRow>? = null) {
        // A second press on the scene being asked for asks nothing more (the audit, 2026-12-14).
        if (startingScene == h.id) return
        startingScene = h.id
        scope.launch {
            var away = false
            try {
                val list = shown ?: sceneRadio(h.id)?.rows
                if (startingScene != h.id) return@launch          // another scene was pressed since: that press plays
                val owned = if (guest) emptySet() else db.mine().flow().first().filter { it.owned }.mapTo(HashSet()) { it.key }
                val rows = list?.let { Scenes.playable(it, owned) }
                when {
                    rows == null -> if (SceneHold.refused.value) snackbar.brief(Like.line(LikeOutcome.None.Refused)!!) else away = true
                    rows.isEmpty() -> snackbar.brief(Scenes.NOTHING)
                    else -> {
                        // Radio albums start on: a setting other than Default asks the radio's picks now and waits for them at most a second; later ones serve the next press.
                        radioAsk(h.id)?.takeIf { !guest }?.let { ask -> pickBook.loadWithin(scope, 1_000, connected?.fanId, ask, rows.filter { it.type == "a" }.map { it.key }) }
                        if (startingScene == h.id) startScene(h.id, h.name, rows, rows.first().key)
                    }
                }
            } finally { if (startingScene == h.id) startingScene = null }
            // The list did not come: why, with Retry (the audit, 2026-12-14).
            if (away && snackbar.brief(Net.away(Scenes.AWAY), "Retry") == SnackbarResult.ActionPerformed) playScene(h, shown)
        }
    }
    /** 034: the radio the track on the player came from, kept with the queue, and what a press on one does. */
    val airing = player?.ref?.radio
    val onAir = remember(startingScene, airing, sceneIndex, myScenes) { dev.bandpass.ui.OnAir.of(startingScene, airing, sceneIndex?.scenes.orEmpty(), myScenes.orEmpty()) }
    val radioPress = dev.bandpass.ui.RadioPress(open = { h -> radioNav.navigate("scene/${h.id}") }, play = { h -> if (onAir.playing == h.id) shown?.run { if (playing) pause() else play() } else playScene(h) })
    val app = context.applicationContext
    /** A thin seed's buyers (AC-24): the list the phone already holds, else its first page, one call at the press pace; never kept. */
    suspend fun buyersOf(type: String, id: Long): Got<List<Long>> =
        db.cache().buyers(listOf("$type$id")).firstOrNull()?.fanIds?.split(',')?.mapNotNull { it.toLongOrNull() }?.takeIf { it.isNotEmpty() }?.let { Got.Ok(it) }
            ?: when (val r = Collectors.fetch(Bandpass.press(app), type, id, pages = 1)) { is Got.Ok -> Got.Ok(r.value.fanIds); is Got.Fail -> r }
    // Spec 027: the links to the last twenty requests. A list is asked for again each time; only its link is kept.
    val links = remember { LikeLinks(db) }
    val recent by links.listed.collectAsState(emptyList())
    /** The list in memory, changed only while it is still [id]'s: an ask that another overtook writes nothing. */
    fun put(id: String, f: (LikeList) -> LikeList) = Liking.list.update { if (it?.id == id) f(it) else it }
    /** [id]: the link record the list is for. */
    suspend fun askLike(id: String, seed: LikeSeed) {
        val owned = db.mine().flow().first().filter { it.owned }.mapTo(HashSet()) { it.key }
        // The person's own id never goes up with a seed's buyers: the token's fan, which is the logged-in one, known even before Bandcamp is first asked who is logged in (security review).
        val me = settings.sync.first()?.fanId ?: Bandpass.fan()
        val out = Like.ask(seed, me, like = { s, b -> Bandpass.sync(app).like(s, b) }, buyers = { type, id -> buyersOf(type, id) },
            cut = { Like.rows(it, seed, owned) }, onThin = { put(id) { it.copy(asking = Like.THIN) } })
        when (out) {
            is LikeOutcome.Listed -> {
                // The answer's own words for what it answered name the link and head the list (027 AC-10, AC-12); with none, the phone's own.
                val named = seed.named(out.title, out.artist, out.what)
                links.named(id, named.title, named.artist, named.what)
                Liking.owned.value = owned
                put(id) { LikeList(named.heading, seed, asking = null, rows = out.rows, builtAt = out.builtAt, id = id, page = out.page) }
            }
            is LikeOutcome.None -> put(id) { it.copy(asking = null, line = Like.line(out), retry = out.retry) }
            // Bandcamp would not give the buyer list: its own words, a pause's or a changed answer's (the States).
            is LikeOutcome.Unread -> put(id) { it.copy(asking = null, retry = out.failure !is Failure.Paused && out.failure != Failure.LoggedOut && out.failure != Failure.Shape,
                line = when (out.failure) { Failure.Shape -> Like.BUYERS_CHANGED; Failure.LoggedOut -> Like.LOGGED_OUT; else -> failedLine(out.failure, Like.BUYERS_UNREAD) }) }
        }
    }
    /** One ask at a time: [first] is the list in memory from here on, and whatever was being asked stops. */
    fun ask(first: LikeList, block: suspend () -> Unit) {
        Liking.job?.cancel(); Liking.list.value = first
        Liking.job = Bandpass.scope.launch { block() }
    }
    /** Each list is its own screen on the back stack, at its record's id (027 AC-11), and there once. */
    fun show(id: String) { expanded = false; queueOpen = false; nav.showLike(id) }
    /** The record's list, asked for now. Retry keeps that seed's last list under its line; another seed starts with none. */
    fun startLike(id: String, seed: LikeSeed) =
        ask((Liking.list.value?.takeIf { it.id == id && it.seed == seed } ?: LikeList(seed.heading, seed, id = id)).copy(asking = Like.ASKING, line = null, retry = false)) { askLike(id, seed) }
    /** Offered only while a token is there (AC-26): with none every surface is handed null, and draws nothing. The screen opens at once, on the press's own line. */
    val likeThis: ((LikeSeed) -> Unit)? = if (connected == null || guest) null else { seed -> if (seed.seeds.isNotEmpty()) scope.launch { val id = links.asked(seed); startLike(id, seed); show(id) } }
    /**
     * A shared or pasted link (AC-23): found with Bandcamp's search at the press pace, three calls at most, then asked like any seed.
     * [id]: its screen's, open at once on the lookup's own line. Once the search has named the seed, a seed with no record takes
     * that id; one already linked keeps its own, and the screen moves to it ([LikeList.from]): no record is dropped from under a screen.
     */
    fun likeLink(link: SeedLink, id: String = LikeLinks.newId()) {
        fun say(line: String, retry: Boolean = false) = put(id) { LikeList("Like this", null, link, asking = null, line = line, retry = retry, id = id) }
        fun failed(f: Failure) = when (f) {
            Failure.Shape -> say(Like.SEARCH_CHANGED)
            else -> say(statusText(statusOf(f), Like.LOOKUP_FAILED) ?: Like.LOOKUP_FAILED, retry = f !is Failure.Paused && f != Failure.LoggedOut)
        }
        ask(LikeList("Like this", null, link, asking = Like.LOOKING, id = id)) {
            val hit = when (val r = Search.lookup(Bandpass.press(app), link)) {
                is Got.Fail -> { failed(r.failure); return@ask }
                is Got.Ok -> r.value ?: run { say(if (link.kind == "b") Like.ARTIST_MISS else Like.MISS); return@ask }
            }
            val seed = when (hit.kind) {
                Search.Kind.Album -> LikeSeed.release("a", hit.id, 0, hit.name, hit.bandName)
                Search.Kind.Track -> LikeSeed.release("t", hit.id, hit.albumId, hit.name, hit.bandName)
                else -> {
                    // An artist or a label is asked by its releases: one discography read, kept as the artist's page keeps it.
                    val read = BandStore(db).band(Bandpass.press(app), hit.bandId)
                    val band = read.band?.takeIf { it.releases.isNotEmpty() }
                    if (band == null) { read.failure?.let { failed(it) } ?: say(Like.NO_RELEASES); return@ask }
                    LikeSeed.band(band)
                }
            }
            val record = links.asked(seed, id)
            put(id) { LikeList(seed.heading, seed, id = record, from = if (record == id) "" else id) }
            askLike(record, seed)
        }
        show(id)
    }
    val guestNow by rememberUpdatedState(guest)
    // Text shared from another app: read once. Anything that is not a link is answered in one sentence that does not repeat it.
    LaunchedEffect(Unit) {
        Shared.text.collect { text ->
            if (text == null) return@collect
            Shared.text.value = null
            val link = Search.shared(text)
            val said = Shared.answer(lapsed = Session.current.value == Session.State.Lapsed, connected = settings.sync.first() != null, isLink = link != null, guest = guestNow)
            if (said != null) scope.launch { snackbar.brief(said) } else likeLink(link!!)
        }
    }

    // A tapped link: found by Bandcamp's search (the share's lookup) and opened on its screen; what cannot be found opens in the browser.
    LaunchedEffect(Unit) {
        Shared.opened.collect { url ->
            if (url == null) return@collect
            Shared.opened.value = null
            // Spec 037 AC-3: a guest has no album or artist page: the sentence a share is answered with, and no navigation.
            if (guestNow) { scope.launch { snackbar.brief(Like.LOGGED_OUT) }; return@collect }
            val got = Search.link(url)?.let { Search.lookup(Bandpass.press(app), it) }
            if (got is Got.Fail && (got.failure == Failure.Network || got.failure is Failure.Paused)) {
                // The browser would be as offline as the app: say why, and keep the link for Retry.
                scope.launch { if (snackbar.brief(failedLine(got.failure, "Couldn't open this link"), "Retry") == SnackbarResult.ActionPerformed) Shared.opened.value = url }
                return@collect
            }
            val hit = (got as? Got.Ok)?.value
            if (hit != null) nav.navigate(when (hit.kind) { Search.Kind.Album -> "album/a/${hit.id}/${hit.bandId}"; Search.Kind.Track -> "album/t/${hit.id}/${hit.bandId}"; else -> "band/${hit.bandId}" })
            // The browser by name, or Android would hand the link straight back here.
            else runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply { selector = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER) }) }
        }
    }

    /**
     * Spec 034, 037: Radio's pages, drawn from what Radio holds, the same in the full app and in the guest's ([n]: that host's controller).
     * Their covers travel to the next page. A guest has no Your radios, and a radio of theirs plays as a guest's.
     */
    fun androidx.navigation.NavGraphBuilder.radioPages(n: androidx.navigation.NavController, shared: androidx.compose.animation.SharedTransitionScope) {
        fun radioPage(route: String, args: List<androidx.navigation.NamedNavArgument> = emptyList(), page: @Composable (androidx.navigation.NavBackStackEntry) -> Unit) = composable(route, args) { entry ->
            androidx.compose.runtime.CompositionLocalProvider(dev.bandpass.ui.LocalTravel provides (shared to this)) { page(entry) }
        }
        // Spec 032: Radio. The index and the fan's own scenes are asked once an open; search runs here, on the phone (AC-5, AC-10).
        radioPage("radio") {
            LaunchedEffect(Unit) { loadScenes() }
            val heldPlays by SceneHold.plays.collectAsState()
            // A guest has no counts: neither the phone's own record nor what a fan's visit left held.
            val plays = if (guest) emptyList() else heldPlays
            LaunchedEffect(Unit) { if (!guest && SceneHold.plays.value == null) SceneHold.plays.value = db.scenePlays().all().first() }
            val index = sceneIndex?.scenes.orEmpty(); val mine = myScenes.orEmpty()
            val hits = remember(sceneIndex, myScenes, sceneQuery) { Scenes.search(index, mine, sceneQuery) }
            val discover by SceneHold.discover.collectAsState()
            fun others() { scope.launch { SceneHold.discover.value = Kinds.discover(index, mine, if (guest) emptySet() else db.scenePlays().all().first().mapTo(HashSet()) { it.sceneId }) } }
            // Once the index, the own radios (or word that they are not coming, or none to come) and the counts are here.
            LaunchedEffect(sceneIndex, myScenes != null || scenesFailed || !ownRadios, plays != null) { if (discover.isEmpty() && index.isNotEmpty() && (myScenes != null || scenesFailed || !ownRadios) && plays != null) others() }
            val page = remember(sceneIndex, myScenes, plays, discover) {
                val own = mine.associateBy { it.id }; val byId = index.associateBy { it.id }
                if (index.isEmpty()) dev.bandpass.ui.RadioPage() else dev.bandpass.ui.RadioPage(Scenes.own(index, mine), Scenes.usual(index, mine, plays.orEmpty()),
                    discover.mapNotNull { byId[it]?.hit(own[it]) }, Kinds.GROUPS.map { it to Kinds.rows(index, mine, it, each = 0) })
            }
            val line = if (scenesRefused) Like.line(LikeOutcome.None.Refused) else Scenes.line(sceneAtlas, myScenes, sceneQuery, hits.size)
            RadioScreen(
                RadioState(sceneQuery, hits, line, scenesFailed && !scenesRefused && (sceneIndex == null || (ownRadios && myScenes == null)), enabled = sceneAtlas == true, air = onAir,
                    nothing = sceneAtlas == true && hits.isEmpty() && Scenes.words(sceneQuery).isNotEmpty(), page = page),
                radioPress, onBack = { n.popBackStack() }, onType = { SceneHold.query.value = it }, onRetry = { loadScenes() },
                onYours = { n.navigate("radio/yours") }, onOthers = { others() },
                onKind = { n.navigate("radio/kind/${Kinds.ALL.indexOf(it)}") }, onGroup = { n.navigate("radio/group/$it") },
                onLogIn = if (guest) ({ login.launch(Intent(context, LoginActivity::class.java)) }) else null,
            )
        }
        if (!guest) composable("radio/yours") {
            if (connected == null) { LaunchedEffect(Unit) { n.popBackStack() }; return@composable }
            androidx.compose.runtime.CompositionLocalProvider(dev.bandpass.ui.LocalTravel provides (shared to this)) {
                dev.bandpass.ui.YourRadiosScreen(remember(sceneIndex, myScenes) { Scenes.own(sceneIndex?.scenes.orEmpty(), myScenes.orEmpty()) }, onAir, radioPress) { n.popBackStack() }
            }
        }
        radioPage("radio/group/{name}") { entry ->
            dev.bandpass.ui.GroupScreen(entry.arguments?.getString("name").orEmpty(), sceneIndex?.scenes.orEmpty(), myScenes.orEmpty(), onAir, radioPress,
                onBack = { n.popBackStack() }, onKind = { n.navigate("radio/kind/${Kinds.ALL.indexOf(it)}") })
        }
        radioPage("radio/kind/{i}?sub={sub}", listOf(navArgument("sub") { type = NavType.StringType; nullable = true; defaultValue = null })) { entry ->
            val kind = Kinds.ALL.getOrNull(entry.arguments?.getString("i")?.toIntOrNull() ?: -1) ?: return@radioPage
            dev.bandpass.ui.KindScreen(kind, sceneIndex?.scenes.orEmpty(), myScenes.orEmpty(), onAir, radioPress, onBack = { n.popBackStack() }, onGroup = { n.navigate("radio/group/${kind.group}") }, first = entry.arguments?.getString("sub"))
        }
        // Spec 032 AC-7: a scene's list, For you's screen under the scene's name and sentence. Owned albums stay in (feature spec).
        radioPage("scene/{id}") { entry ->
            val id = entry.arguments?.getString("id")?.toLongOrNull() ?: return@radioPage
            // Logged in and not connected, or a guest: the list and its play, and nothing that needs the fan's token or record.
            val state = connected?.takeIf { !guest }
            LaunchedEffect(id) { if (SceneHold.list.value?.id != id) openScene(id) }
            val list = sceneList?.takeIf { it.id == id }
            val named = sceneIndex?.scenes?.firstOrNull { it.id == id }
            val name = named?.name ?: myScenes?.firstOrNull { it.id == id }?.name ?: list?.name?.ifEmpty { null } ?: "Radio"
            val own = myScenes?.firstOrNull { it.id == id }
            val hit = named?.hit(own) ?: SceneHit(id, name, "", own != null, own?.count ?: 0)
            val playingKey = player?.ref?.releaseKey
            val order by SceneHold.order.collectAsState()
            val view = recsView(list?.let { Scenes.order(it.rows, order.first, it.released, order.second) }.orEmpty(), sceneSelection, emptySet(), playingKey)
            // 036 decision 4: the radios' one setting; picks asked as the list is drawn, and no group in a radio's own sheet. A guest asks none.
            dev.bandpass.ui.rememberPicks(pickBook, state?.fanId, radioAsk(id)?.takeIf { !guest }, remember(list) { list?.rows.orEmpty().filter { it.type == "a" }.map { it.key } })
            RecList(
                RecsState(name, if (scenesRefused) RecStanding(Like.line(LikeOutcome.None.Refused), list = false) else Scenes.standing(list, sceneListFailed, "", view.drawable),
                    view, sceneSelection, announce = true, key = "scene/$id", choices = SceneOrder.entries.map { it.label }, chosen = order.first.ordinal),
                // Random again is a new shuffle; the others are one order each.
                onChoose = { i -> SceneHold.order.value = SceneOrder.entries[i] to kotlin.random.Random.nextInt() },
                heart = { r -> if (!guest) heartOf(r.key, r.type, r.itemId, r.bandId, r.title)() },
                onShare = { r -> share(TrackRef(r.bandId, r.type, r.itemId, r.trackId, r.title, r.artist, lead = true)) },
                playing = playingKey, starting = starting,
                onBack = { n.popBackStack() }, onRetry = { openScene(id) },
                onSelect = { f -> SceneHold.selection.value = f(sceneSelection) },
                onOpen = { r -> n.navigate("album/${r.type}/${r.itemId}/${r.bandId}?track=${r.trackId}") },
                onPlay = { r -> startScene(id, name, view.rows.map { it.row }.dropWhile { it.key != r.key }, r.key) },
                onQueue = { r -> addToQueue(r.type, r.itemId, r.bandId, r.title, Origins.SCENE, id to name) },
                head = { focus -> dev.bandpass.ui.RadioHead(hit, onAir, focus, onKind = { n.navigate("radio/kind/${Kinds.ALL.indexOf(hit.place.kind)}?sub=${android.net.Uri.encode(hit.place.sub)}") }) {
                    if (onAir.playing == id) radioPress.play(hit) else playScene(hit, list?.let { view.rows.map { e -> e.row } })
                } },
                onMarkHeard = { r -> scope.launch { db.play().heard(listOf(dev.bandpass.data.Heard(r.key, System.currentTimeMillis()))) } },
                onHide = if (state == null || state.negOther) null else { r -> hide(r) },
                onLike = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.itemId, 0, r.title, r.artist)) } },
                guest = guest,
            )
        }
    }

    // Pages leave room under them for the mini player only while it is drawn (the condition below, where MiniPlayer is).
    androidx.compose.runtime.CompositionLocalProvider(dev.bandpass.ui.LocalPlayerShown provides (player?.ref != null && !expanded && !queueOpen && mode != null && mode != LoginRules.Shown.LogInAgain),
        dev.bandpass.ui.LocalStripRoom provides stripRoom) {
    Box(Modifier.fillMaxSize().tideBackground(running = !expanded && !queueOpen, lines = coverLines)) {
        if (mode == null) Unit else if (mode == LoginRules.Shown.LogInAgain) {
            LapsedScreen(onLogIn = { login.launch(Intent(context, LoginActivity::class.java)) }, onListen = { listening = true })
        } else androidx.compose.runtime.CompositionLocalProvider(dev.bandpass.ui.LocalSounding provides (player?.playing == true || player?.starting == true)) { androidx.compose.animation.SharedTransitionLayout { if (guest) NavHost(guestNav, startDestination = "radio") { radioPages(guestNav, this@SharedTransitionLayout) } else NavHost(nav, startDestination = "home") {
            composable("home") {
                val held by db.feed().all().collectAsState(emptyList())
                val heard by db.play().heardFlow().collectAsState(emptyList())
                val mine by db.mine().flow().collectAsState(emptyList())
                val followed by db.following().flow().collectAsState(emptyList())
                val heardSet = heard.toSet()
                val items = held
                // 021 AC-1: the For you card, while connected. Its count and its Play follow the screen's filters.
                val recRows by db.recs().all().collectAsState(emptyList())
                val recSelection by settings.recSelection.collectAsState(RecSelection())
                val recs = recsView(recRows, recSelection, remember(mine) { mine.mapTo(HashSet()) { it.key } }, player?.ref?.releaseKey)
                val forYou = connected?.let { state ->
                    val standing = Recs.standing(state, recs.drawable, System.currentTimeMillis())
                    val unheard = recs.counts.unheard
                    ForYouCard(
                        note = standing.note ?: "Loading…".takeIf { standing.loading },
                        count = when {
                            !standing.list -> null
                            recs.total == 0 -> "Nothing left in this list. It is rebuilt every night."
                            recSelection.filtered -> "${recs.shown} of ${recs.total} albums"
                            unheard == 1 -> "1 unheard"
                            else -> "$unheard unheard"
                        },
                        covers = recs.rows.take(3).map { TrackRef.artUrl(it.row.artId, 16) }, canPlay = standing.list && recs.rows.isNotEmpty(),
                    )
                }
                // 036: Home plays both lists from their tiles, so their picks are asked here too, not only once a list is opened.
                startFor(dev.bandpass.feed.PickList.ForYou, remember(recRows) { recRows.filter { it.type == "a" }.map { it.key } })
                startFor(dev.bandpass.feed.PickList.Feed, remember(items) { items.filter { it.type == "a" }.map { it.key } })
                // Direction C: the week line, read from the heard record and the lists' own dates.
                val weekStarts = remember { dev.bandpass.ui.Weeks.starts(System.currentTimeMillis()) }
                val heardTimes by remember { db.play().heardAlbumTimes(weekStarts.first()) }.collectAsState(emptyList())
                val hearted by remember { db.collection().heartedSince(weekStarts.last() / 1000) }.collectAsState(0)
                val bought by remember { db.collection().boughtSince(weekStarts.last() / 1000) }.collectAsState(0)
                val heardTotal by remember { db.play().heardAlbumCount() }.collectAsState(0)
                val months = remember { dev.bandpass.ui.Weeks.months(weekStarts) }
                HomeScreen(
                    HomeState(FeedModel.age(prefs.refreshedAt, System.currentTimeMillis(), feedStatus == Status.Loading), items.count { !Ranking.heard(it.key, it.albumId, heardSet) },
                        items.take(3).map { TrackRef.artUrl(it.artId, 16) }, mine.count { it.owned }, mine.count { !it.owned }, followed.size, allPlaylists.size, forYou,
                        // 027 AC-11: the links are offered only while a token is there, as Like this is.
                        recent = if (connected == null) 0 else recent.size,
                        week = dev.bandpass.ui.WeekStats(hearted, bought, dev.bandpass.ui.Weeks.counts(heardTimes, weekStarts), months),
                        heardTotal = heardTotal,
                        fans = dev.bandpass.ui.FansCard(when {
                            connected == null -> "Not connected"
                            allFans.isEmpty() -> "None yet"
                            fansLeft.isEmpty() -> "All gone through"
                            else -> "${fansLeft.size} to go"
                        }, fansLeft.filter { it.imageId > 0 }.take(3).map { dev.bandpass.ui.imageUrl(it.imageId, 9) }),
                        radio = true, radioOn = onAir.playing != null),
                    onFans = { nav.navigate("fans") },
                    // Opened from here Radio starts over: its own page, and three others to discover (034 AC-2).
                    onRadio = { SceneHold.query.value = ""; SceneHold.discover.value = emptyList(); SceneHold.plays.value = null; nav.navigate("radio") },
                    onForYou = { nav.navigate("foryou") },
                    onPlayForYou = { play(recRefs(recs.rows.map { it.row }), "Playing from For you", recs.rows.firstOrNull()?.row?.key ?: "foryou") },
                    onFeed = { nav.navigate("feed") },
                    onPlayFeed = { play(feedRefs(items.filter { !Ranking.heard(it.key, it.albumId, heardSet) }), "Playing from your feed", "feed") },
                    onAdmin = { nav.navigate("admin") },
                    onOwned = { nav.navigate("collection/Owned") }, onWishlist = { nav.navigate("collection/Wishlist") },
                    onFollowing = { nav.navigate("following") }, onSearch = { nav.navigate("search") },
                    onPlaylists = { nav.navigate("collection/Playlists") }, onRecent = { nav.navigate("recent") }, onHistory = { nav.navigate("history") },
                )
            }
            composable("fans") {
                // Spec 030: the fans come with the list, so this screen asks for it as For you's does (at most once a minute).
                LaunchedEffect(Unit) { Bandpass.sync(context).list() }
                val away = allFans.isEmpty() && connected?.recsStanding == dev.bandpass.sync.SyncState.UNREACHABLE
                dev.bandpass.ui.FansScreen(if (connected == null) emptyList() else fansLeft,
                    when {
                        connected == null -> "Connect to the Bandpass server in Settings to see fans to follow."
                        away -> Net.away("The server did not answer")
                        allFans.isEmpty() -> null
                        else -> "You have gone through every fan on this list. A new one comes with the next night."
                    },
                    onBack = { nav.popBackStack() },
                    onOpen = { f -> nav.navigate("fan/${f.fanId}") },
                    onRemove = ::hideFan,
                    onRetry = if (away) ({ scope.launch { Bandpass.sync(context).list(force = true) } }) else null)
            }
            // Spec 030 AC-8: a fan from Fans to follow, their purchases read a hundred a press as the person, held for the visit only.
            composable("fan/{id}", listOf(navArgument("id") { type = NavType.LongType })) { entry ->
                val id = entry.arguments!!.getLong("id")
                val pick = allFans.firstOrNull { it.fanId == id }
                if (pick == null) { LaunchedEffect(Unit) { nav.popBackStack() }; return@composable }
                // Kept on the device under the fan's own list (AC-8): an album and back, or a later open, starts from what was read.
                val list = CollectionStore.fanList(id)
                val rows by remember(list) { db.collection().flow(list) }.collectAsState(emptyList())
                val readState by remember(list) { db.collection().readFlow(list) }.collectAsState(null)
                var status by remember { mutableStateOf<Status>(Status.Loading) }
                var reading by remember { mutableStateOf<Int?>(null) }
                val local = rememberCoroutineScope()
                var readJob by remember { mutableStateOf<Job?>(null) }
                fun run(block: suspend () -> Failure?) {
                    if (readJob?.isActive == true) return
                    readJob = local.launch {
                        status = Status.Loading
                        val f = try { block() } finally { reading = null }
                        if (f == Failure.LoggedOut) Session.lapsed()
                        status = statusOf(f)
                    }
                }
                // Downloaded whole on the first open, a hundred a call at the press pace, the count on a loading page; Stop keeps what landed and
                // Download the rest runs it again (the person, 2026-12-05). Inside the week a later open reads newest back.
                fun download() = run { CollectionStore(db).openFan(Bandpass.press(context), id) { reading = it } }
                LaunchedEffect(id) { CollectionStore(db).sweepFans(); download() }
                val mine by db.mine().flow().collectAsState(emptyList())
                val heard by db.play().heardFlow().collectAsState(emptyList())
                val following by settings.following.collectAsState(emptySet())
                val buyerRows by db.cache().buyersFlow().collectAsState(emptyList())
                var sel by rememberSaveable(stateSaver = ListSelectionSaver) { mutableStateOf(ListSelection()) }
                val owned = remember(mine) { mine.filter { it.owned }.map { it.key }.toSet() }
                val tasteKeys = remember(rows) { rows.map { Taste.key(it.key, it.type, it.albumId) }.distinct() }
                val taste = tasteFor(tasteKeys, sel.order == ListOrder.Taste) { sel = sel.copy(order = ListOrder.Taste, reversed = false) }
                val origin = if (sel.order == ListOrder.Taste) Origins.taste(Origins.FAN) else Origins.FAN
                val start = startFor(dev.bandpass.feed.PickList.Fan, tasteKeys.filter { it.startsWith("a") })
                val heardSet = remember(heard) { heard.toSet() }
                val scenes = scenesFor(tasteKeys, owner = id)
                val known = remember(owned, heardSet, following, buyerRows, taste.scores, scenes.on) { Known(owned, heardSet, following, SlowOrder.known(buyerRows), taste.scores, scenes.on) }
                val ranked = remember(rows, sel, known) { ListRanking.rank(rows, sel, known) }
                var slowJob by remember { mutableStateOf<Job?>(null) }
                var slow by remember { mutableStateOf<Reading?>(null) }
                var moreToRead by remember { mutableStateOf(0) }
                fun readSlow(order: ListOrder) {
                    val missing = SlowOrder.missing(rows, order, buyerRows.map { it.key }.toSet())
                    if (missing.isEmpty()) { moreToRead = 0; return }
                    val of = minOf(SlowOrder.PER_PRESS, missing.size)
                    slowJob?.cancel()
                    slowJob = local.launch {
                        slow = Reading(0, of)
                        try { val r = SlowOrder.read(Bandpass.background(context), db, missing) { slow = Reading(it, of) }; moreToRead = r.left; status = statusOf(r.failure) }
                        finally { slow = null }
                    }
                }
                fun refs(from: List<dev.bandpass.data.CollectionRow>) = started(from.filter { !it.preorder && it.featuredTrackId > 0 }
                    .map { TrackRef(it.bandId, it.type, it.itemId, it.featuredTrackId, it.title, it.artist, it.artId, lead = true, albumId = it.albumId, origin = origin) }, dev.bandpass.feed.PickList.Fan)
                dev.bandpass.ui.FanPageScreen(
                    dev.bandpass.ui.FanPageState(pick.name, pick.username, pick.imageId, ranked.items, status, readState?.complete == false, rows.size, ranked.counts, sel, taste.note, slow, moreToRead, reading, pick.bought, scenes.ui, start),
                    playing = player?.ref?.releaseKey, starting = starting, now = System.currentTimeMillis(),
                    onBack = { nav.popBackStack() },
                    onFollow = { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://bandcamp.com/${pick.username}")).addCategory(Intent.CATEGORY_BROWSABLE)) },
                    onOpen = { r -> nav.navigate("album/${r.type}/${r.itemId}/${r.bandId}?track=${r.featuredTrackId}") },
                    onPlay = { r -> play(refs(ranked.items.dropWhile { it.key != r.key }), "Playing from ${pick.name}", r.key) },
                    onMore = ::download,
                    heart = { r -> heartOf(r.key, r.type, r.itemId, r.bandId, r.title)() },
                    isHeard = { r -> Ranking.heard(r.key, r.albumId, heardSet) },
                    onSelect = { f ->
                        val next = f(sel)
                        if (next.order == ListOrder.Taste && sel.order != ListOrder.Taste) taste.choose()
                        else { if (next.order != ListOrder.Taste) taste.clear(); val changed = next.order != sel.order; sel = next; if (changed) readSlow(next.order) }
                    },
                    onPlayAll = { play(refs(ranked.items), "Playing from ${pick.name}", ranked.items.firstOrNull()?.key ?: "fan") },
                    onShare = { r -> share(TrackRef(r.bandId, r.type, r.itemId, r.featuredTrackId, r.title, r.artist, lead = true)) },
                    onMarkHeard = { r -> scope.launch { db.play().heard(listOf(dev.bandpass.data.Heard(r.key, System.currentTimeMillis()))) } },
                    onLike = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.itemId, r.albumId, r.title, r.artist)) } },
                    onTasteRetry = taste.choose, onStop = { readJob?.cancel(); slowJob?.cancel() }, onReadNext = { readSlow(sel.order) },
                )
            }
            composable("history") {
                val rows by remember { db.play().history() }.collectAsState(emptyList())
                dev.bandpass.ui.HistoryScreen(rows, System.currentTimeMillis(), onBack = { nav.popBackStack() },
                    onOpen = { r -> r.bandId?.let { band -> nav.navigate("album/a/${r.key.drop(1)}/$band") } })
            }
            // Spec 027 AC-11: the links to the last Like this lists. Opening one asks the server again, as a press does.
            composable("recent") {
                val ask = likeThis
                if (ask == null) { LaunchedEffect(Unit) { nav.popBackStack() }; return@composable }
                RecentScreen(recent, System.currentTimeMillis(), onBack = { nav.popBackStack() }, onOpen = { ask(LikeLinks.seed(it)) })
            }
            composable("feed") {
                val items by db.feed().all().collectAsState(emptyList())
                val runs by db.feed().runsFlow().collectAsState(emptyList())
                val heard by db.play().heardFlow().collectAsState(emptyList())
                val following by settings.following.collectAsState(emptySet())
                val selection by settings.selection.collectAsState(Selection())
                val mine by db.mine().flow().collectAsState(emptyList())
                val buyerRows by db.cache().buyersFlow().collectAsState(emptyList())
                val fans by db.feed().fansFlow().collectAsState(emptyList())
                // Release dates only for the release-date order: one decode per held release, off the main thread.
                val releaseDates by produceState(emptyMap<String, Long>(), selection.order, items.size) {
                    if (selection.order == Order.Released) value = withContext(Dispatchers.Default) { FeedModel.releaseDates(db.cache().releases()) }
                }
                // 026: the feed's items inside its range are what Your taste is asked by; a filter narrows what is drawn, not what is scored.
                val tasteKeys = remember(items, selection.range) {
                    val floor = if (selection.range == Range.All) Long.MIN_VALUE else System.currentTimeMillis() / 1000 - selection.range.seconds
                    items.filter { it.newestStoryDate >= floor }.map { Taste.key(it.key, it.type, it.albumId) }.distinct()
                }
                val taste = tasteFor(tasteKeys, selection.order == Order.Taste) { scope.launch { settings.selection(selection.copy(order = Order.Taste, reversed = false)) } }
                val feedOrigin = if (selection.order == Order.Taste) Origins.taste(Origins.FEED) else Origins.FEED
                val scenes = scenesFor(tasteKeys)
                val facts = remember(mine, heard, following, buyerRows, releaseDates, taste.scores, scenes.on) {
                    Facts(System.currentTimeMillis() / 1000, owned = mine.filter { it.owned }.map { it.key }.toSet(), heard = heard.toSet(), followedFans = following,
                        buyers = SlowOrder.known(buyerRows), releaseDates = releaseDates, taste = taste.scores, scenes = scenes.on)
                }
                val playingKey = player?.ref?.releaseKey
                // Ranking 1,500 stories on every press made a fifth of the frames late (measured 2026-11-03): it runs off the main thread, the last list showing meanwhile.
                var view by remember { mutableStateOf(FeedModel.view(emptyList(), emptyList(), selection, facts)) }
                LaunchedEffect(items, runs, selection, facts, playingKey) {
                    view = withContext(Dispatchers.Default) { FeedModel.view(items, runs, selection, facts.copy(playing = playingKey)) }
                }
                val rows = view.entries.filterIsInstance<FeedEntry.Row>().map { it.item }
                FeedScreen(
                    FeedState(view, FeedModel.age(prefs.refreshedAt, System.currentTimeMillis()), feedStatus, selection,
                        fanNames = fans.associate { it.fanId to it.name }, fanImages = fans.associate { it.fanId to it.imageId }, walk = walk, taste = taste.note, scenes = scenes.ui,
                        start = startFor(dev.bandpass.feed.PickList.Feed, tasteKeys.filter { it.startsWith("a") })),
                    onTasteRetry = taste.choose,
                    heart = { e -> heartOf(e.item.key, e.item.type, e.item.itemId, e.item.bandId, e.item.title)() },
                    playing = playingKey, starting = starting,
                    onBack = { nav.popBackStack() }, onRefresh = { scope.launch { refresh(pressed = true) } },
                    onRetry = { retryWalk?.invoke() ?: scope.launch { refresh(pressed = true) } },
                    onSelect = { f ->
                        val next = f(selection)
                        // 026 AC-4: Your taste is taken once its scores land; until then the feed keeps the order it is in.
                        if (next.order == Order.Taste && selection.order != Order.Taste) taste.choose() else {
                            if (next.order != Order.Taste) taste.clear()
                            scope.launch { settings.selection(next) }
                            // A range reaching past what is held walks back at the background pace (AC-10); the store says when it is held already.
                            if (next.range != selection.range && next.range != Range.All) startWalk { p ->
                                withFan { fan -> FeedStore(db).reach(Bandpass.background(context), fan, System.currentTimeMillis() / 1000 - next.range.seconds, progress = p) }
                            }
                        }
                    },
                    onRebuild = {
                        val now = System.currentTimeMillis() / 1000
                        val floor = if (selection.range == Range.All) runs.lastOrNull()?.oldest ?: (now - 30 * 86_400L) else now - selection.range.seconds
                        startWalk { p -> withFan { fan -> FeedStore(db).rebuild(Bandpass.background(context), fan, floor, progress = p) } }
                    },
                    onStop = { walkJob?.cancel() },
                    onOpen = { e -> nav.navigate(dev.bandpass.ui.FeedModel.albumRoute(e.item)) },
                    onPlay = { e -> play(feedRefs(rows.dropWhile { it.key != e.item.key }, feedOrigin), "Playing from your feed", e.item.key) },
                    onShare = { e -> share(TrackRef(e.item.bandId, e.item.type, e.item.itemId, e.item.featuredTrackId, e.item.title, e.item.artist, lead = true)) },
                    // The person, 2026-11-17: a row marked heard by hand, to correct the record; Unheard only then hides it.
                    onMarkHeard = { e -> scope.launch { db.play().heard(listOf(dev.bandpass.data.Heard(e.item.key, System.currentTimeMillis()))) } },
                    onLoad = { run -> scope.launch { feedRun { withFan { fan -> FeedStore(db).load(Bandpass.press(context), fan, run) } } } },
                    onLike = likeThis?.let { ask -> { e -> ask(LikeSeed.release(e.item.type, e.item.itemId, e.item.albumId, e.item.title, e.item.artist)) } },
                )
            }
            // Spec 021: the server's nightly list. Drawing it asks Bandcamp for nothing; a press does (AC-3).
            composable("foryou") {
                val state = connected
                if (state == null) { LaunchedEffect(Unit) { nav.popBackStack() }; return@composable }
                val rows by db.recs().all().collectAsState(emptyList())
                val selection by settings.recSelection.collectAsState(RecSelection())
                // Owned and wished as they were when the screen opened: a row hearted here stays until it is opened again (item 5).
                val mineAtOpen by produceState<Set<String>?>(null) { value = db.mine().flow().first().mapTo(HashSet()) { it.key } }
                // The screen's open asks the server for the list, a minute apart at most; Retry is the same ask.
                LaunchedEffect(Unit) { Bandpass.sync(context).list() }
                val playingKey = player?.ref?.releaseKey
                // One frame or two of the bare background until the snapshot is read: drawing before it would flash what is owned, or a "Loading" that is not true.
                val mine = mineAtOpen ?: return@composable
                val scenes = scenesFor(remember(rows) { rows.map { it.key } }, owner = "foryou")
                val view = recsView(rows, selection, mine, playingKey, scenes.on)
                // Retry asks at once and says so until the answer (the audit, 2026-12-14).
                var asking by remember { mutableStateOf(false) }
                val standing = Recs.standing(state, view.drawable, System.currentTimeMillis()).let { if (asking && !it.list) RecStanding(null, list = false, loading = true) else it }
                RecList(
                    RecsState("For you", standing, view, selection, scenes = scenes.ui, start = startFor(dev.bandpass.feed.PickList.ForYou, remember(rows) { rows.filter { it.type == "a" }.map { it.key } })),
                    heart = { r -> heartOf(r.key, r.type, r.itemId, r.bandId, r.title)() },
                    onShare = { r -> share(TrackRef(r.bandId, r.type, r.itemId, r.trackId, r.title, r.artist, lead = true)) },
                    playing = playingKey, starting = starting,
                    onBack = { nav.popBackStack() }, onRetry = { if (!asking) scope.launch { asking = true; try { Bandpass.sync(context).list(force = true) } finally { asking = false } } },
                    onSelect = { f -> scope.launch { settings.recSelection(f(selection)) } },
                    onOpen = { r -> nav.navigate("album/${r.type}/${r.itemId}/${r.bandId}?track=${r.trackId}") },
                    onPlay = { r -> play(recRefs(view.rows.map { it.row }.dropWhile { it.key != r.key }), "Playing from For you", r.key) },
                    onQueue = { r -> addToQueue(r.type, r.itemId, r.bandId, r.title, Origins.FOR_YOU) },
                    onMarkHeard = { r -> scope.launch { db.play().heard(listOf(dev.bandpass.data.Heard(r.key, System.currentTimeMillis()))) } },
                    // A set made as another fan takes no hide (AC-15), so its rows do not swipe.
                    onHide = if (state.negOther) null else { r -> hide(r) },
                    onLike = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.itemId, 0, r.title, r.artist)) } },
                )
            }
            radioPages(nav, this@SharedTransitionLayout)
            // Spec 020 slice B: Like this. 021's list screen under the seed's own heading; drawing it asks Bandcamp for nothing.
            // Spec 027 AC-11: each list is its own screen, at its link record's id.
            composable(LIKE_ROUTE, LIKE_ARGS) { entry ->
                val id = entry.arguments!!.getString("id")!!
                // Nothing of a list is kept (027 AC-6): the one in memory is the last one asked for. A screen it is not for (Back to a
                // list under another, a screen restored) asks the server again from its record; with the record or the token gone, it leaves.
                LaunchedEffect(id) {
                    if (Like.shown(Liking.list.value, id) != LikeShown.Other) return@LaunchedEffect
                    val link = links.one(id)?.takeIf { settings.sync.first() != null }
                    if (link == null) nav.popBackStack() else startLike(id, LikeLinks.seed(link))
                }
                // This screen's own list, held on its way out too, when the one in memory is already the next screen's.
                val own = remember { arrayOfNulls<LikeList>(1) }
                // A link's screen whose seed had a record already gives way to that record's screen.
                val moved = (Like.shown(like, id) as? LikeShown.Moved)?.to
                LaunchedEffect(moved) { if (moved != null) nav.showLike(moved, from = id) }
                like?.takeIf { it.id == id }?.let { own[0] = it }
                val l = own[0] ?: return@composable
                val state = connected
                val playingKey = player?.ref?.releaseKey
                // Spec 026 AC-8, AC-9: the list's own order, or the fan's taste over the whole answer, cut again once sorted.
                val order by Liking.order.collectAsState()
                val tasteKeys = remember(l.page) { l.page?.items.orEmpty().filter { it.type == "a" }.map { it.key } }
                val likeSeeds = remember(l.seed) { l.seed?.seeds.orEmpty().map { (type, sid) -> "$type$sid" } }
                val taste = tasteFor(tasteKeys, order.taste) { Liking.order.value = RecOrder(taste = true) }
                val rows = remember(l.rows, l.page, l.seed, order, taste.scores, likeOwned) {
                    val page = l.page; val seed = l.seed
                    if (order.taste && page != null && seed != null) Like.rows(page, seed, likeOwned, taste.scores, order.reversed) else l.rows
                }
                val scenes = scenesFor(remember(rows) { rows.map { it.key } }, owner = entry.id)
                val view = recsView(rows, likeSelection, likeOwned, playingKey, scenes.on)
                RecList(
                    RecsState(l.heading, Like.standing(l, view.total, System.currentTimeMillis()), view, likeSelection, announce = true, key = entry.id, order = order, taste = taste.note, scenes = scenes.ui,
                        start = startFor(dev.bandpass.feed.PickList.Like, tasteKeys, likeSeeds)),
                    onOrder = { wanted -> when {
                        !wanted -> { taste.clear(); Liking.order.value = RecOrder() }
                        order.taste -> Liking.order.value = order.copy(reversed = !order.reversed)
                        else -> taste.choose()
                    } },
                    onTasteRetry = taste.choose,
                    heart = { r -> heartOf(r.key, r.type, r.itemId, r.bandId, r.title)() },
                    onShare = { r -> share(TrackRef(r.bandId, r.type, r.itemId, r.trackId, r.title, r.artist, lead = true)) },
                    playing = playingKey, starting = starting,
                    onBack = { nav.popBackStack() },
                    onRetry = { val s = l.seed; val link = l.link; if (s != null) startLike(id, s) else if (link != null) likeLink(link, id) },
                    onSelect = { f -> Liking.selection.value = f(likeSelection) },
                    onOpen = { r -> nav.navigate("album/${r.type}/${r.itemId}/${r.bandId}?track=${r.trackId}") },
                    // A play from the list says the engine and the order it is in (027 AC-21), never the seed.
                    onPlay = { r -> play(recRefs(view.rows.map { it.row }.dropWhile { it.key != r.key }, order.origin, dev.bandpass.feed.PickList.Like, likeSeeds), "Playing from Like this", r.key) },
                    onQueue = { r -> addToQueue(r.type, r.itemId, r.bandId, r.title, order.origin) },
                    onMarkHeard = { r -> scope.launch { db.play().heard(listOf(dev.bandpass.data.Heard(r.key, System.currentTimeMillis()))) } },
                    onHide = if (state == null || state.negOther) null else { r -> hide(r) },
                    onLike = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.itemId, 0, r.title, r.artist)) } },
                )
            }
            composable("collection/{tab}") { entry ->
                var tab by rememberSaveable { mutableStateOf(CollectionTab.valueOf(entry.arguments!!.getString("tab")!!)) }
                if (tab == CollectionTab.Playlists) {
                    PlaylistsScreen(allPlaylists, onBack = { nav.popBackStack() }, onTab = { tab = it },
                        onCreate = { createPlaylist(it, emptyList()) }, onOpen = { nav.navigate("playlist/${it.id}") },
                        onRename = { p, name -> scope.launch { playlists.rename(p.id, name) } }, onDelete = { p -> scope.launch { playlists.delete(p.id) } },
                        onPin = { ids -> scope.launch { playlists.pin(ids) } })
                    return@composable
                }
                val kind = if (tab == CollectionTab.Owned) Collections.Kind.Owned else Collections.Kind.Wishlist
                val list = CollectionStore.listOf(kind)
                val rows by remember(list) { db.collection().flow(list) }.collectAsState(emptyList())
                val readState by remember(list) { db.collection().readFlow(list) }.collectAsState(null)
                val mine by db.mine().flow().collectAsState(emptyList())
                val heard by db.play().heardFlow().collectAsState(emptyList())
                val following by settings.following.collectAsState(emptySet())
                val buyerRows by db.cache().buyersFlow().collectAsState(emptyList())
                var sel by rememberSaveable(tab, stateSaver = ListSelectionSaver) { mutableStateOf(ListSelection()) }
                val tasteKeys = remember(rows) { rows.map { Taste.key(it.key, it.type, it.albumId) }.distinct() }
                val taste = tasteFor(tasteKeys, sel.order == ListOrder.Taste, owner = tab) { sel = sel.copy(order = ListOrder.Taste, reversed = false) }
                val scenes = scenesFor(tasteKeys, owner = tab)
                val pickList = if (tab == CollectionTab.Owned) dev.bandpass.feed.PickList.Owned else dev.bandpass.feed.PickList.Wishlist
                val start = startFor(pickList, tasteKeys.filter { it.startsWith("a") })
                val known = remember(mine, heard, following, buyerRows, taste.scores, scenes.on) {
                    Known(mine.filter { it.owned }.map { it.key }.toSet(), heard.toSet(), following, SlowOrder.known(buyerRows), taste.scores, scenes.on)
                }
                val ranked = remember(rows, sel, known) { ListRanking.rank(rows, sel, known) }
                val total = mine.count { it.owned == (tab == CollectionTab.Owned) }
                val local = rememberCoroutineScope()
                // The list's read and a slow order's reads are separate jobs: choosing an order never cancels the read (UX review).
                var slowJob by remember { mutableStateOf<Job?>(null) }
                var slow by remember { mutableStateOf<Reading?>(null) }
                var more by remember(tab) { mutableStateOf(0) }
                // Read when opened, never in the background (AC-16): whole the first time, then newest back; a read still
                // running from the last visit to this list goes on rather than starting again.
                fun load() {
                    if (collectionJob?.isActive == true && collectionList == list) return
                    collectionJob?.cancel()
                    collectionList = list
                    collectionStatus = Status.Ready
                    collectionJob = scope.launch {
                        // Not knowing who the person is says so, rather than leaving the page empty (the person, 2026-11-03).
                        val fan = when (val me = Who.fanId(Bandpass.press(context))) { is Got.Ok -> me.value; is Got.Fail -> { collectionStatus = statusOf(me.failure); return@launch } }
                        collectionStatus = Status.Ready
                        try {
                            // The summary's count, read now, not the screen's: the wishlist is read whole once a day while the two differ.
                            val listed = if (kind == Collections.Kind.Wishlist) db.mine().count(owned = false) else null
                            val f = CollectionStore(db).read(Bandpass.press(context), kind, fan, listed) { n -> collectionReading = Reading(n, maxOf(n, total)) }
                            if (f == Failure.LoggedOut) Session.lapsed()
                            collectionStatus = statusOf(f)
                        } finally { collectionReading = null }
                    }
                }
                LaunchedEffect(tab) { load() }
                // A slow order reads only on the person's choice, 800 a press, at the background pace (AC-17).
                fun readSlow(order: ListOrder) {
                    val missing = SlowOrder.missing(rows, order, buyerRows.map { it.key }.toSet())
                    if (missing.isEmpty()) { more = 0; return }
                    val of = minOf(SlowOrder.PER_PRESS, missing.size)
                    slowJob?.cancel()
                    slowJob = local.launch {
                        collectionJob?.join() // after the list's own read, never instead of it
                        slow = Reading(0, of)
                        try { val r = SlowOrder.read(Bandpass.background(context), db, missing) { slow = Reading(it, of) }; more = r.left; collectionStatus = statusOf(r.failure) }
                        finally { slow = null }
                    }
                }
                CollectionScreen(
                    CollectionState(tab, ranked.items, held = rows.size, total = total, counts = ranked.counts, selection = sel, status = collectionStatus,
                        reading = collectionReading, slow = slow, moreToRead = more, taste = taste.note, whole = readState?.complete == true, scenes = scenes.ui, start = start),
                    heart = { r -> WithShare(r.title, { share(TrackRef(r.bandId, r.type, r.itemId, r.featuredTrackId, r.title, r.artist, lead = true)) }) { heartOf(r.key, r.type, r.itemId, r.bandId, r.title, onOff = { db.collection().remove(list, r.key) })() } },
                    playing = player?.ref?.releaseKey, starting = starting,
                    onBack = { nav.popBackStack() }, onTab = { tab = it },
                    onSelect = { f ->
                        val next = f(sel)
                        // 026 AC-4: Your taste is taken once its scores land; any other order is taken at once.
                        if (next.order == ListOrder.Taste && sel.order != ListOrder.Taste) taste.choose()
                        else { if (next.order != ListOrder.Taste) taste.clear(); val changed = next.order != sel.order; sel = next; if (changed) readSlow(next.order) }
                    },
                    onTasteRetry = taste.choose,
                    onStop = { collectionJob?.cancel(); slowJob?.cancel() }, onReadNext = { readSlow(sel.order) }, onRetry = { load(); readSlow(sel.order) },
                    onOpen = { r -> nav.navigate("album/${r.type}/${r.itemId}/${r.bandId}?track=${r.featuredTrackId}") },
                    onArtist = { r -> nav.navigate("band/${r.bandId}") },
                    onPlay = { r ->
                        val from = ranked.items.dropWhile { it.key != r.key }.filter { !it.preorder && it.featuredTrackId > 0 }
                        val origin = (if (tab == CollectionTab.Owned) Origins.COLLECTION else Origins.WISHLIST).let { if (sel.order == ListOrder.Taste) Origins.taste(it) else it }
                        play(started(from.map { TrackRef(it.bandId, it.type, it.itemId, it.featuredTrackId, it.title, it.artist, it.artId, lead = true, albumId = it.albumId, origin = origin) }, pickList),
                            if (tab == CollectionTab.Owned) "Playing from your collection" else "Playing from your wishlist", r.key)
                    },
                    onLike = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.itemId, r.albumId, r.title, r.artist)) } },
                )
            }
            composable("album/{type}/{id}/{band}?track={track}", listOf(
                navArgument("type") { type = NavType.StringType }, navArgument("id") { type = NavType.LongType },
                navArgument("band") { type = NavType.LongType }, navArgument("track") { type = NavType.LongType; defaultValue = 0L },
            )) { entry ->
                val a = entry.arguments!!
                val type = a.getString("type")!!; val id = a.getLong("id"); val band = a.getLong("band"); val track = a.getLong("track")
                var release by remember { mutableStateOf<Release?>(null) }
                var status by remember { mutableStateOf<Status>(Status.Loading) }
                suspend fun load() {
                    status = Status.Loading
                    db.cache().release("$type$id")?.let { release = Json.decodeFromString(Release.serializer(), it.projection) }
                    // The album refreshes on open (impl-spec, Rate): the cache draws at once, Bandcamp's answer replaces it.
                    val r = Releases.fetch(Bandpass.press(context), type, id, band)
                    status = when (r) {
                        is Got.Fail -> statusOf(r.failure)
                        is Got.Ok -> when (val p = Releases.parse(r.value)) {
                            is Got.Ok -> {
                                db.cache().putRelease(ReleaseRow(p.value.key, Json.encodeToString(Release.serializer(), p.value), System.currentTimeMillis()))
                                release = Tracks.wholeOf(db, Bandpass.press(context), p.value, band)
                                Status.Ready
                            }
                            is Got.Fail -> Status.Changed
                        }
                    }
                }
                LaunchedEffect(type, id) { load() }
                val r = release
                val plays by db.play().playsFor(r?.tracks?.map { it.id } ?: emptyList()).collectAsState(emptyList())
                fun refs(rel: Release) = rel.tracks.filter { it.streamable }.map { TrackRef(rel.bandId.takeIf { it > 0 } ?: band, rel.type, rel.id, it.id, it.title, rel.artist, rel.artId, rel.title) }
                AlbumScreen(
                    AlbumState(r, status, track.takeIf { it > 0 } ?: id.takeIf { type == "t" } ?: 0, player?.ref?.trackId, starting?.removePrefix("track")?.toLongOrNull(), plays.associate { it.trackId to it.count }),
                    albumHeart = { if (r != null) WithShare("${r.title}, album", { share(TrackRef(band, r.type, r.id, 0, r.title, r.artist, lead = true)) }) { heartOf(r.key, r.type, r.id, band, "${r.title}, album")() } },
                    trackHeart = { tid, name -> WithShare(name, { r?.let { rel -> share(TrackRef(band, rel.type, rel.id, tid, name.removeSuffix(", track"), rel.artist)) } }) { heartOf("t$tid", "t", tid, band, name)() } },
                    onBack = { nav.popBackStack() },
                    onPlayAll = { r?.let { playInQueue(refs(it), "Playing ${it.title}", "track${it.tracks.firstOrNull()?.id}") } },
                    onPlayTrack = { tid -> r?.let { rel -> playInQueue(refs(rel).dropWhile { it.trackId != tid }, "Playing ${rel.title}", "track$tid") } },
                    onRetry = { if (status != Status.Loading) scope.launch { load() } },
                    onArtist = { r?.let { nav.navigate("band/${it.bandId.takeIf { b -> b > 0 } ?: band}") } },
                    onAddAlbum = { r?.let { rel -> refs(rel).takeIf { it.isNotEmpty() }?.let { adding = rel.title to it } } },
                    onAddTrack = { tid -> r?.let { rel -> refs(rel).filter { it.trackId == tid }.takeIf { it.isNotEmpty() }?.let { adding = it.single().title to it } } },
                    onLike = likeThis?.let { ask -> { r?.let { rel -> ask(LikeSeed.release(rel.type, rel.id, rel.albumId, rel.title, rel.artist)) } } },
                )
            }
            composable("band/{id}", listOf(navArgument("id") { type = NavType.LongType })) { entry ->
                val bandId = entry.arguments!!.getLong("id")
                var read by remember { mutableStateOf(BandRead(null, null)) }
                var label by remember { mutableStateOf<String?>(null) }
                var status by remember { mutableStateOf<Status>(Status.Loading) }
                suspend fun load() {
                    status = Status.Loading
                    read = BandStore(db).band(Bandpass.press(context), bandId)
                    status = read.failure?.let(::statusOf) ?: Status.Ready
                    // The artist's line names the label of its newest release: one release read, kept in the release cache.
                    val b = read.band
                    if (b?.kind == Bands.Kind.Artist) label = b.releases.firstOrNull()?.let { releaseOf(it.type, it.id, it.bandId)?.label }
                }
                LaunchedEffect(bandId) { load() }
                val mine by db.mine().flow().collectAsState(emptyList())
                val heard by db.play().heardFlow().collectAsState(emptyList())
                val following by settings.following.collectAsState(emptySet())
                val buyerRows by db.cache().buyersFlow().collectAsState(emptyList())
                var sel by rememberSaveable(stateSaver = ListSelectionSaver) { mutableStateOf(ListSelection()) }
                val owned = remember(mine) { mine.filter { it.owned }.map { it.key }.toSet() }
                val items = remember(read.band) { read.band?.releases.orEmpty().map(::BandItem) }
                val tasteKeys = remember(items) { items.map { Taste.key(it.key, it.type, it.albumId) }.distinct() }
                val taste = tasteFor(tasteKeys, sel.order == ListOrder.Taste) { sel = sel.copy(order = ListOrder.Taste, reversed = false) }
                val bandOrigin = if (sel.order == ListOrder.Taste) Origins.taste(Origins.BAND) else Origins.BAND
                val scenes = scenesFor(tasteKeys, owner = bandId)
                val known = remember(owned, heard, following, buyerRows, taste.scores, scenes.on) {
                    Known(owned, heard.toSet(), following, SlowOrder.known(buyerRows), taste.scores, scenes.on)
                }
                val ranked = remember(items, sel, known) { ListRanking.rank(items, sel, known) }
                val local = rememberCoroutineScope()
                var job by remember { mutableStateOf<Job?>(null) }
                var slow by remember { mutableStateOf<Reading?>(null) }
                var more by remember { mutableStateOf(0) }
                fun readSlow(order: ListOrder) {
                    val missing = SlowOrder.missing(items, order, buyerRows.map { it.key }.toSet())
                    if (missing.isEmpty()) { more = 0; return }
                    val of = minOf(SlowOrder.PER_PRESS, missing.size)
                    job?.cancel()
                    job = local.launch {
                        slow = Reading(0, of)
                        try { val r = SlowOrder.read(Bandpass.background(context), db, missing) { slow = Reading(it, of) }; more = r.left; status = statusOf(r.failure) }
                        finally { slow = null }
                    }
                }
                fun open(r: BandRelease) = nav.navigate("album/${r.type}/${r.id}/${r.bandId}")
                BandScreen(
                    BandState(read.band, label, status, ranked.items, items.size, ranked.counts, sel, owned, slow, more, taste.note, scenes.ui,
                        startFor(dev.bandpass.feed.PickList.Artist, tasteKeys.filter { it.startsWith("a") })),
                    heart = { r -> WithShare(r.title, { share(TrackRef(r.bandId, r.type, r.id, 0, r.title, r.artist, lead = true)) }) { heartOf(r.key, r.type, r.id, r.bandId, r.title)() } },
                    playing = player?.ref?.releaseKey, starting = starting,
                    onBack = { nav.popBackStack() },
                    onPlayAll = { playReleases(ranked.items.map { it.release }, "Playing ${read.band?.name.orEmpty()}", bandOrigin) },
                    onSelect = { f ->
                        val next = f(sel)
                        if (next.order == ListOrder.Taste && sel.order != ListOrder.Taste) taste.choose()
                        else { if (next.order != ListOrder.Taste) taste.clear(); val changed = next.order != sel.order; sel = next; if (changed) readSlow(next.order) }
                    },
                    onTasteRetry = taste.choose,
                    onStop = { job?.cancel() }, onReadNext = { readSlow(sel.order) }, onRetry = { scope.launch { load() } },
                    onOpen = ::open,
                    onPlay = { r -> playReleases(listOf(r), "Playing ${r.title}", bandOrigin) },
                    onArtist = { a -> nav.navigate("band/${a.bandId}") },
                    onReleaseArtist = { r -> if (r.bandId != bandId) nav.navigate("band/${r.bandId}") },
                    // An artist or a label is asked by the releases this page shows, its twenty newest (AC-22, AC-8).
                    onLike = likeThis?.let { ask -> { val b = read.band; if (b != null) ask(LikeSeed.band(b)) } },
                    onLikeRelease = likeThis?.let { ask -> { r -> ask(LikeSeed.release(r.type, r.id, 0, r.title, r.artist)) } },
                )
            }
            composable("search") {
                val local = rememberCoroutineScope()
                val query = remember {
                    // A pasted link is offered as a seed (020 AC-23), not searched for as words.
                    SearchQuery(local) { text, filter ->
                        if (Search.link(text) != null && settings.sync.first() != null) Got.Ok(emptyList())
                        else Search.fetch(Bandpass.press(context), text, filter, (Session.current.value as? Session.State.In)?.fanId)
                    }
                }
                val s by query.state.collectAsState()
                SearchScreen(
                    s, heart = { h -> WithShare(h.name, { share(TrackRef(h.bandId, "t", h.id, h.id, h.name, h.bandName)) }) { heartOf("t${h.id}", "t", h.id, h.bandId, h.name)() } },
                    playing = player?.ref?.let { "t${it.trackId}" }, starting = starting,
                    onBack = { nav.popBackStack() }, onType = query::type, onChip = query::chip, onRetry = { query.chip(s.filter) },
                    onBand = { h -> nav.navigate("band/${h.bandId}") },
                    onAlbum = { h -> nav.navigate("album/a/${h.id}/${h.bandId}") },
                    onTrack = { h -> play(listOf(TrackRef(h.bandId, "t", h.id, h.id, h.name, h.bandName, h.artId, origin = Origins.SEARCH)), "Playing from search", "t${h.id}") },
                    onAddTrack = { h -> adding = h.name to listOf(TrackRef(h.bandId, "t", h.id, h.id, h.name, h.bandName, h.artId)) },
                    onLike = likeThis?.let { ask -> { h -> ask(LikeSeed.release(if (h.kind == Search.Kind.Album) "a" else "t", h.id, h.albumId, h.name, h.bandName)) } },
                    onLink = if (likeThis == null) null else { text -> val link = Search.link(text); if (link != null) likeLink(link) },
                )
            }
            composable("playlist/{id}") { entry ->
                val id = entry.arguments!!.getString("id")!!
                val tracksOrNull by remember(id) { playlists.tracks(id) }.collectAsState(null as List<dev.bandpass.data.PlaylistTrack>?)
                val tracks = tracksOrNull.orEmpty()
                val p = allPlaylists.firstOrNull { it.id == id }
                val held by produceState(emptyMap<String, Release>(), tracks) { value = Tracks.heldReleases(db, tracks) }
                val plays by remember(tracks) { db.play().playsFor(tracks.map { it.trackId }) }.collectAsState(emptyList())
                val unplayable = remember(tracks, held, plays) { Tracks.unplayable(tracks, held, plays.associate { it.trackId to it.count }) }
                PlaylistScreen(p?.name, tracks, player?.ref?.trackId, starting,
                    onBack = { nav.popBackStack() },
                    onPlay = { i -> play(tracks.drop(i).filter { it.trackId !in unplayable }.map { TrackRef(it.bandId, it.type, it.tralbumId, it.trackId, it.title, it.artist, it.artId, it.album, origin = Origins.PLAYLIST) }, "Playing ${p?.name.orEmpty()}", "t${tracks[i].trackId}") },
                    onMove = { from, to -> scope.launch { playlists.moveTrack(id, from, to) } },
                    onRemove = { tr -> scope.launch { playlists.remove(id, listOf(tr.trackId)) } },
                    onRename = { name -> scope.launch { playlists.rename(id, name) } },
                    onDelete = { scope.launch { playlists.delete(id) }; nav.popBackStack() },
                    loading = playlistsOrNull == null || tracksOrNull == null,
                    unplayable = unplayable,
                    onArtist = { tr -> nav.navigate("band/${tr.bandId}") },
                    onLike = likeThis?.let { ask -> { tr -> ask(LikeSeed.release(tr.type, tr.tralbumId, 0, tr.title, tr.artist, tr.album)) } },
                )
            }
            composable("following") {
                val bands by db.following().flow().collectAsState(emptyList())
                val bandRows by db.following().bandsFlow().collectAsState(emptyList())
                var order by rememberSaveable { mutableStateOf(FollowOrder.Followed) }
                var reversed by rememberSaveable { mutableStateOf(false) }
                var status by remember { mutableStateOf<Status>(Status.Ready) }
                var reading by remember { mutableStateOf(false) }
                val newest = remember(bandRows) { bandRows.mapNotNull { row -> BandStore.decode(row)?.let { row.bandId to BandStore.newest(it) } }.filter { it.second > 0 }.toMap() }
                val local = rememberCoroutineScope()
                var job by remember { mutableStateOf<Job?>(null) }
                var slow by remember { mutableStateOf<Reading?>(null) }
                var more by remember { mutableStateOf(0) }
                suspend fun load() {
                    val fan = when (val me = Who.fanId(Bandpass.press(context))) { is Got.Ok -> me.value; is Got.Fail -> { status = statusOf(me.failure); return } }
                    reading = true
                    status = statusOf(FollowingStore(db).read(Bandpass.press(context), fan))
                    reading = false
                }
                LaunchedEffect(Unit) { load() }
                // Most recent release reads each band's page, as a slow order: only on this choice, 800 a press (AC-14, AC-17).
                fun readSlow() {
                    val missing = FollowingStore.missing(bands, FollowOrder.Release, bandRows.map { it.bandId }.toSet())
                    if (missing.isEmpty()) { more = 0; return }
                    val batch = missing.take(SlowOrder.PER_PRESS)
                    job?.cancel()
                    job = local.launch {
                        slow = Reading(0, batch.size)
                        try {
                            for ((i, b) in batch.withIndex()) {
                                val r = BandStore(db).band(Bandpass.background(context), b.bandId)
                                if (r.failure != null && r.failure !is Failure.Http && r.failure != Failure.Shape) { status = statusOf(r.failure); break }
                                // A dead band or a changed answer is kept as an empty row, so no later press asks again (host-page review).
                                if (r.band == null) db.following().putBand(BandRow(b.bandId, "", System.currentTimeMillis()))
                                slow = Reading(i + 1, batch.size)
                            }
                            more = (missing.size - batch.size).coerceAtLeast(0)
                        } finally { slow = null }
                    }
                }
                FollowingScreen(
                    FollowingState(FollowingStore.order(bands, order, reversed, newest), order, reversed, status, slow, more, reading),
                    onBack = { nav.popBackStack() },
                    onOrder = { o -> if (o == order) reversed = !reversed else { order = o; reversed = false; if (o == FollowOrder.Release) readSlow() } },
                    onStop = { job?.cancel() }, onReadNext = { readSlow() }, onRetry = { local.launch { load() } },
                    onOpen = { b -> nav.navigate("band/${b.bandId}") },
                )
            }
            composable("admin") {
                val pacing by db.pacing().flow().collectAsState(null)
                // 006: the Sync section reads the sync's standing, never the token.
                val heardSync = remember { Bandpass.sync(context) }
                val syncState by settings.sync.collectAsState(null)
                var syncNote by remember { mutableStateOf<String?>(null) }
                val waiting by produceState(0, syncState) { value = syncState?.let { db.play().heardSince(it.pushedAt - 1000).size + db.negatives().waiting() } ?: 0 }
                AdminScreen(
                    sync = dev.bandpass.ui.SyncUi(
                        syncNote ?: dev.bandpass.sync.HeardSync.statusLine(syncState, waiting, System.currentTimeMillis()), connected = syncState != null,
                        asking = syncState == null || syncState?.error == dev.bandpass.sync.SyncState.REFUSED || syncState?.error == dev.bandpass.sync.SyncState.OTHER, hasServer = heardSync.hasServer, devices = devicesOn),
                    onDevices = { on -> scope.launch { settings.devices(on) } },
                    onConnect = { token -> scope.launch {
                        syncNote = "Checking that token"
                        syncNote = try {
                            when (heardSync.connect(token)) {
                                dev.bandpass.sync.Outcome.Refused -> "That token was not accepted. Check it and paste it again."
                                dev.bandpass.sync.Outcome.Unreachable -> "Cannot reach the server. The token was not saved."
                                else -> null
                            }
                        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { "Cannot reach the server. The token was not saved." }
                    } },
                    onDisconnect = {
                        // The fan's own radios go with the token (034), in memory and on the phone; first, so the next fan's are not taken with them.
                        SceneHold.mineOf = null; SceneHold.mine.value = null; SceneHold.mineTag = ""; SceneHold.discover.value = emptyList()
                        scope.launch { Bandpass.sceneMine(context).forget(); heardSync.disconnect(); syncNote = null }
                    },
                    s = AdminState(pacing?.hourCount ?: 0, pacing?.dayCount ?: 0, pacing?.pausedUntil ?: 0, prefs.background, BuildConfig.VERSION_NAME, radioStart),
                    onRadioStart = { r -> scope.launch { settings.radioStart(r) } },
                    now = System.currentTimeMillis(),
                    onBack = { nav.popBackStack() },
                    onReset = { scope.launch { Bandpass.pacer(context).reset(); feedStatus = Status.Ready } },
                    onPretend429 = if (BuildConfig.DEBUG) ({ scope.launch { Bandpass.pacer(context).pretend429(); feedStatus = statusOf(Failure.RateLimited) } }) else null,
                    onBackground = { on -> scope.launch { settings.set { it.copy(background = on) }; FeedSchedule.apply(context, on) } },
                    onExport = { if (allPlaylists.isEmpty()) scope.launch { snackbar.showSnackbar("No playlists to export yet") } else exportFile.launch("bandpass-playlists.json") },
                    onImport = { importFile.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) },
                    // Ends the session only; everything kept stays (the person, 2026-10-31).
                    onLogOut = {
                        CookieManager.getInstance().removeAllCookies(null); CookieManager.getInstance().flush()
                        WebStorage.getInstance().deleteAllData()
                        scope.launch { Engine.get(context).reload() }
                        Session.lapsed()
                    },
                )
            }
        } } }

        if (player?.ref != null && !expanded && !queueOpen && mode != null && mode != LoginRules.Shown.LogInAgain) {
            MiniPlayer(player, heart = { WithShare(player.ref.title, { share(player.ref) }) { if (!guest) heartOf("t${player.ref.trackId}", "t", player.ref.trackId, player.ref.bandId, player.ref.title)() } },
                onExpand = { expanded = true }, onPlayPause = { togglePlay() },
                onPrevious = { shown?.previous() }, onNext = { shown?.next() }, onSeek = { shown?.seek(it) }, strip = strip,
                modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 8.dp))
        }
        val nowHolding by remember(player?.ref?.trackId) { playlists.holding(listOfNotNull(player?.ref?.trackId)) }.collectAsState(emptyMap())
        if (expanded && player?.ref != null) {
            // shortcut: back collapses without the predictive peek; upgrade to PredictiveBackHandler if the live pass misses it.
            BackHandler { expanded = false }
            // The album behind the cover, read on each turn only (skipping with the cover up reads nothing); the same cached read as the album page.
            var turnedOn by remember { mutableStateOf<TrackRef?>(null) }
            // Bumped by each turn, so turning a failed back again reads again (the audit, 2026-12-14).
            var turns by remember { mutableStateOf(0) }
            // Each answer carries the track it was read for: the last album, still held for a frame after a turn, turned the new cover straight back.
            val read by produceState<Pair<TrackRef, CoverBack>?>(null, turnedOn, turns) {
                val t = turnedOn ?: return@produceState
                val rel = releaseOf(t.type, t.tralbumId, t.bandId)?.let { Tracks.wholeOf(db, Bandpass.press(context), it, t.bandId) }
                value = t to CoverBack(rel)
                if (rel != null) SlowOrder.buyersOf(Bandpass.press(context), db, rel.type, rel.id)?.let { value = t to CoverBack(rel, it) }
            }
            val back = read?.takeIf { it.first == turnedOn }?.second
            val behind = back?.release
            Box(Modifier.fillMaxSize().tideBackground(player = true, running = !queueOpen, lines = coverLines).blockTouches()) {
                PlayerScreen(player, heart = if (guest) ({}) else heartOf("t${player.ref.trackId}", "t", player.ref.trackId, player.ref.bandId, player.ref.title), guest = guest,
                    onCollapse = { expanded = false }, onQueue = { queueOpen = true },
                    onPrevious = { shown?.previous() }, onPlayPause = { togglePlay() },
                    onNext = { shown?.next() }, onSeek = { shown?.seek(it) },
                    onRetry = { shown?.retry() },
                    onShare = { share(player.ref) },
                    onArtist = { expanded = false; nav.navigate("band/${player.ref.bandId}") },
                    onAlbum = { expanded = false; nav.navigate("album/${player.ref.type}/${player.ref.tralbumId}/${player.ref.bandId}?track=${player.ref.trackId}") },
                    slots = allPlaylists.take(3).map { PlayerSlot(it.name, (nowHolding[it.id] ?: 0) > 0) },
                    onSlot = { i -> allPlaylists.getOrNull(i)?.let { togglePlaylist(it, listOf(player.ref)) } },
                    onMorePlaylists = { adding = player.ref.title to listOf(player.ref) },
                    onLike = likeThis?.let { ask -> { ask(LikeSeed.release(player.ref.type, player.ref.tralbumId, player.ref.albumId, player.ref.title, player.ref.artist, player.ref.album)) } },
                    onMisfit = if (guest) null else { { misfitOf = player.ref } },
                    back = back, onTracks = { turnedOn = player.ref; if (back?.release == null) turns++ },
                    onPreviousAlbum = { albumStep(-1) }, onNextAlbum = { albumStep(1) }, strip = strip,
                    // As the album page's track row plays (onPlayTrack there).
                    onPlayTrack = { tid -> behind?.let { rel -> playInQueue(refsOf(rel, player.ref.bandId).dropWhile { it.trackId != tid }, "Playing ${rel.title}", "track$tid") } })
            }
        }
        if (queueOpen && shown != null) {
            BackHandler { queueOpen = false }
            val c = shown
            tick.let { } // read the ticker so position and state recompose twice a second
            Box(Modifier.fillMaxSize().tideBackground(lines = coverLines).blockTouches()) {
                QueueSheet(player?.source ?: "", c.queue, c.index,
                    onMove = { from, to -> c.move(from, to) }, onRemove = { c.remove(it) }, onClear = { c.clear() },
                    onClose = { queueOpen = false }, enabled = strip?.quiet != true)
            }
        }
        misfitOf?.let { ref -> dev.bandpass.ui.MisfitDialog(ref, { why -> misfitOf = null; misfit(ref, why) }) { misfitOf = null } }
        adding?.let { (what, refs) ->
            val holding by remember(refs) { playlists.holding(refs.map { it.trackId }) }.collectAsState(emptyMap())
            PlaylistSheet(what, allPlaylists, holding, refs.size, onToggle = { togglePlaylist(it, refs) }, onCreate = { createPlaylist(it, refs) }, onDismiss = { adding = null }, snackbar = snackbar)
        }
        Notices(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 128.dp + stripRoom))
    }
    }
}
