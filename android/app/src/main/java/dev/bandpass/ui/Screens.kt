package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.bandcamp.Release
import dev.bandpass.data.FeedRun
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide
import java.text.DateFormat
import java.util.Calendar
import java.util.Date

internal val pad = Modifier.padding(horizontal = sz("screenPad"))

/** The floating mini player's own height with its margin: the bar, its scrubber, and the space under and over them. One number, so a page cannot fall behind when the player grows. */
internal fun playerRoom() = sz("miniPlayer") + sz("minTouch") + 24.dp

/** Room under the floating mini player and the navigation bar, so the last row is never covered. */
@Composable
internal fun bottomRoom() = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + playerRoom())

// ---- Home (frame 01) ----

data class HomeState(
    val feedAge: String, val unheard: Int, val covers: List<String?>,
    val owned: Int, val wished: Int, val following: Int = 0, val playlists: Int = 0,
    /** Spec 021: the For you card, or null while the phone is not connected to the server. */
    val forYou: ForYouCard? = null,
    /** Spec 027 AC-11: how many Like this links the phone holds; the row is drawn from one up, and never without a token. */
    val recent: Int = 0,
)

/**
 * Spec 021 item 1: the server's nightly list on Home. [note]: the list's age or why there is none. [count]: how many albums
 * are unheard, or the screen's own result line while a filter is on, since the button plays what the screen shows.
 */
data class ForYouCard(val note: String?, val count: String?, val covers: List<String?>, val canPlay: Boolean)

@Composable
fun HomeScreen(
    s: HomeState, onFeed: () -> Unit, onPlayFeed: () -> Unit, onAdmin: () -> Unit, onOwned: () -> Unit = {}, onWishlist: () -> Unit = {}, onFollowing: () -> Unit = {}, onSearch: () -> Unit = {},
    onPlaylists: () -> Unit = {}, onForYou: () -> Unit = {}, onPlayForYou: () -> Unit = {}, onRecent: () -> Unit = {},
) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(pad.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                // The mark, in the brand's ochre for dark surfaces: the one place the app's UI shows it (Tide question 3).
                Icon(painterResource(R.drawable.ic_mark), null, tint = Tide.mark, modifier = Modifier.padding(end = 12.dp).size(28.dp))
                Row(Modifier.weight(1f).height(sz("search")).clip(rad("pill")).background(Tide.surface1).clickable(role = Role.Button, onClick = onSearch).padding(horizontal = 18.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_search), null, tint = Tide.textMuted)
                    Text("Search Bandcamp", style = t("body"), color = Tide.textMuted, modifier = Modifier.padding(start = 12.dp))
                }
                IconAction(R.drawable.ic_gear, "Settings", onAdmin)
            }
        }
        item {
            HubCard("Feed", "Feed, ${s.feedAge}", s.feedAge.removePrefix("Updated "), listOf(if (s.unheard == 1) "1 unheard" else "%,d unheard".format(s.unheard)), s.covers, "Play the feed", onFeed, onPlayFeed, pad.padding(top = 16.dp))
        }
        // Spec 021: the server's list under the feed, drawn the same way. With no list it holds the line that says why and nothing to press but itself.
        s.forYou?.let { f ->
            item {
                val lines = listOfNotNull(f.note, f.count)
                HubCard("For you", "For you" + lines.joinToString("") { ", $it" }, null, lines, f.covers, "Play For you".takeIf { f.canPlay }, onForYou, onPlayForYou, pad.padding(top = 12.dp))
            }
        }
        item {
            Row(pad.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CountTile(R.drawable.ic_owned, "Owned", s.owned, Modifier.weight(1f), onOwned)
                CountTile(R.drawable.ic_heart, "Wishlist", s.wished, Modifier.weight(1f), onWishlist)
                CountTile(R.drawable.ic_playlist_add, "Playlists", s.playlists, Modifier.weight(1f), onPlaylists)
            }
        }
        // Following: the artists and labels the person follows (feature spec items 3 and 8).
        item { CountRow("Following", s.following, onFollowing) }
        // Spec 027 AC-11: the links to the last Like this lists, drawn as Following is; not there with none.
        if (s.recent > 0) item { CountRow("Recent lists", s.recent, onRecent) }
    }
}

