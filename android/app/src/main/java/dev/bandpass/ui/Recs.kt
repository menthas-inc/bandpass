package dev.bandpass.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.foundation.focusable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.remember
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.data.LikeLink
import dev.bandpass.data.RecRow
import dev.bandpass.feed.RecEmpty
import dev.bandpass.feed.RecEntry
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.RecView
import dev.bandpass.ui.theme.Tide
import kotlinx.coroutines.launch

/**
 * A list of recommended albums as a screen draws it (spec 021): its [heading], what stands above or in place of the list,
 * the rows the filters keep, and how many entries Not for me holds.
 */
data class RecsState(
    val heading: String, val standing: RecStanding, val view: RecView, val selection: RecSelection,
    /** Spec 020 AC-25: a list the person asked for by a press. Its heading takes focus on arrival and the line under it is a polite live region. */
    val announce: Boolean = false,
    /** Spec 027 AC-11: which screen this is. Two lists on the back stack keep their own place by it, and a heading takes focus once a screen, not once a wording. */
    val key: String = heading,
    /** Spec 026 AC-9: the list's order, for a source that offers one (Like this); null, and the screen shows no Order head (For you). */
    val order: dev.bandpass.feed.RecOrder? = null,
    val taste: dev.bandpass.feed.TasteNote = dev.bandpass.feed.TasteNote(),
    /** 2026-12-06: orders the phone applies to the list itself (a scene's: Most supporters, Newest, Random), and which is on. */
    val choices: List<String>? = null, val chosen: Int = 0,
    /** Spec 033: the fan's scenes over the list; null, none drawn. */
    val scenes: SceneUi? = null,
    /** Spec 036: Albums start on. */
    val start: StartUi? = null,
)

/**
 * The list screen: the For you screen is this with the server's nightly list, and a second source (020's Like this) hands
 * over its own rows, heading and note. Rows are the feed's row with the reason where the story line is, in the list's own
 * order; there is no order and no range. [onHide]: Not for me, by a swipe to the left or by name for a screen reader; it
 * answers whether the entry was taken. Null, and rows neither swipe nor offer it.
 */
