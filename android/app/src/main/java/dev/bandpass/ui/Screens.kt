package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.unit.sp
import dev.bandpass.data.HistoryRow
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
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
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

/** Whether the floating mini player is on screen now; the main screen provides it, nothing on screen by default. */
internal val LocalPlayerShown = androidx.compose.runtime.compositionLocalOf { false }

/** The floating mini player's own height with its margin: the bar, its scrubber, and the space under and over them. One number, so a page cannot fall behind when the player grows. */
internal fun playerRoom() = sz("miniPlayer") + sz("minTouch") + 24.dp

/** 038: the remote's strip above the mini player's row, and its margin: the room the pages leave grows by it, and is 0 with no player elsewhere (AC-23). */
internal val LocalStripRoom = androidx.compose.runtime.compositionLocalOf { 0.dp }

/** Room under the floating mini player and the navigation bar, so the last row is never covered. */
@Composable
internal fun bottomRoom() = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + playerRoomNow())

/** [playerRoom] while the mini player is on screen, none while it is not. */
@Composable
internal fun playerRoomNow() = if (LocalPlayerShown.current) playerRoom() + LocalStripRoom.current else 0.dp

// ---- Home (frame 01) ----

data class HomeState(
    val feedAge: String, val unheard: Int, val covers: List<String?>,
    val owned: Int, val wished: Int, val following: Int = 0, val playlists: Int = 0,
    /** Spec 021: the For you card, or null while the phone is not connected to the server. */
    val forYou: ForYouCard? = null,
    /** Spec 027 AC-11: how many Like this links the phone holds; the row is drawn from one up, and never without a token. */
    val recent: Int = 0,
    /** Direction C (design/decisions.md 2026-12-05): the week line, and how many albums History holds. */
    val week: WeekStats? = null, val heardTotal: Int = 0,
    /** Spec 030 AC-6: the Fans to follow card beside Radio. */
    val fans: FansCard? = null,
    /** Spec 032 AC-1: Radio opens while the phone is connected to the server. */
    val radio: Boolean = false,
    /** Spec 034 AC-8: a radio is on the player. */
    val radioOn: Boolean = false,
)

/** Spec 030 AC-6: how many fans to follow are left, or why there are none. */
data class FansCard(val line: String, val covers: List<String?> = emptyList())

/** Home's first row: this week's hearted and bought, and albums heard in each of the last fourteen weeks (the last is this week), with the weeks that start a month. */
data class WeekStats(val hearted: Int, val bought: Int, val perWeek: List<Int>, val months: List<Pair<Int, String>>)

/**
 * Spec 021 item 1: the server's nightly list on Home. [note]: the list's age or why there is none. [count]: how many albums
 * are unheard, or the screen's own result line while a filter is on, since the button plays what the screen shows.
 */
data class ForYouCard(val note: String?, val count: String?, val covers: List<String?>, val canPlay: Boolean)

