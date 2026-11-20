package dev.bandpass.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.data.Playlists
import dev.bandpass.data.PlaylistSummary
import dev.bandpass.data.PlaylistTrack
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide
import kotlin.math.roundToInt

private fun tracks(n: Int) = if (n == 1) "1 track" else "%,d tracks".format(n)

// ---- My collection · Playlists (frame 09) ----

@Composable
fun PlaylistsScreen(
    all: List<PlaylistSummary>, onBack: () -> Unit, onTab: (CollectionTab) -> Unit,
    onCreate: (String) -> Unit, onOpen: (PlaylistSummary) -> Unit, onRename: (PlaylistSummary, String) -> Unit,
    onDelete: (PlaylistSummary) -> Unit, onPin: (List<String>) -> Unit,
) {
    val top = all.take(3)
    val rest = all.drop(3)
    var editing by remember { mutableStateOf<PlaylistSummary?>(null) }
    var deleting by remember { mutableStateOf<PlaylistSummary?>(null) }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("playlists", ready = all.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Column {
                Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
                Text("My collection", style = t("screenTitle"), modifier = pad.semantics { heading() })
                CollectionTabs(CollectionTab.Playlists, onTab)
                NewPlaylist(onCreate, Modifier.padding(top = 12.dp))
                if (all.isEmpty()) Placeholder("No playlists yet. Name one above, or add a track from the player or an album.")
            }
        }
        if (top.isNotEmpty()) item { Head("On the player and in the car") }
        itemsIndexed(top, key = { _, p -> p.id }) { i, p ->
            // A drag here pins the three in the person's order (AC-28); TalkBack gets the same as move actions.
            fun move(to: Int) { if (to != i && to in top.indices) onPin(top.map { it.id }.toMutableList().apply { add(to, removeAt(i)) }) }
            PlaylistRow(p, onOpen, { editing = p }, { deleting = p }, handle = { DragHandle(p.name, i, top.lastIndex, ::move) })
        }
        if (rest.isNotEmpty()) item { Head("All playlists") }
        items(rest, key = { it.id }) { p ->
            PlaylistRow(p, onOpen, { editing = p }, { deleting = p }, onPutOnPlayer = { onPin(top.take(2).map { it.id } + p.id) })
        }
    }
    editing?.let { p -> NameDialog("Rename playlist", p.name, "Rename", { onRename(p, it); editing = null }) { editing = null } }
    deleting?.let { p -> DeleteDialog(p.name, { onDelete(p); deleting = null }) { deleting = null } }
}

