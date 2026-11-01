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
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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

private val pad = Modifier.padding(horizontal = sz("screenPad"))

/** Room under the floating mini player and the navigation bar, so the last row is never covered. */
@Composable
private fun bottomRoom() = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + sz("miniPlayer") + 24.dp)

// ---- Home (frame 01) ----

data class HomeState(
    val feedAge: String, val unheard: Int, val covers: List<String?>,
    val owned: Int, val wished: Int,
)

@Composable
fun HomeScreen(s: HomeState, onFeed: () -> Unit, onPlayFeed: () -> Unit, onAdmin: () -> Unit) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(pad.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                // Search arrives in slice B; the field is drawn so Home keeps its shape.
                Row(Modifier.weight(1f).height(sz("search")).clip(rad("pill")).background(Tide.surface1).padding(horizontal = 18.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_search), null, tint = Tide.textMuted)
                    Text("Search Bandcamp", style = t("body"), color = Tide.textMuted, modifier = Modifier.padding(start = 12.dp))
                }
                IconAction(R.drawable.ic_gear, "Settings", onAdmin)
            }
        }
        item {
            Column(pad.padding(top = 16.dp).fillMaxWidth().clip(rad("card")).background(Tide.surface1)
                .clickable(role = Role.Button, onClick = onFeed).semantics { contentDescription = "Feed, ${s.feedAge}" }.padding(20.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Feed", style = t("sheetTitle"), modifier = Modifier.weight(1f).semantics { heading() })
                    Text(s.feedAge.removePrefix("Updated "), style = t("secondary"), color = Tide.textMuted)
                }
                Text(if (s.unheard == 1) "1 unheard" else "${s.unheard} unheard", style = t("secondary"), color = Tide.textMuted)
                Row(Modifier.padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    s.covers.take(3).forEach { Art(it, "artGrid", 104.dp) }
                }
                Row(Modifier.clip(rad("pill")).background(Tide.accent).clickable(role = Role.Button, onClick = onPlayFeed)
                    .defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                    Text("Play the feed", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
                }
            }
        }
        item {
            Row(pad.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                // Owned and Wishlist open in slice B; until then the tiles report their counts.
                CountTile(R.drawable.ic_owned, "Owned", s.owned, Modifier.weight(1f))
                CountTile(R.drawable.ic_heart, "Wishlist", s.wished, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun CountTile(icon: Int, name: String, count: Int, modifier: Modifier) {
    Column(modifier.clip(rad("card")).background(Tide.surface1).padding(16.dp).semantics(mergeDescendants = true) {}) {
        Icon(painterResource(icon), null, tint = Tide.textMuted)
        Text(name, style = t("rowTitle"), modifier = Modifier.padding(top = 24.dp))
        Text("%,d".format(count), style = t("count"), color = Tide.textMuted)
    }
}

// ---- Feed (frame 05) ----

data class FeedState(val view: FeedView, val age: String, val status: Status, val unheardOnly: Boolean, val albumsOnly: Boolean)

@Composable
fun FeedScreen(
    s: FeedState, heart: @Composable (FeedEntry.Row) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onRefresh: () -> Unit, onUnheard: () -> Unit, onAlbums: () -> Unit,
    onOpen: (FeedEntry.Row) -> Unit, onPlay: (FeedEntry.Row) -> Unit, onLoad: (FeedRun) -> Unit,
) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_back, "Back", onBack)
                Spacer(Modifier.weight(1f))
                Text(s.age, style = t("secondary"), color = Tide.textMuted)
                IconAction(R.drawable.ic_refresh, "Refresh the feed", onRefresh)
            }
            Text("Feed", style = t("screenTitle"), modifier = pad.semantics { heading() })
        }
        item {
            LazyRow(contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item { Chip("Unheard only", s.view.unheardCount, s.unheardOnly, onUnheard) }
                item { Chip("Albums only", s.view.albumsCount, s.albumsOnly, onAlbums) }
            }
            Text("${s.view.shown} of ${s.view.total} stories", style = t("caption"), color = Tide.textMuted, modifier = pad)
        }
        item { StatusLine(s.status) { onRefresh() } }
        if (s.view.total == 0 && s.status == Status.Loading) item { Placeholder("Reading your feed…") }
        else if (s.view.total == 0) item { Placeholder("Nothing in your feed yet", "Refresh", onRefresh) }
        else if (s.view.shown == 0) item { Placeholder("Nothing left under these filters", "Clear filters") { if (s.unheardOnly) onUnheard(); if (s.albumsOnly) onAlbums() } }
        items(s.view.entries, key = { when (it) { is FeedEntry.Row -> it.item.key; is FeedEntry.Gap -> "gap${it.run.id}" } }) { e ->
            when (e) {
                is FeedEntry.Gap -> Text("Older stories not loaded · Load", style = t("secondary"), color = Tide.accent,
                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { onLoad(e.run) }.padding(horizontal = 20.dp, vertical = 14.dp))
                is FeedEntry.Row -> FeedRowView(e, heart, playing == e.item.key, starting == e.item.key, onOpen, onPlay)
            }
        }
    }
}