/** Home's row for a page with a count: Following, and the Like this links. */
@Composable
private fun CountRow(name: String, count: Int, onClick: () -> Unit) {
    Row(pad.padding(top = 12.dp).fillMaxWidth().defaultMinSize(minHeight = sz("row")).clip(rad("card")).background(Tide.surface1)
        .clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
        Text(name, style = t("rowTitle"), modifier = Modifier.weight(1f))
        Text("%,d".format(count), style = t("count"), color = Tide.textMuted)
    }
}

/** Home's card for a list to play (frame 01's feed card): its name, how old it is, a line or two, three covers and its Play. Without [play] it is the lines alone. */
@Composable
private fun HubCard(name: String, spoken: String, aside: String?, lines: List<String>, covers: List<String?>, play: String?, onOpen: () -> Unit, onPlay: () -> Unit, modifier: Modifier) {
    Column(modifier.fillMaxWidth().clip(rad("card")).background(Tide.surface1)
        .clickable(role = Role.Button, onClick = onOpen).semantics { contentDescription = spoken }.padding(20.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = t("sheetTitle"), modifier = Modifier.weight(1f).semantics { heading() })
            aside?.let { Text(it, style = t("secondary"), color = Tide.textMuted) }
        }
        lines.forEach { Text(it, style = t("secondary"), color = Tide.textMuted) }
        if (play == null) return@Column
        Row(Modifier.padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            covers.take(3).forEach { Art(it, "artGrid", 104.dp) }
        }
        Row(Modifier.clip(rad("pill")).background(Tide.accent).clickable(role = Role.Button, onClick = onPlay)
            .defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
            Text(play, style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
        }
    }
}

@Composable
private fun CountTile(icon: Int, name: String, count: Int, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.clip(rad("card")).background(Tide.surface1).clickable(role = Role.Button, onClick = onClick).padding(16.dp).semantics(mergeDescendants = true) {}) {
        Icon(painterResource(icon), null, tint = Tide.accent)
        Text(name, style = t("rowTitle"), modifier = Modifier.padding(top = 24.dp))
        Text("%,d".format(count), style = t("count"), color = Tide.textMuted)
    }
}

// ---- Album (frame 11) ----

data class AlbumState(val release: Release?, val status: Status, val highlight: Long, val playingTrack: Long?, val startingTrack: Long?, val plays: Map<Long, Int>)