@Composable private fun Head(name: String) = Text(name, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 20.dp, bottom = 4.dp).semantics { heading() })

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PlaylistRow(
    p: PlaylistSummary, onOpen: (PlaylistSummary) -> Unit, onRename: () -> Unit, onDelete: () -> Unit,
    handle: (@Composable () -> Unit)? = null, onPutOnPlayer: (() -> Unit)? = null,
) {
    var menu by remember { mutableStateOf(false) }
    // A long press opens Rename and Delete (feature spec item 15); TalkBack reads them as actions.
    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row"))
        .combinedClickable(role = Role.Button, onLongClick = { menu = true }) { onOpen(p) }
        .semantics(mergeDescendants = true) {
            customActions = listOfNotNull(CustomAccessibilityAction("Rename") { onRename(); true }, CustomAccessibilityAction("Delete") { onDelete(); true },
                onPutOnPlayer?.let { CustomAccessibilityAction("Put on the player") { it(); true } })
        }
        .padding(start = if (handle == null) 20.dp else 8.dp, end = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        handle?.invoke()
        Column(Modifier.weight(1f)) {
            Text(p.name, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(tracks(p.count), style = t("caption"), color = Tide.textMuted)
        }
        Box {
            DropdownMenu(menu, { menu = false }) {
                DropdownMenuItem({ Text("Rename") }, { menu = false; onRename() })
                onPutOnPlayer?.let { put -> DropdownMenuItem({ Text("Put on the player") }, { menu = false; put() }) }
                DropdownMenuItem({ Text("Delete") }, { menu = false; onDelete() })
            }
        }
    }
}

/** A drag handle that moves its row by whole rows, with Move up and Move down for TalkBack (AC-35). */
@Composable
internal fun DragHandle(name: String, index: Int, last: Int, onMove: (Int) -> Unit) {
    var dy by remember { mutableFloatStateOf(0f) }
    val rowPx = with(LocalDensity.current) { sz("row").toPx() }
    Box(Modifier.size(sz("minTouch"))
        .pointerInput(index, last) {
            detectDragGesturesAfterLongPress(onDragEnd = { onMove((index + (dy / rowPx).roundToInt()).coerceIn(0, last)); dy = 0f }) { c, d -> c.consume(); dy += d.y }
        }
        .semantics {
            contentDescription = "Reorder $name"
            customActions = listOfNotNull(
                if (index > 0) CustomAccessibilityAction("Move up") { onMove(index - 1); true } else null,
                if (index < last) CustomAccessibilityAction("Move down") { onMove(index + 1); true } else null,
            )
        }, contentAlignment = Alignment.Center) { Icon(painterResource(R.drawable.ic_drag_handle), null, tint = Tide.textMuted) }
}

/** "New playlist", named inline (frames 04, 09); Create stays off until there is a name. */
@Composable
internal fun NewPlaylist(onCreate: (String) -> Unit, modifier: Modifier = Modifier) {
    var name by remember { mutableStateOf("") }
    fun create() { Playlists.clean(name)?.let { onCreate(it); name = "" } }
    Row(modifier.then(pad).fillMaxWidth().defaultMinSize(minHeight = sz("search")).clip(rad("pill")).background(Tide.surface1).padding(start = 18.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(painterResource(R.drawable.ic_plus), null, tint = Tide.textMuted)
        // The field takes the row's full height, so a press anywhere on it lands (AC-35).
        BasicTextField(name, { name = it.take(Playlists.NAME_MAX) }, Modifier.weight(1f).padding(start = 12.dp).semantics { contentDescription = "New playlist name" },
            textStyle = t("body").copy(color = Tide.text), singleLine = true, cursorBrush = SolidColor(Tide.accent),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { create() }),
            decorationBox = { field ->
                Box(Modifier.defaultMinSize(minHeight = sz("minTouch")), contentAlignment = Alignment.CenterStart) {
                    if (name.isEmpty()) Text("New playlist", style = t("body"), color = Tide.textMuted)
                    field()
                }
            })
        val ready = Playlists.clean(name) != null
        Text("Create", style = t("body"), color = if (ready) Tide.accent else Tide.textDisabled,
            modifier = Modifier.defaultMinSize(minWidth = sz("minTouch"), minHeight = sz("minTouch")).clickable(enabled = ready, role = Role.Button) { create() }.padding(horizontal = 12.dp, vertical = 14.dp))
    }
}

@Composable
private fun NameDialog(title: String, start: String, confirm: String, onDone: (String) -> Unit, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf(start) }
    AlertDialog(onDismiss, title = { Text(title) },
        text = {
            BasicTextField(name, { name = it.take(Playlists.NAME_MAX) }, Modifier.fillMaxWidth().clip(rad("control")).background(Tide.surface1).padding(14.dp)
                .semantics { contentDescription = "Playlist name" }, textStyle = t("body").copy(color = Tide.text), singleLine = true, cursorBrush = SolidColor(Tide.accent))
        },
        confirmButton = { TextButton({ Playlists.clean(name)?.let(onDone) }, enabled = Playlists.clean(name) != null) { Text(confirm, color = Tide.accent) } },
        dismissButton = { TextButton(onDismiss) { Text("Cancel", color = Tide.text) } })
}

/** Delete asks first (feature spec item 15). */
@Composable
private fun DeleteDialog(name: String, onDelete: () -> Unit, onDismiss: () -> Unit) = AlertDialog(onDismiss,
    title = { Text("Delete $name?") }, text = { Text("Its tracks stay on Bandcamp; only this list goes.") },
    confirmButton = { TextButton(onDelete) { Text("Delete", color = Tide.accent) } },
    dismissButton = { TextButton(onDismiss) { Text("Cancel", color = Tide.text) } })

// ---- One playlist ----

