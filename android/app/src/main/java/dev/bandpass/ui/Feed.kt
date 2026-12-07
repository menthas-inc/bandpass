package dev.bandpass.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.data.FeedRun
import dev.bandpass.feed.Order
import dev.bandpass.feed.TasteNote
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import dev.bandpass.feed.Range
import dev.bandpass.feed.Selection
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide

/** A range walk or a Rebuild under way, in days read of days asked (AC-10). */
data class Walk(val done: Long, val of: Long)

data class FeedState(
    val view: FeedView, val age: String, val status: Status, val selection: Selection,
    /** Who bought's names and photos, from the feed's own `fan_info`. */
    val fanNames: Map<Long, String> = emptyMap(), val fanImages: Map<Long, Long> = emptyMap(),
    val walk: Walk? = null,
    /** Spec 021: how many entries Not for me holds, for the sheet's Hidden line; the feed leaves its releases out. */
    val hidden: Int = 0,
    /** Spec 026: where the order Your taste stands. */
    val taste: TasteNote = TasteNote(),
    /** Spec 033: the fan's scenes over the list; null, none drawn. */
    val scenes: SceneUi? = null,
)

private fun Selection.orderLabel() = if (reversed) order.backward else order.forward

// ---- Feed (frame 05) ----

@Composable
fun FeedScreen(
    s: FeedState, heart: @Composable (FeedEntry.Row) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onRefresh: () -> Unit, onSelect: ((Selection) -> Selection) -> Unit, onRebuild: () -> Unit, onStop: () -> Unit,
    onOpen: (FeedEntry.Row) -> Unit, onPlay: (FeedEntry.Row) -> Unit, onLoad: (FeedRun) -> Unit, onShare: (FeedEntry.Row) -> Unit = {},
    onMarkHeard: (FeedEntry.Row) -> Unit = {}, onClearHidden: () -> Unit = {},
    /** Spec 020: More like this, the row's third control; null with no token. */
    onLike: ((FeedEntry.Row) -> Unit)? = null,
    onTasteRetry: () -> Unit = {},
) {
    var sheet by rememberSaveable { mutableStateOf(false) }
    // Held above the sheet, so closing it returns to the same place in the list (UX review).
    val list = rememberListPosition("feed", ready = s.view.entries.isNotEmpty())
    BackHandler(sheet) { sheet = false }
    if (sheet) { FeedSheet(s, onSelect, onRebuild = { sheet = false; onRebuild() }, onStop = onStop, onClearHidden = onClearHidden, onClose = { sheet = false }, onTasteRetry = onTasteRetry); return }
    val sel = s.selection
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = list, contentPadding = bottomRoom()) {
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
            Row(pad.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { sheet = true }
                    .semantics(mergeDescendants = true) { contentDescription = "Order: ${sel.orderLabel()}. Sort and filter" }, verticalAlignment = Alignment.CenterVertically) {
                    // Tide's sort button: the page's one accent control (frame 05's .sort).
                    Row(Modifier.defaultMinSize(minHeight = sz("controlVisual")).clip(rad("control")).background(Tide.accentTint).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(painterResource(R.drawable.ic_sort), null, tint = Tide.accent, modifier = Modifier.size(16.dp).rotate(if (sel.reversed) 180f else 0f))
                        Text(sel.orderLabel(), style = t("secondary"), color = Tide.accent, modifier = Modifier.padding(start = 6.dp), maxLines = 1)
                    }
                }
                Spacer(Modifier.weight(1f))
                Box(contentAlignment = Alignment.Center) {
                    Box(Modifier.size(sz("controlVisual")).clip(CircleShape).background(Tide.surface1))
                    IconAction(R.drawable.ic_filters, "Filters", { sheet = true }, size = 20.dp)
                }
            }
            // The range on a row of its own: four 48 dp targets do not fit beside the order at phone width (access check).
            RangeSegment(sel.range, pad.padding(top = 4.dp).fillMaxWidth()) { r -> onSelect { it.copy(range = r) } }
            TasteLine(s.taste, onTasteRetry)
        }
        item {
            val c = s.view.counts
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Unheard only", c.unheard, sel.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
                Chip("New releases", c.releases, sel.releasesOnly) { onSelect { it.copy(releasesOnly = !it.releasesOnly) } }
                Chip("Not owned", c.notOwned, sel.notOwned) { onSelect { it.copy(notOwned = !it.notOwned) } }
                Chip("Purchasable", c.purchasable, sel.purchasable) { onSelect { it.copy(purchasable = !it.purchasable) } }
                Chip("Albums only", c.albums, sel.albumsOnly) { onSelect { it.copy(albumsOnly = !it.albumsOnly) } }
            }
            s.walk?.let { w -> WalkLine(w, onStop) }
            Text("%,d of %,d stories".format(s.view.shown, s.view.total), style = t("caption"), color = Tide.textMuted, modifier = pad)
        }
        item { StatusLine(s.status, onRefresh) }
        if (s.view.total == 0 && s.status == Status.Loading) item { Placeholder("Reading your feed…") }
        else if (s.view.total == 0) item { Placeholder("Nothing in your feed yet", "Refresh", onRefresh) }
        else if (s.view.shown == 0) item { Placeholder("Nothing left under these filters", "Clear filters") { onSelect { it.clearFilters() } } }
        items(s.view.entries, key = { when (it) { is FeedEntry.Row -> it.item.key; is FeedEntry.Gap -> "gap${it.run.id}" } }) { e ->
            when (e) {
                is FeedEntry.Gap -> Text("Older stories not loaded · Load", style = t("secondary"), color = Tide.accent,
                    modifier = Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { onLoad(e.run) }.padding(horizontal = 20.dp, vertical = 14.dp))
                is FeedEntry.Row -> FeedRowView(e, heart, playing == e.item.key, starting == e.item.key, onOpen, onPlay, onShare, onMarkHeard, onLike)
            }
        }
    }
}