@Composable
private fun Chip(name: String, count: Int, on: Boolean, onClick: () -> Unit) {
    Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Switch, onClick = onClick).semantics { selected = on; stateDescription = if (on) "On" else "Off" },
        verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.height(sz("chipVisual")).clip(rad("chip")).background(if (on) Tide.text else Tide.surface1)
            .then(if (on) Modifier else Modifier.border(1.dp, Tide.outline, rad("chip"))).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = t("chip"), color = if (on) Tide.baseMid else Tide.text)
            Text(" $count", style = t("count"), color = if (on) Tide.baseMid else Tide.textMuted)
        }
    }
}

@Composable
private fun FeedRowView(e: FeedEntry.Row, heart: @Composable (FeedEntry.Row) -> Unit, isPlaying: Boolean, isStarting: Boolean, onOpen: (FeedEntry.Row) -> Unit, onPlay: (FeedEntry.Row) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(e) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Art(TrackRef.artUrl(e.item.artId, 16), "artRow", sz("artRow"))
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(e.item.title, style = t("rowTitle"), color = if (isPlaying) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(e.item.artist, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
                e.line.avatars.forEach { a -> Art(a, "chip", 18.dp) }
                Text(e.line.text, style = t("caption"), color = Tide.textMuted, maxLines = 2, modifier = Modifier.padding(start = if (e.line.avatars.isEmpty()) 0.dp else 4.dp))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            heart(e)
            PlayButton(isPlaying, isStarting, e.item.title, { onPlay(e) })
        }
    }
}

// ---- Album (frame 11) ----

data class AlbumState(val release: Release?, val status: Status, val highlight: Long, val playingTrack: Long?, val startingTrack: Long?, val plays: Map<Long, Int>)

@Composable
fun AlbumScreen(
    s: AlbumState, albumHeart: @Composable () -> Unit, trackHeart: @Composable (Long, String) -> Unit,
    onBack: () -> Unit, onPlayAll: () -> Unit, onPlayTrack: (Long) -> Unit, onRetry: () -> Unit,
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
                    Text(r.artist, style = t("body"), color = Tide.accent)
                    if (r.label.isNotEmpty()) Text(r.label, style = t("secondary"), color = Tide.textMuted)
                    val year = if (r.releaseDate > 0) Calendar.getInstance().apply { time = Date(r.releaseDate * 1000) }.get(Calendar.YEAR).toString() + " · " else ""
                    val minutes = (r.tracks.sumOf { it.duration } / 60).toInt()
                    Text("$year${r.tracks.size} tracks · $minutes min", style = t("secondary"), color = Tide.textMuted)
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
            }
        }
        items(r.tracks, key = { it.id }) { tr ->
            val limited = s.release.streamingLimit > 0 && (s.plays[tr.id] ?: 0) >= s.release.streamingLimit
            val playable = tr.streamable && !limited
            val caption = when { !tr.streamable -> if (r.preorder) "Preorder" else "Unavailable"; limited -> "Play limit reached"; else -> null }
            val playingRow = s.playingTrack == tr.id
            Row(Modifier.fillMaxWidth().background(if (tr.id == s.highlight) Tide.accentTint else Tide.accentTint.copy(alpha = 0f))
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
                trackHeart(tr.id, tr.title)
            }
        }
    }
}

// ---- Admin (undesigned; the gear on Home) ----

data class AdminState(val hour: Int, val day: Int, val pausedUntil: Long, val background: Boolean, val version: String)

@Composable
fun AdminScreen(s: AdminState, now: Long, onBack: () -> Unit, onReset: () -> Unit, onBackground: (Boolean) -> Unit, onLogOut: () -> Unit, onPretend429: (() -> Unit)? = null) {
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState())) {
        Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
        Text("Settings", style = t("screenTitle"), modifier = pad.semantics { heading() })
        Section("Pacing")
        Line("Calls this hour", "${s.hour} of 2,000")
        Line("Calls today", "${s.day} of 5,000")
        Line("Paused", if (s.pausedUntil > now) "until ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(s.pausedUntil))}" else "No")
        Action("Reset pacing", onReset)
        onPretend429?.let { Action("Pretend Bandcamp said 429", it) }
        Section("Background")
        Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).toggleable(s.background, role = Role.Switch, onValueChange = onBackground), verticalAlignment = Alignment.CenterVertically) {
            Text("Refresh the feed in the background", style = t("body"), modifier = Modifier.weight(1f))
            Switch(checked = s.background, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Tide.accent, checkedThumbColor = Tide.onAccent))
        }
        Section("Account")
        Action("Log out of Bandcamp", onLogOut)
        Line("Version", s.version)
    }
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

