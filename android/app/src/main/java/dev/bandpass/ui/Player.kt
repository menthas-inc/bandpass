package dev.bandpass.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.width
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.graphicsLayer
import dev.bandpass.bandcamp.Buyers
import dev.bandpass.bandcamp.Release
import java.util.Calendar
import java.util.Date
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide
import kotlin.math.roundToInt

/** What the player draws (frames 02, 03): the track, where it came from, where it is, and anything that went wrong. */
data class PlayerState(
    val ref: TrackRef?, val source: String, val playing: Boolean, val starting: Boolean,
    val positionMs: Long, val durationMs: Long, val note: String?,
)

/** 038 AC-20: the remote's strip: the words with the device's name in them, one button, and its own height reported for the room the pages leave. */
data class StripUi(val words: String, val device: String, val button: String, val busy: Boolean, val quiet: Boolean = false, val onHeight: (androidx.compose.ui.unit.Dp) -> Unit = {}, val onPress: () -> Unit)

private fun time(ms: Long) = (ms / 1000).let { "%d:%02d".format(it / 60, it % 60) }

/** Spec 034 AC-7: the press is confirmed here, so one by mistake sends nothing; the reason may stay empty. */
@Composable
fun MisfitDialog(ref: TrackRef, onSend: (String?) -> Unit, onDismiss: () -> Unit) {
    var why by remember { mutableStateOf("") }
    androidx.compose.material3.AlertDialog(onDismiss, title = { Text("Doesn't belong in ${ref.sceneName}?") },
        text = {
            Column {
                Text(listOf(ref.title, ref.artist).filter { it.isNotEmpty() }.joinToString(" · "), style = t("secondary"), color = Tide.textMuted)
                Box(Modifier.padding(top = 12.dp).fillMaxWidth().clip(rad("control")).background(Tide.surface1).padding(14.dp)) {
                    if (why.isEmpty()) Text("Why? (optional)", style = t("body"), color = Tide.textMuted, modifier = Modifier.clearAndSetSemantics {})
                    androidx.compose.foundation.text.BasicTextField(why, { why = it.take(dev.bandpass.sync.Wire.REASON_MAX) }, Modifier.fillMaxWidth().semantics { if (why.isEmpty()) contentDescription = "Why, optional" },
                        textStyle = t("body").copy(color = Tide.text), maxLines = 4, cursorBrush = androidx.compose.ui.graphics.SolidColor(Tide.accent))
                }
            }
        },
        confirmButton = { androidx.compose.material3.TextButton({ onSend(dev.bandpass.sync.Wire.reason(why)) }) { Text("Report", color = Tide.accent) } },
        dismissButton = { androidx.compose.material3.TextButton(onDismiss) { Text("Cancel", color = Tide.text) } })
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PlayerScreen(
    s: PlayerState, heart: @Composable () -> Unit,
    onCollapse: () -> Unit, onQueue: () -> Unit, onPrevious: () -> Unit, onPlayPause: () -> Unit, onNext: () -> Unit,
    onSeek: (Long) -> Unit, onRetry: () -> Unit,
    slots: List<PlayerSlot> = emptyList(), onSlot: (Int) -> Unit = {}, onMorePlaylists: () -> Unit = {},
    onArtist: () -> Unit = {}, onAlbum: () -> Unit = {}, onShare: () -> Unit = {},
    /** Spec 020 AC-22: Like this for what is playing, in the ••• menu; null with no token, and there is no ••• then. */
    onLike: (() -> Unit)? = null,
    /** Spec 034 AC-7: this track does not belong in its radio: in the ••• menu while a radio plays; [MisfitDialog] asks why. */
    onMisfit: (() -> Unit)? = null,
    /** The cover turns over to its album's tracks (the person, 2026-11-19): [back] null until read, [onTracks] asks for it on a turn. */
    back: CoverBack? = null, onTracks: () -> Unit = {}, onPlayTrack: (Long) -> Unit = {},
    onPreviousAlbum: () -> Unit = {}, onNextAlbum: () -> Unit = {},
    /** Spec 037: a guest's player: no playlists, names that are not links, a cover that does not turn. */
    guest: Boolean = false,
    /** Spec 038: music playing on another device; null draws the player as it was. */
    strip: StripUi? = null,
) {
    val ref = s.ref ?: return
    // 038 AC-17: while the other device does not answer only Play does anything, and it plays here.
    val on = strip?.quiet != true
    val flat = animationsOff()
    var turned by remember { mutableStateOf(false) }
    val turn by animateFloatAsState(if (turned) 180f else 0f, if (flat) snap() else tween(450), label = "turn")
    BackHandler(turned) { turned = false }
    // Play that leaves the album shows the new track's cover, as Next does with the cover up (the person, 2026-11-19).
    val release = back?.release
    if (turned && release != null && release.tracks.none { it.id == ref.trackId }) turned = false
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = sz("playerPad"))) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconAction(R.drawable.ic_collapse, "Collapse the player", onCollapse)
            Text(s.source, style = t("caption"), color = Tide.textMuted, modifier = Modifier.weight(1f), maxLines = 1)
            IconAction(R.drawable.ic_queue, "Queue", onQueue)
            // One queued by hand from a radio too: it came from there, though it does not make it the one playing.
            val stray = onMisfit?.takeIf { ref.scene >= 0 }
            if (onLike != null || stray != null) Box {
                var more by remember { mutableStateOf(false) }
                IconAction(R.drawable.ic_more, "More for ${ref.title}", { more = true })
                // The seed is the album whenever the track has one (LikeSeed.release); the menu says which (2026-12-05).
                androidx.compose.material3.DropdownMenu(more, { more = false }) {
                    if (onLike != null) MoreLikeItem(if (ref.type == "a" || ref.albumId > 0) "More like this album" else "More like this track", ref.title) { more = false; onLike() }
                    if (stray != null) androidx.compose.material3.DropdownMenuItem({ Text("Doesn't belong", style = t("body")) }, { more = false; stray() },
                        Modifier.semantics { contentDescription = "Doesn't belong in ${ref.sceneName}, ${ref.title}" },
                        leadingIcon = { androidx.compose.material3.Icon(painterResource(R.drawable.ic_close), null, tint = Tide.text) })
                }
            }
        }
        if (strip != null) RemoteStrip(strip, Modifier.padding(bottom = 8.dp).clip(rad("control")))
        // Swipe down on the upper half collapses the player, as the chevron and back do (AC-20); across it, left is Next and
        // right is Previous in the queue (the person, 2026-12-05).
        var pull by remember { mutableFloatStateOf(0f) }
        var slide by remember { mutableFloatStateOf(0f) }
        val next by rememberUpdatedState(if (on) onNext else ({}))
        val previous by rememberUpdatedState(if (on) onPrevious else ({}))
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().pointerInput(Unit) {
            detectVerticalDragGestures(onDragEnd = { if (pull > 120.dp.toPx()) onCollapse(); pull = 0f }) { c, d -> c.consume(); pull += d }
        }.pointerInput(Unit) {
            detectHorizontalDragGestures(onDragEnd = { when { slide < -80.dp.toPx() -> next(); slide > 80.dp.toPx() -> previous() }; slide = 0f }, onDragCancel = { slide = 0f }) { c, d -> c.consume(); slide += d }
        }, contentAlignment = Alignment.Center) {
            // As large as the screen allows: 12 dp from its edges, past the player's own margin, and never taller than the room above the controls (the person, 2026-11-03).
            val side = minOf(maxWidth + (sz("playerPad") - 12.dp) * 2, maxHeight)
            Box(Modifier.requiredSize(side).testTag("cover").graphicsLayer { rotationY = turn; cameraDistance = 12f * density }) {
                if (turn <= 90f) Art(TrackRef.artUrl(ref.artId, 10), "card", side, (if (guest) Modifier else Modifier.clickable(onClickLabel = "Show the tracks", role = Role.Button) { turned = true; onTracks() })
                    .semantics { contentDescription = "Cover of ${ref.album.ifEmpty { ref.title }}" })
                else CoverTracks(back, ref.trackId, onPlayTrack, { turned = false }, Modifier.graphicsLayer { rotationY = 180f })
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                // What is playing: a release of one track, an album's featured track chosen for the person, or a track from inside an album (the person, 2026-11-03).
                Text(when { ref.type == "t" && ref.albumId <= 0 -> "Single track"; ref.type == "t" -> "From the album"; ref.lead -> "${dev.bandpass.feed.Picks.leadLabel(ref.how)} · from an album"; else -> "From the album" },
                    style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(bottom = 4.dp))
                // The title and the album open the album, the artist their page (feature spec item 12).
                // A guest has no album or artist page to go to: the names are plain text.
                @Composable fun name(text: String, style: androidx.compose.ui.text.TextStyle, color: androidx.compose.ui.graphics.Color, onClick: () -> Unit, modifier: Modifier, maxLines: Int = 1) =
                    if (guest) Text(text, style = style, color = color, maxLines = maxLines, overflow = TextOverflow.Ellipsis, modifier = modifier) else NameLink(text, style, color, onClick, modifier, maxLines)
                name(ref.title, t("playerTitle"), Tide.text, onAlbum, Modifier.semantics { heading() }, maxLines = 2)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (ref.artist.isNotEmpty()) name(ref.artist, t("playerLinks"), Tide.textMuted, onArtist, Modifier.weight(1f, fill = false))
                    if (ref.artist.isNotEmpty() && ref.album.isNotEmpty() && ref.album != ref.title) Text("  ·  ", style = t("playerLinks"), color = Tide.textMuted)
                    if (ref.album.isNotEmpty() && ref.album != ref.title) name(ref.album, t("playerLinks"), Tide.textMuted, onAlbum, Modifier.weight(1f, fill = false))
                }
            }
            heart()
            IconAction(R.drawable.ic_share, "Share ${ref.title}", onShare)
        }
        if (s.note != null) Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(s.note, style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
            Text("Retry", style = t("secondary"), color = Tide.accent, modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onRetry).padding(8.dp))
        }
        // Material's own wavy progress as the scrubber; it seeks like a slider, for a finger and for TalkBack (AC-21).
        Seekable(s, onSeek, Modifier.fillMaxWidth(), on) { p ->
            LinearWavyProgressIndicator(progress = { p }, modifier = Modifier.fillMaxWidth(),
                color = Tide.accent, trackColor = Tide.surfaceSelected, amplitude = { if (flat) 0f else 1f })
        }
        Row { Text(time(s.positionMs), style = t("time"), color = Tide.textMuted); Spacer(Modifier.weight(1f)); Text(time(s.durationMs), style = t("time"), color = Tide.textMuted) }
        // The album jumps at the edges, the track skips larger and spread evenly with play in the room between (the person, 2026-11-19).
        Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            IconAction(R.drawable.ic_previous_album, "Previous album", onPreviousAlbum, tint = Tide.textMuted, enabled = on, size = 28.dp)
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_previous, "Previous", onPrevious, Modifier.size(sz("transportSide")), enabled = on, size = 36.dp)
                Box(Modifier.size(sz("play")).clip(CircleShape).background(Tide.accent), contentAlignment = Alignment.Center) {
                    PlayButton(s.playing || s.starting, s.starting && !flat, playLabel(ref, strip), onPlayPause, size = 32.dp, tint = Tide.onAccent)
                    if (s.starting && flat) Text("…", color = Tide.onAccent, modifier = Modifier.semantics { contentDescription = "Starting" })
                }
                IconAction(R.drawable.ic_next, "Next", onNext, Modifier.size(sz("transportSide")), enabled = on, size = 36.dp)
            }
            IconAction(R.drawable.ic_next_album, "Next album", onNextAlbum, tint = Tide.textMuted, enabled = on, size = 28.dp)
        }
        if (!guest) PlayerPlaylists(slots, onSlot, onMorePlaylists)
        Spacer(Modifier.height(16.dp))
    }
}