/** "Reading back · 3 of 45 days · Stop" (AC-10): a range past what is held, or a Rebuild. */
@Composable
private fun WalkLine(w: Walk, onStop: () -> Unit) {
    Row(pad.fillMaxWidth().semantics { stateDescription = "${w.done} of ${w.of} days read" }, verticalAlignment = Alignment.CenterVertically) {
        Text("Reading back · ${w.done} of ${w.of} days", style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
        Text("Stop", style = t("secondary"), color = Tide.accent,
            modifier = Modifier.defaultMinSize(minWidth = sz("minTouch"), minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onStop).padding(horizontal = 8.dp, vertical = 14.dp))
    }
}

/** 24h · 7d · 30d · All, one chosen. */
@Composable
private fun RangeSegment(chosen: Range, modifier: Modifier = Modifier, onPick: (Range) -> Unit) {
    // Drawn at the segment's 44 dp, touched at 48.
    val track = sz("segment")
    Row(modifier.height(sz("minTouch")).drawBehind {
        val h = track.toPx()
        drawRoundRect(Tide.surface1, topLeft = Offset(0f, (size.height - h) / 2), size = Size(size.width, h), cornerRadius = CornerRadius(h / 2))
    }.padding(horizontal = 2.dp)) {
        Range.entries.forEach { r ->
            val on = r == chosen
            Box(Modifier.weight(1f).fillMaxHeight().selectable(on, role = Role.RadioButton) { onPick(r) }.semantics { contentDescription = "Range ${r.label}" },
                contentAlignment = Alignment.Center) {
                Box(Modifier.fillMaxWidth().height(track - 4.dp).clip(rad("pill")).background(if (on) Tide.surfaceSelected else Tide.surfaceSelected.copy(alpha = 0f)),
                    contentAlignment = Alignment.Center) {
                    Text(r.label, style = t("chip"), color = if (on) Tide.text else Tide.textMuted)
                }
            }
        }
    }
}

/** A filter chip with what it alone keeps; filled when on. */
@Composable
internal fun Chip(name: String, count: Int, on: Boolean, onClick: () -> Unit) {
    Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Switch, onClick = onClick).semantics { selected = on; stateDescription = if (on) "On" else "Off" },
        verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.defaultMinSize(minHeight = sz("chipVisual")).clip(rad("chip")).background(if (on) Tide.text else Tide.surface1)
            .then(if (on) Modifier else Modifier.border(1.dp, Tide.outline, rad("chip"))).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            // One text, so the chip reads as "Not owned 62" to a screen reader and a test alike.
            Text(buildAnnotatedString {
                append(name)
                withStyle(SpanStyle(fontFamily = Tide.numericFamily, fontSize = t("count").fontSize, color = if (on) Tide.baseMid else Tide.textMuted)) { append(" $count") }
            }, style = t("chip"), color = if (on) Tide.baseMid else Tide.text)
        }
    }
}

/** What a list row draws: a feed item, or a recommended album (spec 021). [line]: the story line, or the reason. */
data class RowView(val key: String, val title: String, val artist: String, val artId: Long, val line: String, val avatars: List<String> = emptyList(), val heard: Boolean = false)