@Composable
fun HomeScreen(
    s: HomeState, onFeed: () -> Unit, onPlayFeed: () -> Unit, onAdmin: () -> Unit, onOwned: () -> Unit = {}, onWishlist: () -> Unit = {}, onFollowing: () -> Unit = {}, onSearch: () -> Unit = {},
    onPlaylists: () -> Unit = {}, onForYou: () -> Unit = {}, onPlayForYou: () -> Unit = {}, onRecent: () -> Unit = {}, onHistory: () -> Unit = {}, onFans: () -> Unit = {},
    onRadio: () -> Unit = {},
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
        s.week?.let { w -> item { WeekCard(w, pad.padding(top = 16.dp)) } }
        // The two lists side by side, each with Play on its covers. Spec 021: For you only while connected; with no list, its line says why and there is no Play.
        item {
            Row(pad.padding(top = if (s.week == null) 16.dp else 8.dp).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val unheard = if (s.unheard == 1) "1 unheard" else "%,d unheard".format(s.unheard)
                // The age is the feed page's to show (the person, 2026-12-05: the two cards the same height); a screen reader still hears it.
                ListTile("Feed", "Feed, $unheard, ${s.feedAge}", listOf(unheard), s.covers, "Play the feed", onFeed, onPlayFeed, Modifier.weight(1f))
                s.forYou?.let { f ->
                    val lines = listOfNotNull(f.count, f.note)
                    ListTile("For you", "For you" + lines.joinToString("") { ", $it" }, lines, f.covers, "Play For you".takeIf { f.canPlay }, onForYou, onPlayForYou, Modifier.weight(1f))
                }
            }
        }
        // Spec 030 AC-6: the second pair, drawn as the lists above it are: Fans to follow with three of their photos, and Radio to come.
        item {
            Row(pad.padding(top = 8.dp).height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                s.fans?.let { f -> ListTile("Fans to follow", "Fans to follow, ${f.line}", listOf(f.line), f.covers, null, onFans, {}, Modifier.weight(1f)) } ?: Spacer(Modifier.weight(1f))
                RadioTile(Modifier.weight(1f), s.radio, s.radio && s.radioOn, onRadio)
            }
        }
        item {
            // No title (the person, 2026-12-05): the icons say what it is, and the wider gap sets yours apart from the lists.
            Row(pad.padding(top = 20.dp).fillMaxWidth().clip(rad("card")).background(Tide.surface1).padding(4.dp)) {
                ShelfGroup(R.drawable.ic_shelf_owned, "Owned", s.owned, Tide.textMuted, onOwned, Modifier.weight(1f))
                ShelfGroup(R.drawable.ic_shelf_wishlist, "Wishlist", s.wished, Tide.accent, onWishlist, Modifier.weight(1f))
                ShelfGroup(R.drawable.ic_shelf_playlists, "Playlists", s.playlists, Tide.textMuted, onPlaylists, Modifier.weight(1f))
            }
        }
        // What was heard, who is followed, the last Like this lists (027 AC-11: drawn from one up, and never without a token).
        item {
            Column(pad.padding(top = 12.dp).fillMaxWidth().clip(rad("card")).background(Tide.surface1)) {
                LogRow("History", s.heardTotal, onHistory)
                LogRow("Following", s.following, onFollowing, divider = true)
                if (s.recent > 0) LogRow("Recent lists", s.recent, onRecent, divider = true)
            }
        }
    }
}

/** This week's heard, hearted and bought, and the albums heard each week for fourteen weeks with the months marked under them. */
@Composable
private fun WeekCard(w: WeekStats, modifier: Modifier) {
    Row(modifier.fillMaxWidth().clip(rad("row")).background(Tide.surface1).padding(16.dp), verticalAlignment = Alignment.Bottom) {
        Column(Modifier.semantics(mergeDescendants = true) {}) {
            Text("This week", style = t("caption"), color = Tide.textMuted, modifier = Modifier.semantics { heading() })
            Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Stat(w.perWeek.lastOrNull() ?: 0, "heard", Tide.text)
                Stat(w.hearted, "hearted", Tide.accent)
                Stat(w.bought, "bought", Tide.text)
            }
        }
        WeekLine(w.perWeek, w.months, Modifier.weight(1f).padding(start = 16.dp))
    }
}

@Composable
private fun Stat(n: Int, name: String, colour: androidx.compose.ui.graphics.Color) = Column {
    Text("%,d".format(n), style = t("count").copy(fontSize = 20.sp), color = colour)
    Text(name, style = t("caption"), color = Tide.textMuted)
}