@Composable
fun RecList(
    s: RecsState, heart: @Composable (RecRow) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onRetry: () -> Unit, onSelect: ((RecSelection) -> RecSelection) -> Unit,
    onOpen: (RecRow) -> Unit, onPlay: (RecRow) -> Unit, onQueue: (RecRow) -> Unit, onMarkHeard: (RecRow) -> Unit,
    onHide: (suspend (RecRow) -> Boolean)?,
    /** Spec 020 AC-22: More like this, the row's third control; null with no token. */
    onLike: ((RecRow) -> Unit)? = null,
    /** Spec 026: an order pressed in the sheet, true for Your taste; and Try again on its line. */
    onOrder: (Boolean) -> Unit = {}, onTasteRetry: () -> Unit = {},
    /** 2026-12-05: Share, on a row's long press. */
    onShare: (RecRow) -> Unit = {},
    /** One of [RecsState.choices] pressed, by its place. */
    onChoose: (Int) -> Unit = {},
    /** Spec 034: what stands in the heading's place, for a list with more to say than its name; it puts the modifier it is handed on its name. */
    head: (@Composable (Modifier) -> Unit)? = null,
    /** Spec 037: a guest's list: no heard mark, no filters, a press on a row plays it. */
    guest: Boolean = false,
) {
    var sheet by rememberSaveable { mutableStateOf(false) }
    val list = rememberListPosition("recs:${s.key}", ready = s.view.rows.isNotEmpty())
    BackHandler(sheet) { sheet = false }
    if (sheet) { RecSheet(s, onSelect, onOrder, onTasteRetry, onChoose, guest) { sheet = false }; return }
    val sel = s.selection
    val live = if (s.announce) Modifier.semantics { liveRegion = LiveRegionMode.Polite } else Modifier
    // Outside the list: an item scrolled back into view would take focus again. Keyed on the screen, so each list's heading takes it on arrival, and not again when the answer's words replace the phone's (027 AC-11).
    val focus = remember { FocusRequester() }
    if (s.announce) LaunchedEffect(s.key) { withFrameNanos { }; runCatching { focus.requestFocus() } }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = list, contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_back, "Back", onBack)
                Spacer(Modifier.weight(1f))
                if (s.standing.list && (!guest || s.choices != null)) Box(contentAlignment = Alignment.Center) {
                    Box(Modifier.size(sz("controlVisual")).clip(CircleShape).background(Tide.surface1))
                    IconAction(R.drawable.ic_filters, if (guest) "Order" else "Filters", { sheet = true }, size = 20.dp)
                }
            }
            val arrive = if (s.announce) Modifier.focusRequester(focus).focusable() else Modifier
            if (head != null) head(arrive) else Text(s.heading, style = t("screenTitle"), modifier = pad.semantics { heading() }.then(arrive))
            // Over a list: its note, and Retry beside it when the list is a kept one and asking again can help (020 AC-26).
            if (s.standing.list) s.standing.note?.let { note ->
                Row(pad.padding(top = 4.dp).then(live), verticalAlignment = Alignment.CenterVertically) {
                    Text(note, style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
                    if (s.standing.retry) SmallAction("Retry", "Retry", onRetry)
                }
            }
        }
        if (!s.standing.list) {
            // In place of the list: why there is none, in one line, and Retry where asking again can help.
            item { Box(live) { Placeholder(s.standing.note ?: "Loading…", if (s.standing.retry) "Retry" else null, onRetry) } }
            return@LazyColumn
        }
        item {
            val c = s.view.counts
            if (!guest) Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Unheard only", c.unheard, sel.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
                Chip("New to me", c.newToMe, sel.newToMe) { onSelect { it.copy(newToMe = !it.newToMe) } }
                Chip("New releases", c.newOnly, sel.newOnly) { onSelect { it.copy(newOnly = !it.newOnly) } }
            }
            else Spacer(Modifier.height(16.dp))
            // A list that lands with no note is announced by this line (020 AC-25).
            Text("${s.view.shown} of ${s.view.total} albums", style = t("caption"), color = Tide.textMuted, modifier = pad.then(if (s.standing.note == null) live else Modifier))
            TasteLine(s.taste, onTasteRetry)
        }
        when (s.view.empty) {
            RecEmpty.NoList -> item { Placeholder("No list yet.") }
            RecEmpty.NothingLeft -> item { Placeholder("Nothing left in this list. It is rebuilt every night.") }
            RecEmpty.Filtered -> item { Placeholder("Nothing left under these filters", "Clear filters") { onSelect { RecSelection() } } }
            null -> Unit
        }
        items(s.view.rows, key = { it.row.key }) { e -> RecRowView(e, heart, playing == e.row.key, starting == e.row.key, onOpen, onPlay, onQueue, onShare, onMarkHeard, onHide, onLike, guest) }
    }
}

@Composable
private fun RecRowView(
    e: RecEntry, heart: @Composable (RecRow) -> Unit, isPlaying: Boolean, isStarting: Boolean,
    onOpen: (RecRow) -> Unit, onPlay: (RecRow) -> Unit, onQueue: (RecRow) -> Unit, onShare: (RecRow) -> Unit, onMarkHeard: (RecRow) -> Unit, onHide: (suspend (RecRow) -> Boolean)?, onLike: ((RecRow) -> Unit)? = null, guest: Boolean = false,
) {
    val r = e.row
    val scope = rememberCoroutineScope()
    // What the swipe does, by name, for a screen reader; the row's own press still opens the album (feature spec item 8).
    // Not for me comes last (UX review); it teaches the lists and the row stays (the person, 2026-12-13).
    val actions = listOfNotNull(
        CustomAccessibilityAction("Add to the queue") { onQueue(r); true },
        if (e.heard || guest) null else CustomAccessibilityAction("Mark as heard") { onMarkHeard(r); true },
        onHide?.let { hide -> CustomAccessibilityAction("Not for me") { scope.launch { hide(r) }; true } },
    )
    val row = @Composable {
        ListRow(RowView(r.key, r.title, r.artist, r.artId, r.reason, heard = e.heard), { heart(r) }, isPlaying, isStarting, { if (guest) onPlay(r) else onOpen(r) }, { onPlay(r) }, { onShare(r) }, if (guest) null else { { onMarkHeard(r) } }, actions, onLike?.let { { it(r) } })
    }
    if (onHide == null) { row(); return }
    // To the left only, and past half the row. A drag from the screen's edge is the system's back and never reaches here.
    val swipe = rememberSwipeToDismissBoxState(positionalThreshold = { it * 0.5f })
    SwipeToDismissBox(
        swipe, enableDismissFromStartToEnd = false,
        backgroundContent = {
            // Drawn only while the row is on its way: at rest the row is see-through and these words would show under it.
            if (swipe.dismissDirection == SwipeToDismissBoxValue.EndToStart) Box(Modifier.fillMaxSize().background(Tide.surface2).padding(horizontal = 20.dp), contentAlignment = Alignment.CenterEnd) {
                Text("Not for me", style = t("secondary"), color = Tide.text)
            }
        },
        // The row comes back either way: Not for me hides nothing (the person, 2026-12-13).
        onDismiss = { if (it == SwipeToDismissBoxValue.EndToStart) scope.launch { onHide(r); swipe.reset() } },
    ) {
        // A row at rest is see-through; on its way out it is the page's own base, so its words do not sit on the band under it.
        Box(if (swipe.dismissDirection == SwipeToDismissBoxValue.EndToStart) Modifier.background(Tide.baseMid) else Modifier) { row() }
    }
}