// The feed only knows album or track; the collection's lists also name subscriptions and packages.
@Composable
private fun FeedRowView(e: FeedEntry.Row, heart: @Composable (FeedEntry.Row) -> Unit, isPlaying: Boolean, isStarting: Boolean, onOpen: (FeedEntry.Row) -> Unit, onPlay: (FeedEntry.Row) -> Unit, onShare: (FeedEntry.Row) -> Unit, onMarkHeard: (FeedEntry.Row) -> Unit = {}, onLike: ((FeedEntry.Row) -> Unit)? = null) =
    ListRow(RowView(e.item.key, e.item.title, e.item.artist, e.item.artId, (if (e.item.type == "a") "Album · " else "Track · ") + e.line.text, e.line.avatars, e.heard),
        { heart(e) }, isPlaying, isStarting, { onOpen(e) }, { onPlay(e) }, { onShare(e) }, { onMarkHeard(e) }, onLike = onLike?.let { { it(e) } })

/** The row of frame 05, for the feed and for a list of recommendations. [actions]: what a screen reader is offered by name on the row, beside its own press. */
@Composable
internal fun ListRow(
    r: RowView, heart: @Composable () -> Unit, isPlaying: Boolean, isStarting: Boolean, onOpen: () -> Unit, onPlay: () -> Unit, onShare: () -> Unit, onMarkHeard: () -> Unit,
    actions: List<androidx.compose.ui.semantics.CustomAccessibilityAction> = emptyList(),
    /** Spec 020 AC-22: More like this, the row's third control; null with no token. The long press offers Share. */
    onLike: (() -> Unit)? = null,
) = Likeable(r.title, onLike, onShare) { long ->
    Row(Modifier.fillMaxWidth().playingRow(isPlaying).press(r.title, long, onClick = onOpen)
        .then(if (actions.isEmpty()) Modifier else Modifier.semantics { customActions = actions }).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box {
            Art(TrackRef.artUrl(r.artId, 16), "artRow", sz("artRow"))
            HeardMark(r.heard, r.title, onMarkHeard, Modifier.align(Alignment.TopStart))
        }
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(r.title, style = t("rowTitle"), color = if (isPlaying) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            // Plain text: a link's 48 dp touch area took presses meant for the row (the person, 2026-11-04).
            Text(r.artist, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                // The avatars overlap one another; the line keeps a clear gap from the last (the person, 2026-11-03: the count touched it).
                if (r.avatars.isNotEmpty()) Row(Modifier.padding(end = 8.dp), horizontalArrangement = Arrangement.spacedBy((-6).dp)) {
                    r.avatars.forEach { a -> Art(a, "chip", 18.dp) }
                }
                // One text, so the second line starts under the first, not after the kind.
                Text(r.line, style = t("caption"), color = Tide.textMuted, maxLines = 2)
            }
        }
        // Heart, play, More like this: the same three on every row, play the larger (the person, 2026-12-05: the album-only queue
        // made the buttons change from row to row). Share is on the long press.
        heart()
        Box(Modifier.size(sz("minTouch")), contentAlignment = Alignment.Center) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(Tide.accent))
            PlayButton(isPlaying, isStarting, r.title, onPlay, size = 22.dp, tint = Tide.onAccent)
        }
        if (onLike != null) MoreLikeIcon(r.title, onLike)
    }
}

/**
 * Spec 021 item 9: "Hidden 12 · Clear", the Not for me set's one line, last in the Filters of the For you sheet and of the
 * feed's. The number is everything in the set, releases and fans. Clear asks first: it empties the set on every device.
 */
@Composable
internal fun HiddenLine(count: Int, onClear: () -> Unit) {
    if (count <= 0) return
    var asking by remember { mutableStateOf(false) }
    Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow")), verticalAlignment = Alignment.CenterVertically) {
        Text("Hidden $count", style = t("body"), modifier = Modifier.weight(1f))
        SmallAction("Clear", "Clear Not for me") { asking = true }
    }
    if (asking) androidx.compose.material3.AlertDialog({ asking = false },
        title = { Text(if (count == 1) "Clear the one hidden release or fan?" else "Clear all $count hidden releases and fans?") },
        text = { Text(if (count == 1) "This clears it on every device." else "This clears them on every device.") },
        confirmButton = { androidx.compose.material3.TextButton({ asking = false; onClear() }) { Text("Clear", color = Tide.accent) } },
        dismissButton = { androidx.compose.material3.TextButton({ asking = false }) { Text("Cancel", color = Tide.text) } })
}