@Composable
fun AlbumScreen(
    s: AlbumState, albumHeart: @Composable () -> Unit, trackHeart: @Composable (Long, String) -> Unit,
    onBack: () -> Unit, onPlayAll: () -> Unit, onPlayTrack: (Long) -> Unit, onRetry: () -> Unit, onArtist: () -> Unit = {},
    onAddAlbum: () -> Unit = {}, onAddTrack: (Long) -> Unit = {},
    /** Spec 020 AC-22: Like this beside Play; null with no token. */
    onLike: (() -> Unit)? = null,
) {
    val r = s.release
    val list = rememberLazyListState()
    // Opened from a story, its track is scrolled into view (AC-12): two header items come before the tracks.
    LaunchedEffect(r?.key, s.highlight) { r?.tracks?.indexOfFirst { it.id == s.highlight }?.takeIf { it >= 0 }?.let { list.scrollToItem(it + 3) } }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = list, contentPadding = bottomRoom()) {
        item { Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) } }
        item { StatusLine(s.status, onRetry) }
        if (r == null) { item { Placeholder(if (s.status == Status.Loading) "Opening…" else "This release can't be opened right now", "Try again", onRetry) }; return@LazyColumn }
        item {
            Row(pad.padding(top = 8.dp)) {
                Art(TrackRef.artUrl(r.artId, 16), "artAlbum", sz("artAlbum"))
                Column(Modifier.padding(start = 16.dp)) {
                    Text(r.title, style = t("sheetTitle"), modifier = Modifier.semantics { heading() })
                    // The artist opens the artist's page (feature spec item 6).
                    Text(r.artist, style = t("body"), color = Tide.accent, modifier = Modifier.defaultMinSize(minWidth = sz("minTouch"), minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onArtist).padding(vertical = 12.dp))
                    if (r.label.isNotEmpty()) Text(r.label, style = t("secondary"), color = Tide.textMuted)
                    val year = if (r.releaseDate > 0) Calendar.getInstance().apply { time = Date(r.releaseDate * 1000) }.get(Calendar.YEAR).toString() + " · " else ""
                    val minutes = (r.tracks.sumOf { it.duration } / 60).toInt()
                    Text("$year${if (r.tracks.size == 1) "1 track" else "${r.tracks.size} tracks"} · $minutes min", style = t("secondary"), color = Tide.textMuted)
                }
            }
            Row(pad.padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.clip(rad("pill")).background(Tide.accent).clickable(role = Role.Button, onClick = onPlayAll)
                    .defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 24.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                    Text("Play", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
                }
                Spacer(Modifier.width(8.dp))
                albumHeart()
                IconAction(R.drawable.ic_playlist_add, "Add album to a playlist", onAddAlbum)
                if (onLike != null) MoreLikeIcon(r.title, onLike)
            }
        }
        items(r.tracks, key = { it.id }) { tr ->
            val limited = s.release.streamingLimit > 0 && (s.plays[tr.id] ?: 0) >= s.release.streamingLimit
            val playable = tr.streamable && !limited
            val caption = when { !tr.streamable -> if (r.preorder) "Preorder" else "Unavailable"; limited -> "Play limit reached"; else -> null }
            val playingRow = s.playingTrack == tr.id
            Row(Modifier.fillMaxWidth().background(if (tr.id == s.highlight) Tide.accentTint else Tide.accentTint.copy(alpha = 0f)).playingRow(playingRow)
                .clickable(enabled = playable, role = Role.Button) { onPlayTrack(tr.id) }
                .semantics { if (!playable) stateDescription = caption ?: "" }
                .defaultMinSize(minHeight = sz("trackRow")).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("${tr.num}", style = t("time"), color = Tide.textMuted, modifier = Modifier.width(28.dp))
                Column(Modifier.weight(1f)) {
                    // Dimmed title, muted caption: the reason a track cannot play is never in disabled text (design/decisions.md 2026-10-31).
                    Text(tr.title, style = t("rowTitle"), color = when { playingRow -> Tide.accent; playable -> Tide.text; else -> Tide.textDisabled }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (caption != null) Text(caption, style = t("caption"), color = Tide.textMuted)
                }
                Text(if (tr.duration > 0) "%d:%02d".format((tr.duration / 60).toInt(), (tr.duration % 60).toInt()) else "–", style = t("time"), color = Tide.textMuted)
                if (s.startingTrack == tr.id) Text("…", style = t("time"), color = Tide.accent, modifier = Modifier.semantics { contentDescription = "Starting" })
                // "Glizzy, track" beside the album's "Glizzy, album": a one-track album has two hearts with one title (S4).
                trackHeart(tr.id, "${tr.title}, track")
                IconAction(R.drawable.ic_playlist_add, "Add ${tr.title} to a playlist", { onAddTrack(tr.id) }, enabled = tr.streamable)
            }
        }
    }
}

// ---- Admin (undesigned; the gear on Home) ----

/** 006: the admin screen's Sync section. [line]: its one status line. [asking]: the token field shows (nothing connected, or a token to replace). */
data class SyncUi(val line: String, val connected: Boolean, val asking: Boolean, val hasServer: Boolean = true)
data class AdminState(val hour: Int, val day: Int, val pausedUntil: Long, val background: Boolean, val version: String)