@Composable
fun PlaylistScreen(
    name: String?, tracks: List<PlaylistTrack>, playingTrack: Long?, starting: String?,
    onBack: () -> Unit, onPlay: (Int) -> Unit, onMove: (Int, Int) -> Unit, onRemove: (PlaylistTrack) -> Unit,
    onRename: (String) -> Unit, onDelete: () -> Unit, loading: Boolean = false,
    /** Track id to why it cannot play: dimmed and captioned, never queued (feature spec item 15, "Over time"). */
    unplayable: Map<Long, String> = emptyMap(),
    onArtist: (PlaylistTrack) -> Unit = {},
    /** Spec 020: Like this on a track's long press; null with no token. */
    onLike: ((PlaylistTrack) -> Unit)? = null,
) {
    var menu by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("playlist/${tracks.firstOrNull()?.playlistId}", ready = tracks.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_back, "Back", onBack)
                Box(Modifier.weight(1f))
                if (name != null) Box {
                    IconAction(R.drawable.ic_more, "Playlist options", { menu = true })
                    DropdownMenu(menu, { menu = false }) {
                        DropdownMenuItem({ Text("Rename") }, { menu = false; editing = true })
                        DropdownMenuItem({ Text("Delete") }, { menu = false; deleting = true })
                    }
                }
            }
        }
        if (loading) { item { Placeholder("Opening…") }; return@LazyColumn }
        if (name == null) { item { Placeholder("This playlist is gone") }; return@LazyColumn }
        item {
            Text(name, style = t("screenTitle"), modifier = pad.semantics { heading() })
            Text(tracks(tracks.size), style = t("secondary"), color = Tide.textMuted, modifier = pad)
            if (tracks.isNotEmpty()) Row(pad.padding(vertical = 16.dp).clip(rad("pill")).background(Tide.accent).clickable(role = Role.Button) { onPlay(0) }
                .defaultMinSize(minHeight = sz("minTouch")).padding(horizontal = 24.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                Text("Play", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
            }
            else Placeholder("Nothing in this playlist yet. Add tracks from the player or an album.")
        }
        itemsIndexed(tracks, key = { _, tr -> tr.trackId }) { i, tr ->
            val playingRow = playingTrack == tr.trackId
            val why = unplayable[tr.trackId]
            Likeable(tr.title, onLike?.let { { it(tr) } }) { long ->
            Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("trackRow")).playingRow(playingRow).press(tr.title, long, enabled = why == null || long != null) { if (why == null) onPlay(i) }
                .semantics { if (why != null) stateDescription = why }.padding(start = 8.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically) {
                DragHandle(tr.title, i, tracks.lastIndex) { to -> if (to != i) onMove(i, to) }
                Art(TrackRef.artUrl(tr.artId, 16), "artSmall", 44.dp)
                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                    // Dimmed title, muted caption, as the album's rows (design/decisions.md 2026-10-31).
                    Text(tr.title, style = t("rowTitle"), color = when { playingRow -> Tide.accent; why != null -> Tide.textDisabled; else -> Tide.text }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (why != null) Text(why, style = t("caption"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    else NameLink(tr.artist, t("caption"), Tide.textMuted, { onArtist(tr) })
                }
                if (starting == "t${tr.trackId}") Text("…", style = t("time"), color = Tide.accent, modifier = Modifier.semantics { contentDescription = "Starting" })
                IconAction(R.drawable.ic_close, "Remove ${tr.title} from $name", { onRemove(tr) })
            }
            }
        }
    }
    if (editing) NameDialog("Rename playlist", name.orEmpty(), "Rename", { onRename(it); editing = false }) { editing = false }
    if (deleting) DeleteDialog(name.orEmpty(), { deleting = false; onDelete() }) { deleting = false }
}

// ---- Add to playlist (frame 04) ----

/**
 * The half sheet: New playlist (the tracks go in on create), the top three, then the rest by the last add. It stays open,
 * so a track can go into several; a filled row takes the tracks out again.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlaylistSheet(
    what: String, all: List<PlaylistSummary>, holding: Map<String, Int>, needed: Int,
    onToggle: (PlaylistSummary) -> Unit, onCreate: (String) -> Unit, onDismiss: () -> Unit,
    snackbar: SnackbarHostState? = null,
) {
    ModalBottomSheet(onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false), containerColor = Tide.sheetFlat) {
        Column(Modifier.navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Add to playlist", style = t("sheetTitle"), modifier = pad.semantics { heading() })
            Text(what, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = pad.padding(bottom = 12.dp))
            NewPlaylist(onCreate)
            LazyColumn(Modifier.padding(top = 8.dp)) {
                itemsIndexed(all, key = { _, p -> p.id }) { i, p ->
                    if (i == 3) HorizontalDivider(Modifier.padding(vertical = 4.dp), color = Tide.outline)
                    val n = holding[p.id] ?: 0
                    val holds = n >= needed && needed > 0
                    // Part of an album already there reads as such; a press adds the rest (UX review).
                    val partly = n in 1 until needed
                    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")).clickable(role = Role.Switch) { onToggle(p) }
                        .semantics(mergeDescendants = true) { stateDescription = when { holds -> "In this playlist"; partly -> "$n of $needed in this playlist"; else -> "Not in this playlist" } }
                        .padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(p.name, style = t("rowTitle"), color = if (holds) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(if (partly) "${tracks(p.count)} · $n of $needed already in it" else tracks(p.count), style = t("caption"), color = Tide.textMuted)
                        }
                        Icon(painterResource(if (holds) R.drawable.ic_check else R.drawable.ic_plus), null, tint = if (holds) Tide.accent else Tide.textMuted)
                    }
                }
            }
            // The sheet is its own window: Undo shows inside it, not behind its scrim (UX review).
            snackbar?.let { Notices(it) }
        }
    }
}

/** The player's top three as name buttons and ••• for the rest (frames 02, 03); filled with a check when the track is in it. */
data class PlayerSlot(val name: String, val holds: Boolean)

@Composable
internal fun PlayerPlaylists(slots: List<PlayerSlot>, onSlot: (Int) -> Unit, onMore: () -> Unit) {
    // Equal pills at Tide's 56 dp, the name centred in the medium weight; a track in the playlist fills it rose with a check (frames 02, 03).
    val label = t("body").copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    val flat = animationsOff()
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        slots.take(3).forEachIndexed { i, s ->
            val fill by androidx.compose.animation.animateColorAsState(if (s.holds) Tide.accent else Tide.surface1, if (flat) androidx.compose.animation.core.snap() else androidx.compose.animation.core.tween(180), label = "fill")
            // The visible name is the label, as Voice Access reads it; the state says whether the track is in it (UX review).
            Row(Modifier.weight(1f).defaultMinSize(minHeight = sz("playlistButton")).clip(rad("pill")).background(fill)
                .then(if (s.holds) Modifier else Modifier.border(1.dp, Tide.outline, rad("pill")))
                .clickable(role = Role.Switch) { onSlot(i) }
                .semantics(mergeDescendants = true) { stateDescription = if (s.holds) "In this playlist" else "Not in this playlist" }
                .padding(horizontal = 14.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                if (s.holds) Icon(painterResource(R.drawable.ic_check), null, tint = Tide.onAccent, modifier = Modifier.padding(end = 6.dp).size(18.dp))
                Text(s.name, style = label, color = if (s.holds) Tide.onAccent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (slots.isEmpty()) Row(Modifier.weight(1f).defaultMinSize(minHeight = sz("playlistButton")).clip(rad("pill")).background(Tide.surface1)
            .border(1.dp, Tide.outline, rad("pill")).clickable(role = Role.Button, onClick = onMore).padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_playlist_add), null, tint = Tide.text, modifier = Modifier.size(20.dp))
            Text("Add to playlist", style = label, color = Tide.text, modifier = Modifier.padding(start = 8.dp))
        }
        // ••• the same height as the pills, round, for the rest of the playlists.
        else Box(Modifier.size(sz("playlistButton")).clip(androidx.compose.foundation.shape.CircleShape).background(Tide.surface1)
            .border(1.dp, Tide.outline, androidx.compose.foundation.shape.CircleShape)
            .clickable(role = Role.Button, onClick = onMore).semantics { contentDescription = "More playlists" }, contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.ic_more), null, tint = Tide.text)
        }
    }
}