/**
 * Whether a row was heard (the person, 2026-11-17), on the art's corner as on the web: heard, the headphones with the check on the
 * brand's ochre, a mark and not a control; not yet, the bare headphones in muted, a press that marks the row heard. The 48 dp touch
 * area is centred on the 24 dp chip and reaches into the row's padding, so most of the art still opens the row.
 */
@Composable
private fun HeardMark(heard: Boolean, title: String, onMark: () -> Unit, modifier: Modifier = Modifier) {
    val chip = 24.dp
    Box(modifier.offset((chip - sz("minTouch")) / 2, (chip - sz("minTouch")) / 2).size(sz("minTouch"))
        .then(if (heard) Modifier.semantics { contentDescription = "$title, heard" } else Modifier.clickable(role = Role.Button, onClick = onMark).semantics { contentDescription = "Mark $title as heard" }),
        contentAlignment = Alignment.Center) {
        Box(Modifier.size(chip).clip(rad("chip")).background(if (heard) Tide.mark else Tide.baseMid.copy(alpha = 0.72f)), contentAlignment = Alignment.Center) {
            Icon(painterResource(if (heard) R.drawable.ic_headphones_heard else R.drawable.ic_headphones), contentDescription = null, tint = if (heard) Tide.onAccent else Tide.textMuted, modifier = Modifier.size(16.dp))
        }
    }
}

// ---- The sheet (frame 06): the desktop rail, less Mark all as seen ----

@Composable
private fun FeedSheet(s: FeedState, onSelect: ((Selection) -> Selection) -> Unit, onRebuild: () -> Unit, onStop: () -> Unit, onClearHidden: () -> Unit, onClose: () -> Unit, onTasteRetry: () -> Unit) {
    val sel = s.selection
    val c = s.view.counts
    // Changing the order or the range fills Rebuild feed, as on the web (frame 06's note).
    var changed by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(Tide.sheetFlat).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconAction(R.drawable.ic_close, "Close", onClose)
            Text("Sort and filter", style = t("sheetTitle"), modifier = Modifier.weight(1f).semantics { heading() })
            // Frame 06's Reset: back to the feed's own order, everything held, no filters.
            SmallAction("Reset", "Reset the order, range and filters") { changed = true; onSelect { Selection() }; s.scenes?.none() }
        }
        // A range that walks back shows here too, where it was chosen (UX review).
        s.walk?.let { w -> WalkLine(w, onStop) }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            SheetHead("Order", "tap again to reverse or reshuffle")
            Order.entries.forEach { o ->
                OrderRow(o.label, sel.order == o, sel.reversed, sel.orderLabel()) { changed = true; onSelect { when {
                    o == Order.Random -> it.copy(order = o, reversed = false, seed = System.nanoTime())
                    it.order == o -> it.copy(reversed = !it.reversed)
                    else -> it.copy(order = o, reversed = false)
                } } }
            }
            // 026 AC-4: the mark stays on the order the feed is in while Your taste's scores are asked for; this line says so.
            TasteLine(s.taste, onTasteRetry)
            SheetHead("Range")
            RangeSegment(sel.range, pad.fillMaxWidth()) { r -> changed = true; onSelect { it.copy(range = r) } }
            SheetHead("Filters")
            SwitchRow("Unheard only", c.unheard, sel.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
            SwitchRow("New releases only", c.releases, sel.releasesOnly) { onSelect { it.copy(releasesOnly = !it.releasesOnly) } }
            SwitchRow("Not in my collection", c.notOwned, sel.notOwned) { onSelect { it.copy(notOwned = !it.notOwned) } }
            SwitchRow("Purchasable", c.purchasable, sel.purchasable) { onSelect { it.copy(purchasable = !it.purchasable) } }
            SwitchRow("Albums only", c.albums, sel.albumsOnly) { onSelect { it.copy(albumsOnly = !it.albumsOnly) } }
            HiddenLine(s.hidden, onClearHidden)
            s.scenes?.let { SceneSection(it) }
            if (s.view.fans.isNotEmpty()) {
                Row(pad.padding(top = 20.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Who bought", style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f).semantics { heading() })
                    val ids = s.view.fans.map { it.id }.toSet()
                    SmallAction("All", "Show every fan") { onSelect { it.copy(fansOff = it.fansOff - ids, otherOff = false) } }
                    Text("·", style = t("secondary"), color = Tide.textMuted)
                    SmallAction("None", "Hide every fan") { onSelect { it.copy(fansOff = it.fansOff + ids, otherOff = true) } }
                }
                s.view.fans.forEach { f ->
                    val name = s.fanNames[f.id]?.takeIf { it.isNotEmpty() } ?: "A fan"
                    Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow"))
                        .toggleable(f.on, role = Role.Switch) { on -> onSelect { it.copy(fansOff = if (on) it.fansOff - f.id else it.fansOff + f.id) } },
                        verticalAlignment = Alignment.CenterVertically) {
                        Art(FeedModel.avatar(s.fanImages[f.id] ?: 0), "chip", 28.dp)
                        Text(name, style = t("body"), modifier = Modifier.weight(1f).padding(start = 12.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${f.count}", style = t("count"), color = Tide.textMuted, modifier = Modifier.padding(end = 12.dp))
                        Switch(checked = f.on, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Tide.accent, checkedThumbColor = Tide.onAccent))
                    }
                }
                if (s.view.otherFans > 0) SwitchRow("Everyone else · ${s.view.otherFans} fans", s.view.otherCount, !sel.otherOff) { onSelect { it.copy(otherOff = !it.otherOff) } }
            }
            Spacer(Modifier.height(16.dp))
        }
        // Clear of the floating mini player while it is on screen (the person, 2026-11-19: Rebuild feed sat under it while a
        // track played; 2026-12-07: with nothing playing it still stood clear of no player).
        Box(pad.padding(top = 12.dp, bottom = playerRoomNow()).fillMaxWidth().defaultMinSize(minHeight = 52.dp).clip(rad("pill"))
            .then(if (changed) Modifier.background(Tide.accent) else Modifier.border(1.dp, Tide.outline, rad("pill")))
            .clickable(role = Role.Button, onClick = onRebuild), contentAlignment = Alignment.Center) {
            Text("Rebuild feed", style = t("body"), color = if (changed) Tide.onAccent else Tide.text)
        }
    }
}