@Composable
private fun WeekLine(perWeek: List<Int>, months: List<Pair<Int, String>>, modifier: Modifier) {
    val inset = 3.dp
    fun xAt(i: Int, width: Float, inset: Float) = inset + if (perWeek.size < 2) 0f else i * (width - 2 * inset) / (perWeek.size - 1)
    Column(modifier.semantics(mergeDescendants = true) { contentDescription = "Albums heard each week, last ${perWeek.size} weeks: ${perWeek.joinToString()}" }) {
        Canvas(Modifier.fillMaxWidth().height(40.dp)) {
            val i = inset.toPx(); val top = i; val bottom = size.height - i
            val most = (perWeek.maxOrNull() ?: 0).coerceAtLeast(1)
            fun y(v: Int) = bottom - (bottom - top) * v / most
            months.forEach { (k, _) -> val x = xAt(k, size.width, i); drawLine(Tide.textDisabled, Offset(x, size.height - 4.dp.toPx()), Offset(x, size.height), 1.dp.toPx()) }
            val line = Path().apply { perWeek.forEachIndexed { k, v -> if (k == 0) moveTo(xAt(k, size.width, i), y(v)) else lineTo(xAt(k, size.width, i), y(v)) } }
            drawPath(line, Tide.accent, style = Stroke(1.5.dp.toPx()))
            perWeek.lastOrNull()?.let { drawCircle(Tide.accent, 2.5.dp.toPx(), Offset(xAt(perWeek.size - 1, size.width, i), y(it))) }
        }
        // Each month's name centred under its week, kept inside the line's width.
        Layout(content = { months.forEach { Text(it.second, style = t("count"), color = Tide.textMuted) } }, modifier = Modifier.fillMaxWidth().padding(top = 2.dp)) { ms, c ->
            val placed = ms.map { it.measure(c.copy(minWidth = 0)) }
            val width = c.maxWidth
            layout(width, placed.maxOfOrNull { it.height } ?: 0) {
                placed.forEachIndexed { k, p -> p.place((xAt(months[k].first, width.toFloat(), inset.toPx()).toInt() - p.width / 2).coerceIn(0, (width - p.width).coerceAtLeast(0)), 0) }
            }
        }
    }
}

/** A list to play: three covers fanned across the card, Play on the front one's corner, its name and lines under them. Without [play] there is nothing to press but the tile. */
@Composable
private fun ListTile(name: String, spoken: String, lines: List<String>, covers: List<String?>, play: String?, onOpen: () -> Unit, onPlay: () -> Unit, modifier: Modifier) {
    Column(modifier.fillMaxHeight().clip(rad("row")).background(Tide.surface1).clickable(role = Role.Button, onClick = onOpen).semantics { contentDescription = spoken }.padding(12.dp)) {
        // The fan spans the card: a cover is 64 % of its width and steps 28 % of its own width right and 9 % down from the one behind.
        Box(Modifier.fillMaxWidth().aspectRatio(1.56f / 1.18f)) {
            // Back to front: the newest cover last, on top.
            (2 downTo 0).forEach { i ->
                val step = 2 - i
                Box(Modifier.fillMaxWidth(1 / 1.56f).aspectRatio(1f)
                    .layout { m, c -> val p = m.measure(c); layout(p.width, p.height) { p.place((p.width * 0.28f * step).toInt(), (p.height * 0.09f * step).toInt()) } }
                    .clip(rad("artSmall")).background(Tide.surface2)) {
                    covers.getOrNull(i)?.let { AsyncImage(model = it, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.matchParentSize()) }
                }
            }
            if (play != null) Box(Modifier.align(Alignment.BottomEnd).size(sz("minTouch")).clickable(role = Role.Button, onClick = onPlay).semantics { contentDescription = play }, contentAlignment = Alignment.Center) {
                Box(Modifier.size(sz("controlVisual")).border(2.dp, Tide.baseMid, CircleShape).padding(2.dp).clip(CircleShape).background(Tide.accent), contentAlignment = Alignment.Center) {
                    Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                }
            }
        }
        Text(name, style = t("rowTitle"), modifier = Modifier.padding(top = 8.dp).semantics { heading() })
        lines.forEachIndexed { i, l -> Text(l, style = if (i == 0) t("count") else t("caption"), color = Tide.textMuted) }
    }
}