@Composable
fun AdminScreen(
    s: AdminState, now: Long, onBack: () -> Unit, onReset: () -> Unit, onBackground: (Boolean) -> Unit, onLogOut: () -> Unit, onPretend429: (() -> Unit)? = null,
    onExport: () -> Unit = {}, onImport: () -> Unit = {},
    sync: SyncUi? = null, onConnect: (String) -> Unit = {}, onDisconnect: () -> Unit = {},
) {
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState())) {
        Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
        Text("Settings", style = t("screenTitle"), modifier = pad.semantics { heading() })
        Section("Pacing")
        Line("Calls this hour", "%,d of 2,000".format(s.hour))
        Line("Calls today", "%,d of 5,000".format(s.day))
        Line("Paused", if (s.pausedUntil > now) "until ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(s.pausedUntil))}" else "No")
        Action("Reset pacing", onReset)
        onPretend429?.let { Action("Pretend Bandcamp said 429", it) }
        Section("Background")
        Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).toggleable(s.background, role = Role.Switch, onValueChange = onBackground), verticalAlignment = Alignment.CenterVertically) {
            Text("Refresh the feed in the background", style = t("body"), modifier = Modifier.weight(1f))
            Switch(checked = s.background, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Tide.accent, checkedThumbColor = Tide.onAccent))
        }
        // 006 AC-19: what was heard, the same on every device with the token. The same words as the extension's options page.
        sync?.let { s ->
            Section("Sync")
            if (!s.hasServer) Line("Server", "None in this build")
            else {
                if (s.asking) TokenField(onConnect)
                Text(s.line, style = t("body"), color = Tide.textMuted, modifier = pad.fillMaxWidth().padding(vertical = 14.dp).semantics { liveRegion = LiveRegionMode.Polite })
                if (s.connected) Action("Disconnect this device", onDisconnect)
            }
        }
        // Playlists exist only on this phone: the file is their only other copy (AC-29).
        Section("Data")
        Action("Export playlists", onExport)
        Action("Import playlists", onImport)
        Section("Account")
        Action("Log out of Bandcamp", onLogOut)
        Line("Version", s.version)
    }
}

/** The token goes up once and is not drawn again: masked while typed, cleared on Connect. */
@Composable private fun TokenField(onConnect: (String) -> Unit) {
    var draft by remember { mutableStateOf("") }
    Text("Paste your token", style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(bottom = 4.dp))
    BasicTextField(draft, { draft = it }, singleLine = true, textStyle = t("body").copy(color = Tide.text), cursorBrush = SolidColor(Tide.accent),
        visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
        modifier = pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).border(1.dp, Tide.accent).padding(horizontal = 12.dp).semantics { contentDescription = "Paste your token" },
        decorationBox = { inner -> Box(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")), contentAlignment = Alignment.CenterStart) { inner() } })
    Action("Connect") { if (draft.isNotBlank()) { onConnect(draft.trim()); draft = "" } }
}

@Composable private fun Section(name: String) = Text(name, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 24.dp, bottom = 4.dp).semantics { heading() })
@Composable private fun Line(name: String, value: String) = Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow")).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
    Text(name, style = t("body"), modifier = Modifier.weight(1f)); Text(value, style = t("body"), color = Tide.textMuted)
}
@Composable private fun Action(name: String, onClick: () -> Unit) = Text(name, style = t("body"), color = Tide.accent,
    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 20.dp, vertical = 14.dp))

// ---- Session lapsed (feature spec item 2) ----

@Composable
fun LapsedScreen(onLogIn: () -> Unit) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("Log in to Bandcamp again", style = t("sheetTitle"))
            Text("Log in", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(top = 20.dp).clip(rad("pill")).background(Tide.accent)
                .clickable(role = Role.Button, onClick = onLogIn).defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 28.dp, vertical = 12.dp))
        }
    }
}

