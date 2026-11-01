package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.data.CollectionRow
import dev.bandpass.feed.ListCounts
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.ListSelection
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide
import java.util.Currency

enum class CollectionTab(val label: String, val position: String) { Owned("Owned", "Purchase order"), Wishlist("Wishlist", "Date added") }

/** "Reading 300 of 1,646": a list's first read, or a slow order's reads. */
data class Reading(val done: Int, val of: Int)

data class CollectionState(
    val tab: CollectionTab, val rows: List<CollectionRow>, val held: Int, val total: Int, val counts: ListCounts,
    val selection: ListSelection, val status: Status, val reading: Reading? = null, val slow: Reading? = null,
    /** Items a slow order still has not read after its 800 (AC-17). */
    val moreToRead: Int = 0,
)

internal fun ListSelection.orderLabel(position: String): String = when (order) {
    ListOrder.Position -> if (reversed) "$position, reversed" else position
    ListOrder.Supporters -> if (reversed) "Supporters, fewest first" else "Supporters, most first"
    ListOrder.Following -> if (reversed) "Fans you follow, fewest first" else "Fans you follow, most first"
}

/** "Album · 9 tracks · $9", "Track · $1", "Album · preorder": the price is information only (frame 08). */
fun wishLine(r: CollectionRow): String = buildList {
    add(if (r.type == "a") "Album" else "Track")
    if (r.preorder) add("preorder") else {
        if (r.type == "a" && r.trackCount > 0) add(if (r.trackCount == 1) "1 track" else "${r.trackCount} tracks")
        price(r.price, r.currency)?.let(::add)
    }
}.joinToString(" · ")

private fun price(amount: Double, currency: String): String? {
    if (amount <= 0) return null
    val symbol = runCatching { Currency.getInstance(currency).symbol }.getOrDefault(currency)
    val number = if (amount % 1.0 == 0.0) amount.toLong().toString() else "%.2f".format(amount)
    return "$symbol$number"
}

// ---- My collection (frames 07, 08) ----

@Composable
fun CollectionScreen(
    s: CollectionState, heart: @Composable (CollectionRow) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onTab: (CollectionTab) -> Unit, onSelect: ((ListSelection) -> ListSelection) -> Unit,
    onStop: () -> Unit, onReadNext: () -> Unit, onRetry: () -> Unit,
    onOpen: (CollectionRow) -> Unit, onPlay: (CollectionRow) -> Unit,
) {
    val owned = s.tab == CollectionTab.Owned
    val full = GridItemSpan(2)
    LazyVerticalGrid(GridCells.Fixed(if (owned) 2 else 1), Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom(),
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        item(span = { if (owned) full else GridItemSpan(1) }) {
            Column {
                Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
                Text("My collection", style = t("screenTitle"), modifier = pad.semantics { heading() })
                Tabs(s.tab, onTab)
                Controls(s, onSelect)
                s.reading?.let { ProgressLine(it, onStop) }
                s.slow?.let { ProgressLine(it, onStop) }
                if (s.slow == null && s.moreToRead > 0) Text("Read the next 800", style = t("secondary"), color = Tide.accent,
                    modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onReadNext).padding(vertical = 14.dp))
                Text(if (s.rows.size == s.held) "%,d items".format(s.held) else "%,d of %,d items".format(s.rows.size, s.held),
                    style = t("caption"), color = Tide.textMuted, modifier = pad.padding(top = 4.dp, bottom = 8.dp))
                StatusLine(s.status, onRetry)
                when {
                    s.held == 0 && (s.reading != null || s.status == Status.Loading) -> Placeholder("Reading your ${s.tab.label.lowercase()}…")
                    s.held == 0 -> Placeholder(if (owned) "Nothing owned yet" else "Your wishlist is empty")
                    s.rows.isEmpty() -> Placeholder("Nothing left under these filters", "Clear filters") {
                        onSelect { it.copy(albumsOnly = false, purchasable = false, notOwned = false, unheardOnly = false) }
                    }
                }
            }
        }
        // Two across inside the screen's 20 dp gutters, 12 dp between.
        if (owned) itemsIndexed(s.rows, key = { _, r -> r.key }) { i, r ->
            OwnedCell(r, playing == r.key, starting == r.key, onOpen, onPlay, Modifier.padding(start = if (i % 2 == 0) 20.dp else 0.dp, end = if (i % 2 == 1) 20.dp else 0.dp))
        }
        else items(s.rows, key = { it.key }) { r -> WishRow(r, heart, playing == r.key, starting == r.key, onOpen, onPlay) }
    }
}