/**
 * Radio (spec 032): a list tile's frame with the radio tower, 87 dp, where the covers go, on a still of the background's
 * contour map in the accent so it is not bare beside the covers (the person, 2026-12-07); graphite while not connected.
 */
@Composable
private fun RadioTile(modifier: Modifier, live: Boolean, on: Boolean, onClick: () -> Unit) {
    // Spec 032 AC-1: connected, it opens Radio; not connected, it says so and has nothing to press.
    val line = if (live) "play a radio" else "not connected"
    val tint = if (live) Tide.accent else Tide.textDisabled
    val ink = if (live) Tide.accent else Tide.mapLines[2]
    Column(modifier.fillMaxHeight().clip(rad("row")).background(Tide.surface1)
        .then(if (live) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
        .semantics(mergeDescendants = true) { contentDescription = "Radio, $line"; if (on) stateDescription = "Playing" }.padding(12.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(1.56f / 1.18f).clip(rad("artSmall")).background(Tide.mapBase).contourMap(ink),
            contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.ic_radio), null, tint = tint, modifier = Modifier.size(87.dp))
        }
        Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Radio", style = t("rowTitle"), color = if (live) Tide.text else Tide.textMuted)
            if (on) Wave(Modifier.padding(start = 10.dp))
        }
        Text(line.replaceFirstChar { it.uppercase() }, style = t("count"), color = if (live) Tide.textMuted else Tide.textDisabled)
    }
}

/** A still of the background's contour map ([TideMap]) in [ink], the index contours stronger. */
private fun Modifier.contourMap(ink: androidx.compose.ui.graphics.Color): Modifier = composed {
    val map = remember { dev.bandpass.ui.theme.TideMap() }
    val made = remember { floatArrayOf(0f, 0f) }
    val paint = remember { android.graphics.Paint().apply { isAntiAlias = true; style = android.graphics.Paint.Style.STROKE } }
    drawBehind {
        if (size.width <= 0f) return@drawBehind
        if (made[0] != size.width || made[1] != size.height) { map.frame(size.width, size.height, false, 40.0); made[0] = size.width; made[1] = size.height }
        val canvas = drawContext.canvas.nativeCanvas
        paint.strokeWidth = density; paint.color = ink.copy(alpha = 0.22f).toArgb()
        canvas.drawLines(map.lines.a, 0, map.lines.n, paint)
        paint.color = ink.copy(alpha = 0.45f).toArgb()
        canvas.drawLines(map.index.a, 0, map.index.n, paint)
    }
}

/** One of the shelf's three, centred in its third: its 58 dp icon in the accent (it is yours), its name and count under it. */
@Composable
private fun ShelfGroup(icon: Int, name: String, count: Int, countColour: androidx.compose.ui.graphics.Color, onClick: () -> Unit, modifier: Modifier) {
    Column(modifier.clip(rad("control")).clickable(role = Role.Button, onClick = onClick).semantics(mergeDescendants = true) {}.padding(vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(painterResource(icon), null, tint = Tide.accent, modifier = Modifier.size(58.dp))
        Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = t("caption"))
            Text("%,d".format(count), style = t("count"), color = countColour, modifier = Modifier.padding(start = 4.dp))
        }
    }
}

@Composable
private fun LogRow(name: String, count: Int, onClick: () -> Unit, divider: Boolean = false) {
    if (divider) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Tide.outline))
    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("trackRow")).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp)
        .semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
        Text(name, style = t("body"), modifier = Modifier.weight(1f))
        Text("%,d".format(count), style = t("count"), color = Tide.textMuted)
    }
}

// ---- History ----