/** The cover's back once read: [release] null when it could not be; [buyers] null while not known. */
data class CoverBack(val release: Release?, val buyers: Buyers? = null)

/** "2021 · 312 buyers", "1,000+ buyers" past what was read; whichever half is known. */
private fun coverLine(release: Release?, buyers: Buyers?): String? = listOfNotNull(
    release?.releaseDate?.takeIf { it > 0 }?.let { Calendar.getInstance().apply { time = Date(it * 1000) }.get(Calendar.YEAR).toString() },
    buyers?.let { b -> val n = b.fanIds.size; "%,d%s %s".format(n, if (b.complete) "" else "+", if (n == 1 && b.complete) "buyer" else "buyers") },
).joinToString(" · ").ifEmpty { null }

/** The back of the cover: the album's tracks, the playing one marked; a tap plays as the album page's row does. The switch at the top right turns it back. */
@Composable
private fun CoverTracks(back: CoverBack?, playing: Long, onPlay: (Long) -> Unit, onCover: () -> Unit, modifier: Modifier) {
    val release = back?.release
    val list = rememberLazyListState()
    LaunchedEffect(release?.key) { release?.tracks?.indexOfFirst { it.id == playing }?.takeIf { it >= 0 }?.let { list.scrollToItem(it) } }
    // A tap anywhere a track row does not take turns the card back, as the switch does: a short album leaves most of it empty (the person, 2026-12-05).
    Column(modifier.fillMaxSize().clip(rad("card")).background(Tide.surface1).clickable(onClickLabel = "Show the cover", role = Role.Button, onClick = onCover)) {
        Row(Modifier.padding(start = 16.dp, end = 4.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(release?.title ?: if (back == null) "Opening…" else "Couldn't open this album", style = t("rowTitle"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                coverLine(release, back?.buyers)?.let { Text(it, style = t("caption"), color = Tide.textMuted, maxLines = 1) }
            }
            IconAction(R.drawable.ic_cover, "Show the cover", onCover)
        }
        if (release != null) LazyColumn(Modifier.fillMaxSize(), state = list, contentPadding = PaddingValues(bottom = 8.dp)) {
            items(release.tracks, key = { it.id }) { tr ->
                Row(Modifier.fillMaxWidth().playingRow(tr.id == playing).clickable(enabled = tr.streamable, role = Role.Button) { onPlay(tr.id) }
                    .defaultMinSize(minHeight = sz("trackRow")).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${tr.num}", style = t("time"), color = Tide.textMuted, modifier = Modifier.width(28.dp))
                    Text(tr.title, style = t("rowTitle"), color = when { tr.id == playing -> Tide.accent; tr.streamable -> Tide.text; else -> Tide.textDisabled },
                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    if (tr.duration > 0) Text(time((tr.duration * 1000).toLong()), style = t("time"), color = Tide.textMuted)
                }
            }
        }
    }
}

/** The floating mini player above every page (AC-20); a press anywhere but its controls opens the player. */
@Composable
fun MiniPlayer(s: PlayerState, heart: @Composable () -> Unit, onExpand: () -> Unit, onPlayPause: () -> Unit, modifier: Modifier = Modifier, onPrevious: () -> Unit = {}, onNext: () -> Unit = {}, onSeek: (Long) -> Unit = {}, strip: StripUi? = null) {
    val ref = s.ref ?: return
    val on = strip?.quiet != true
    Column(modifier.padding(horizontal = 12.dp).fillMaxWidth().clip(rad("row")).background(Tide.miniPlayer)) {
        if (strip != null) RemoteStrip(strip, Modifier.padding(bottom = 8.dp))
        Row(Modifier.defaultMinSize(minHeight = sz("miniPlayer")).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).clickable(role = Role.Button, onClick = onExpand).semantics(mergeDescendants = true) { contentDescription = "Open the player, ${ref.title} by ${ref.artist}" }.padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Art(TrackRef.artUrl(ref.artId, 16), "artSmall", 44.dp)
                Column(Modifier.padding(start = 12.dp)) {
                    Text(ref.title, style = t("body"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    // The player's line (loading slowly, no connection) in the artist's place, so a press never seems stuck (2026-12-13).
                    Text(s.note ?: ref.artist, style = t("caption"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            heart()
            // Skip both ways from any list, without opening the player (the person, 2026-11-03).
            IconAction(R.drawable.ic_previous, "Previous", onPrevious, enabled = on)
            PlayButton(s.playing || s.starting, s.starting, playLabel(ref, strip), onPlayPause)
            IconAction(R.drawable.ic_next, "Next", onNext, enabled = on)
        }
        // Scrub from any list (the person, 2026-11-03): the times either side, the bar a full 48 dp to touch.
        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(time(s.positionMs), style = t("time"), color = Tide.textMuted)
            Seekable(s, onSeek, Modifier.weight(1f).padding(horizontal = 10.dp), on) { p ->
                Canvas(Modifier.fillMaxWidth().height(14.dp)) {
                    val y = size.height / 2
                    val x = size.width * p
                    drawLine(Tide.surfaceSelected, Offset(0f, y), Offset(size.width, y), 4.dp.toPx(), StrokeCap.Round)
                    drawLine(Tide.accent, Offset(0f, y), Offset(x, y), 4.dp.toPx(), StrokeCap.Round)
                    drawCircle(Tide.accent, 6.dp.toPx(), Offset(x, y))
                }
            }
            Text(time(s.durationMs), style = t("time"), color = Tide.textMuted)
        }
    }
}

/** 038 AC-22: the play control says whose music it presses; a quiet player's Play is Carry on here, so it names nobody. */
private fun playLabel(ref: TrackRef, strip: StripUi?) = if (strip == null || strip.quiet) ref.title else "${ref.title} on ${strip.device}"

/** Solid accent: "Playing on **Pixel 9**" and one button. The name is in 500 and truncates first; from a font scale of 1.5 the button goes under the words. */
@Composable
internal fun RemoteStrip(strip: StripUi, modifier: Modifier = Modifier) {
    val density = androidx.compose.ui.platform.LocalDensity.current
    val parts = strip.words.split(strip.device, limit = 2)
    val before = parts[0]; val after = parts.getOrElse(1) { "" }
    // One thing to TalkBack, with the device's name in it (AC-22).
    @Composable fun words(m: Modifier) = Row(m.semantics(mergeDescendants = true) { contentDescription = strip.words }) {
        Text(before, style = t("secondary"), color = Tide.onAccent, maxLines = 1)
        Text(strip.device, style = t("secondary").copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium), color = Tide.onAccent, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
        Text(after, style = t("secondary"), color = Tide.onAccent, maxLines = 1)
    }
    @Composable fun pill() = Box(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, enabled = !strip.busy, onClick = strip.onPress)
        .semantics { contentDescription = strip.button; stateDescription = if (strip.busy) "Working" else "" }, contentAlignment = Alignment.Center) {
        Box(Modifier.defaultMinSize(minHeight = 32.dp).clip(CircleShape).background(Tide.miniPlayer).padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
            Text(strip.button, style = t("secondary"), color = Tide.text, maxLines = 1, modifier = Modifier.alpha(if (strip.busy) 0f else 1f))
            if (strip.busy) androidx.compose.material3.CircularProgressIndicator(Modifier.size(18.dp), color = Tide.text, strokeWidth = 2.dp)
        }
    }
    val base = modifier.fillMaxWidth().background(Tide.accent).defaultMinSize(minHeight = sz("minTouch")).padding(start = 16.dp, end = 8.dp)
        .onSizeChanged { with(density) { strip.onHeight(it.height.toDp()) } }
    if (density.fontScale >= 1.5f) Column(base.padding(vertical = 8.dp)) { words(Modifier.fillMaxWidth()); pill() }
    else Row(base, verticalAlignment = Alignment.CenterVertically) { words(Modifier.weight(1f)); Spacer(Modifier.width(12.dp)); pill() }
}

/** Seeks like a slider, by a tap, a drag or TalkBack's set-progress, at the full 48 dp height; [bar] draws it at the given fraction. */
@Composable
private fun Seekable(s: PlayerState, onSeek: (Long) -> Unit, modifier: Modifier, enabled: Boolean = true, bar: @Composable (Float) -> Unit) {
    val fraction = if (s.durationMs > 0) (s.positionMs.toFloat() / s.durationMs).coerceIn(0f, 1f) else 0f
    var drag by remember { mutableFloatStateOf(-1f) }
    Box(modifier.height(sz("minTouch"))
        .semantics {
            contentDescription = "Position"
            stateDescription = "${time(s.positionMs)} of ${time(s.durationMs)}"
            progressBarRangeInfo = ProgressBarRangeInfo(fraction, 0f..1f)
            if (enabled) setProgress { v -> onSeek((v.coerceIn(0f, 1f) * s.durationMs).toLong()); true } else disabled()
        }
        .then(if (!enabled) Modifier.alpha(0.4f) else Modifier.pointerInput(s.durationMs) { detectTapGestures { onSeek((it.x / size.width * s.durationMs).toLong()) } }
        .pointerInput(s.durationMs) {
            detectHorizontalDragGestures(onDragEnd = { if (drag >= 0) onSeek((drag * s.durationMs).toLong()); drag = -1f }) { c, _ -> drag = (c.position.x / size.width).coerceIn(0f, 1f) }
        }), contentAlignment = Alignment.Center) { bar(if (drag >= 0) drag else fraction) }
}

/** The queue (undesigned; feature spec item 13): reorder by dragging the handle, or by TalkBack's move actions. */
@Composable
fun QueueSheet(source: String, items: List<TrackRef>, index: Int, onMove: (Int, Int) -> Unit, onRemove: (Int) -> Unit, onClear: () -> Unit, onClose: () -> Unit, enabled: Boolean = true) {
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconAction(R.drawable.ic_close, "Close the queue", onClose)
            Text("Queue", style = t("sheetTitle"), modifier = Modifier.weight(1f).semantics { heading() })
            Text("Clear", style = t("body"), color = if (enabled) Tide.accent else Tide.textDisabled, modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(enabled, role = Role.Button, onClick = onClear).padding(12.dp))
        }
        Text(source, style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(horizontal = 20.dp))
        LazyColumn {
            itemsIndexed(items, key = { i, r -> "$i:${r.trackId}" }) { i, r ->
                var dy by remember { mutableFloatStateOf(0f) }
                val rowPx = with(androidx.compose.ui.platform.LocalDensity.current) { sz("trackRow").toPx() }
                Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("trackRow")).playingRow(i == index).padding(start = 8.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(sz("minTouch"))
                        .pointerInput(i, enabled) { if (enabled) detectDragGesturesAfterLongPress(onDragEnd = { val to = (i + (dy / rowPx).roundToInt()).coerceIn(0, items.lastIndex); if (to != i) onMove(i, to); dy = 0f }) { c, d -> c.consume(); dy += d.y } }
                        .semantics {
                            contentDescription = "Reorder ${r.title}"
                            if (enabled) customActions = listOfNotNull(
                                if (i > 0) CustomAccessibilityAction("Move up") { onMove(i, i - 1); true } else null,
                                if (i < items.lastIndex) CustomAccessibilityAction("Move down") { onMove(i, i + 1); true } else null,
                            )
                        }, contentAlignment = Alignment.Center) { Icon(painterResource(R.drawable.ic_drag_handle), null, tint = if (enabled) Tide.textMuted else Tide.textDisabled) }
                    Column(Modifier.weight(1f)) {
                        Text(r.title, style = t("rowTitle"), color = if (i == index) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(r.artist, style = t("caption"), color = Tide.textMuted, maxLines = 1)
                    }
                    if (i != index) IconAction(R.drawable.ic_close, "Remove ${r.title}", { onRemove(i) }, enabled = enabled)
                }
            }
        }
    }
}