@Composable
private fun Tabs(tab: CollectionTab, onTab: (CollectionTab) -> Unit) {
    Row(pad.padding(top = 12.dp).fillMaxWidth().height(sz("minTouch")).clip(rad("pill")).background(Tide.surface1).padding(2.dp)) {
        CollectionTab.entries.forEach { t ->
            val on = t == tab
            Box(Modifier.weight(1f).fillMaxSize().clip(rad("pill")).background(if (on) Tide.surfaceSelected else Tide.surface1.copy(alpha = 0f))
                .selectable(on, role = Role.Tab) { onTab(t) }, contentAlignment = Alignment.Center) {
                Text(t.label, style = t("chip"), color = if (on) Tide.text else Tide.textMuted)
            }
        }
    }
}

@Composable
private fun Controls(s: CollectionState, onSelect: ((ListSelection) -> ListSelection) -> Unit) {
    val sel = s.selection
    val c = s.counts
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box {
            Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { menu = true }
                .semantics(mergeDescendants = true) { contentDescription = "Order: ${sel.orderLabel(s.tab.position)}. Change the order" },
                verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.height(sz("controlVisual")).clip(rad("control")).background(Tide.surface1).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_sort), null, tint = Tide.text, modifier = Modifier.size(16.dp).rotate(if (sel.reversed) 180f else 0f))
                    Text(sel.orderLabel(s.tab.position), style = t("chip"), modifier = Modifier.padding(start = 6.dp), maxLines = 1)
                }
            }
            DropdownMenu(menu, onDismissRequest = { menu = false }) {
                listOf(ListOrder.Position to s.tab.position, ListOrder.Supporters to "Supporters", ListOrder.Following to "Bought by fans you follow").forEach { (o, name) ->
                    DropdownMenuItem(
                        text = { Text(name, style = t("body"), color = if (sel.order == o) Tide.accent else Tide.text) },
                        onClick = { menu = false; onSelect { if (it.order == o) it.copy(reversed = !it.reversed) else it.copy(order = o, reversed = false) } },
                        modifier = Modifier.semantics { if (sel.order == o) stateDescription = "Chosen, tap to reverse" },
                    )
                }
            }
        }
        if (s.tab == CollectionTab.Wishlist) ListChip("Purchasable", c.purchasable, sel.purchasable) { onSelect { it.copy(purchasable = !it.purchasable) } }
        ListChip("Albums only", c.albums, sel.albumsOnly) { onSelect { it.copy(albumsOnly = !it.albumsOnly) } }
    }
}

@Composable
internal fun ListChip(name: String, count: Int, on: Boolean, onClick: () -> Unit) {
    Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Switch, onClick = onClick).semantics { stateDescription = if (on) "On" else "Off" },
        verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.height(sz("chipVisual")).clip(rad("chip")).background(if (on) Tide.text else Tide.surface1)
            .then(if (on) Modifier else Modifier.border(1.dp, Tide.outline, rad("chip"))).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(buildAnnotatedString {
                append(name)
                withStyle(SpanStyle(fontFamily = Tide.numericFamily, fontSize = t("count").fontSize, color = if (on) Tide.baseMid else Tide.textMuted)) { append(" $count") }
            }, style = t("chip"), color = if (on) Tide.baseMid else Tide.text)
        }
    }
}

@Composable
internal fun ProgressLine(r: Reading, onStop: () -> Unit) {
    Row(pad.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("Reading %,d of %,d".format(r.done, r.of), style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
        Text("Stop", style = t("secondary"), color = Tide.accent,
            modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onStop).padding(horizontal = 8.dp, vertical = 14.dp))
    }
}

@Composable
private fun OwnedCell(r: CollectionRow, isPlaying: Boolean, isStarting: Boolean, onOpen: (CollectionRow) -> Unit, onPlay: (CollectionRow) -> Unit, modifier: Modifier) {
    Column(modifier.padding(bottom = 16.dp).clickable(role = Role.Button) { onOpen(r) }) {
        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(rad("artGrid")).background(Tide.surface2)) {
            Art(TrackRef.artUrl(r.artId, 16), "artGrid", 400.dp, Modifier.fillMaxSize())
            PlayButton(isPlaying, isStarting, r.title, { onPlay(r) }, Modifier.align(Alignment.BottomEnd).padding(8.dp).clip(rad("pill")).background(Tide.scrim))
        }
        Text(r.title, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp), color = if (isPlaying) Tide.accent else Tide.text)
        Text(r.artist, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun WishRow(r: CollectionRow, heart: @Composable (CollectionRow) -> Unit, isPlaying: Boolean, isStarting: Boolean, onOpen: (CollectionRow) -> Unit, onPlay: (CollectionRow) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(r) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Art(TrackRef.artUrl(r.artId, 16), "artRow", sz("artRow"))
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(r.title, style = t("rowTitle"), color = if (isPlaying) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(r.artist, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(wishLine(r), style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(top = 4.dp))
        }
        heart(r)
        // A preorder cannot play yet (frame 08).
        PlayButton(isPlaying, isStarting, r.title, { onPlay(r) }, enabled = !r.preorder && r.featuredTrackId > 0)
    }
}