/** The sheet (frame 06, less the order, the range and Who bought): the three filters with what each alone keeps. */
@Composable
private fun RecSheet(s: RecsState, onSelect: ((RecSelection) -> RecSelection) -> Unit, onOrder: (Boolean) -> Unit, onTasteRetry: () -> Unit, onChoose: (Int) -> Unit, guest: Boolean, onClose: () -> Unit) {
    val sel = s.selection
    val c = s.view.counts
    Column(Modifier.fillMaxSize().background(Tide.sheetFlat).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconAction(R.drawable.ic_close, "Close", onClose)
            Text(if (guest) "Order" else if (s.order == null && s.choices == null && s.start == null) "Filter" else "Sort and filter", style = t("sheetTitle"), modifier = Modifier.weight(1f).semantics { heading() })
            if (!guest) SmallAction("Reset", "Reset the filters") { onSelect { RecSelection() }; s.scenes?.none() }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            // Spec 026 AC-9: a Like this list's order; For you has none (AC-5). The list's own order has one way, Your taste two.
            s.order?.let { o ->
                SheetHead("Order", "tap Your taste again to reverse")
                OrderRow("List order", !o.taste, false, o.label) { onOrder(false) }
                OrderRow("Your taste", o.taste, o.reversed, o.label) { onOrder(true) }
                TasteLine(s.taste, onTasteRetry)
            }
            s.choices?.let { c ->
                if (!guest) SheetHead("Order")
                c.forEachIndexed { i, label -> OrderRow(label, i == s.chosen, false, label) { onChoose(i) } }
            }
            s.start?.let { StartGroup(it) }
            if (!guest) {
                SheetHead("Filters")
                SwitchRow("Unheard only", c.unheard, sel.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
                SwitchRow("New to me", c.newToMe, sel.newToMe) { onSelect { it.copy(newToMe = !it.newToMe) } }
                SwitchRow("New releases only", c.newOnly, sel.newOnly) { onSelect { it.copy(newOnly = !it.newOnly) } }
            }
            s.scenes?.let { SceneSection(it) }
        }
    }
}

/**
 * Spec 027 AC-11: the last Like this requests made on this phone, newest first. Nothing of a list is kept, so a row is a
 * name and a time, and a press asks the server again.
 */
@Composable
fun RecentScreen(links: List<LikeLink>, now: Long, onBack: () -> Unit, onOpen: (LikeLink) -> Unit) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("recent", ready = links.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Text("Recent lists", style = t("screenTitle"), modifier = pad.semantics { heading() })
            if (links.isEmpty()) Placeholder("No lists yet. Like this on a release makes one.")
        }
        items(links, key = { it.id }) { l ->
            Column(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")).clickable(role = Role.Button) { onOpen(l) }.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.Center) {
                Text(l.title, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                // The feed's own ages ("5 h ago"), less its "Updated".
                Text(listOf(l.artist, FeedModel.age(l.at, now).removePrefix("Updated ")).filter { it.isNotEmpty() }.joinToString(" · "),
                    style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