/** A sheet's order row (frame 06): the chosen one tinted, with the arrow of its direction. [spoken]: the chosen order with its direction. */
@Composable
internal fun OrderRow(label: String, chosen: Boolean, reversed: Boolean, spoken: String, onClick: () -> Unit) {
    Row(Modifier.padding(horizontal = 8.dp).fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow")).clip(rad("row"))
        .background(if (chosen) Tide.accentTint else Tide.accentTint.copy(alpha = 0f))
        .clickable(role = Role.Button, onClick = onClick)
        .semantics(mergeDescendants = true) { if (chosen) contentDescription = "$spoken, chosen" }
        .padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = t("body"), color = if (chosen) Tide.accent else Tide.text, modifier = Modifier.weight(1f))
        if (chosen) Icon(painterResource(R.drawable.ic_sort), null, tint = Tide.accent, modifier = Modifier.size(20.dp).rotate(if (reversed) 180f else 0f))
    }
}

/**
 * Spec 026 (AC-3, AC-4, the States): where the order Your taste stands, under the controls that chose it: being asked for,
 * how many of the list were scored, or why it could not sort, with Try again when asking again can help. Announced politely.
 */
@Composable
internal fun TasteLine(note: TasteNote, onRetry: () -> Unit) {
    val line = note.line ?: return
    Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")), verticalAlignment = Alignment.CenterVertically) {
        Text(line, style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite })
        if (note.retry) SmallAction("Try again", "Try again", onRetry)
    }
}

@Composable
internal fun SheetHead(name: String, hint: String? = null) = Row(pad.padding(top = 20.dp, bottom = 4.dp)) {
    Text(name, style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f).semantics { heading() })
    hint?.let { Text(it, style = t("caption"), color = Tide.textMuted) }
}

@Composable
internal fun SmallAction(text: String, label: String, onClick: () -> Unit) = Text(text, style = t("secondary"), color = Tide.accent,
    modifier = Modifier.defaultMinSize(minWidth = sz("minTouch"), minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onClick)
        .semantics { contentDescription = label }.padding(12.dp))

@Composable
internal fun SwitchRow(name: String, count: Int, on: Boolean, onToggle: () -> Unit) {
    Row(pad.fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow")).toggleable(on, role = Role.Switch) { onToggle() }, verticalAlignment = Alignment.CenterVertically) {
        Text(name, style = t("body"), modifier = Modifier.weight(1f))
        Text("$count", style = t("count"), color = Tide.textMuted, modifier = Modifier.padding(end = 12.dp))
        Switch(checked = on, onCheckedChange = null, colors = SwitchDefaults.colors(checkedTrackColor = Tide.accent, checkedThumbColor = Tide.onAccent))
    }
}