/** Every heard album, newest first, in calendar weeks; each week says how many were heard, and lists the ones this phone can name. */
@Composable
fun HistoryScreen(rows: List<HistoryRow>, now: Long, onBack: () -> Unit, onOpen: (HistoryRow) -> Unit) {
    val thisWeek = remember(now) { Weeks.startOf(now) }
    val weeks = remember(rows) { rows.groupBy { Weeks.startOf(it.at) } }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("history", ready = rows.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Text("History", style = t("screenTitle"), modifier = pad.semantics { heading() })
            if (rows.isEmpty()) Placeholder("Nothing heard yet. An album is here once one of its tracks plays past the heard mark.")
        }
        weeks.forEach { (start, heard) ->
            item(key = "w$start") {
                Row(pad.padding(top = 20.dp, bottom = 4.dp).semantics(mergeDescendants = true) { heading() }, verticalAlignment = Alignment.CenterVertically) {
                    Text(Weeks.name(start, thisWeek), style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
                    Text("%,d heard".format(heard.size), style = t("count"), color = Tide.textMuted)
                }
            }
            items(heard.filter { it.title != null && it.bandId != null }, key = { it.key }) { r ->
                Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")).clickable(role = Role.Button) { onOpen(r) }.padding(horizontal = 20.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Art(TrackRef.artUrl(r.artId ?: 0, 16), "artSmall", 52.dp)
                    Column(Modifier.padding(start = 12.dp).weight(1f)) {
                        Text(r.title!!, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(r.artist.orEmpty(), style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text(Weeks.day(r.at, now), style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(start = 12.dp))
                }
            }
        }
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
data class SyncUi(val line: String, val connected: Boolean, val asking: Boolean, val hasServer: Boolean = true, val devices: Boolean = false)
data class AdminState(val hour: Int, val day: Int, val pausedUntil: Long, val background: Boolean, val version: String, val radio: dev.bandpass.feed.RadioStart = dev.bandpass.feed.RadioStart.Default)

@Composable
fun AdminScreen(
    s: AdminState, now: Long, onBack: () -> Unit, onReset: () -> Unit, onBackground: (Boolean) -> Unit, onLogOut: () -> Unit, onPretend429: (() -> Unit)? = null,
    onExport: () -> Unit = {}, onImport: () -> Unit = {},
    sync: SyncUi? = null, onConnect: (String) -> Unit = {}, onDisconnect: () -> Unit = {}, onDevices: (Boolean) -> Unit = {},
    onRadioStart: (dev.bandpass.feed.RadioStart) -> Unit = {},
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
        // Spec 036, decision 4: one setting for every radio; a radio's own sheet has none.
        Section("Radio albums start on")
        RadioStartGroup(s.radio, onRadioStart)
        // 006 AC-19: what was heard, the same on every device with the token. The same words as the extension's options page.
        sync?.let { s ->
            Section("Sync")
            if (!s.hasServer) Line("Server", "None in this build")
            else {
                if (s.asking) TokenField(onConnect)
                Text(s.line, style = t("body"), color = Tide.textMuted, modifier = pad.fillMaxWidth().padding(vertical = 14.dp).semantics { liveRegion = LiveRegionMode.Polite })
                // 038 AC-24: whether this phone can play for, or be played from, the fan's other devices.
                if (s.connected) Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).toggleable(s.devices, role = Role.Switch, onValueChange = onDevices), verticalAlignment = Alignment.CenterVertically) {
                    Text("Use with my other devices", style = t("body"), modifier = Modifier.weight(1f))
                    Switch(checked = s.devices, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Tide.accent, checkedThumbColor = Tide.onAccent))
                }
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
fun LapsedScreen(onLogIn: () -> Unit, onListen: () -> Unit = {}) {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(painterResource(R.drawable.ic_mark), null, tint = Tide.mark, modifier = Modifier.padding(bottom = 20.dp).size(56.dp))
            Text("Log in to Bandcamp again", style = t("sheetTitle"))
            Text("Log in", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(top = 20.dp).clip(rad("pill")).background(Tide.accent)
                .clickable(role = Role.Button, onClick = onLogIn).defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 28.dp, vertical = 12.dp))
            // Spec 037 AC-6: the radios need no login.
            Text("Listen to radios", style = t("body"), color = Tide.accent, modifier = Modifier.padding(top = 8.dp).defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onListen).padding(horizontal = 16.dp, vertical = 12.dp))
        }
    }
}

