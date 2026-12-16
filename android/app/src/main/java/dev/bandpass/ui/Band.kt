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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.bandcamp.Band
import dev.bandpass.bandcamp.BandRelease
import dev.bandpass.bandcamp.Bands
import dev.bandpass.bandcamp.RosterBand
import dev.bandpass.data.FollowOrder
import dev.bandpass.data.FollowedBandRow
import dev.bandpass.feed.ListCounts
import dev.bandpass.feed.ListOrder
import dev.bandpass.feed.ListSelection
import dev.bandpass.feed.Rankable
import dev.bandpass.feed.TasteNote
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide
import java.util.Calendar
import java.util.TimeZone

/** A discography entry as the list ranking reads it: no count of its own, so Supporters is a slow order here. */
data class BandItem(val release: BandRelease) : Rankable {
    override val key get() = release.key
    override val type get() = release.type
    override val albumId get() = if (release.type == "a") release.id else 0L
    override val supporters get() = -1
    override val purchasable get() = true
}

data class BandState(
    val band: Band?, val label: String?, val status: Status, val rows: List<BandItem>, val held: Int, val counts: ListCounts,
    val selection: ListSelection, val owned: Set<String>, val slow: Reading? = null, val moreToRead: Int = 0,
    /** Spec 026: where the order Your taste stands. */
    val taste: dev.bandpass.feed.TasteNote = dev.bandpass.feed.TasteNote(),
    /** Spec 033: the fan's scenes over the list; null, none drawn. */
    val scenes: SceneUi? = null,
    /** Spec 036: Albums start on. */
    val start: StartUi? = null,
)

/** A photo or cover by its image id. */
fun imageUrl(id: Long, size: Int = 10) = if (id > 0) "https://f4.bcbits.com/img/${id.toString().padStart(10, '0')}_$size.jpg" else null

private fun year(seconds: Long): String? = seconds.takeIf { it > 0 }?.let {
    Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = it * 1000 }.get(Calendar.YEAR).toString()
}

// ---- Artist (frame 12) and label (frame 13) ----

@Composable
fun BandScreen(
    s: BandState, heart: @Composable (BandRelease) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onPlayAll: () -> Unit, onSelect: ((ListSelection) -> ListSelection) -> Unit,
    onStop: () -> Unit, onReadNext: () -> Unit, onRetry: () -> Unit,
    onOpen: (BandRelease) -> Unit, onPlay: (BandRelease) -> Unit, onArtist: (RosterBand) -> Unit,
    onReleaseArtist: (BandRelease) -> Unit = {},
    /** Spec 020 AC-22: Like this for the artist or label, beside Play all, and for a release on its long press; null with no token. */
    onLike: (() -> Unit)? = null, onLikeRelease: ((BandRelease) -> Unit)? = null,
    onTasteRetry: () -> Unit = {},
) {
    val label = s.band?.kind == Bands.Kind.Label
    val full = GridItemSpan(2)
    LazyVerticalGrid(GridCells.Fixed(if (label) 1 else 2), Modifier.fillMaxSize().statusBarsPadding(), state = rememberGridPosition("band/${s.band?.id}", ready = s.rows.isNotEmpty()), contentPadding = bottomRoom(),
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        item(span = { if (label) GridItemSpan(1) else full }) {
            Column {
                Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
                val b = s.band
                if (b == null) {
                    StatusLine(s.status, onRetry)
                    Placeholder(if (s.status == Status.Loading) "Opening…" else "This page can't be opened right now", if (s.status == Status.Loading) null else "Try again", onRetry)
                    return@Column
                }
                Row(pad, verticalAlignment = Alignment.CenterVertically) {
                    if (b.imageId > 0) Art(imageUrl(b.imageId, 42), "pill", 64.dp, Modifier.padding(end = 14.dp))
                    Column {
                        Text(b.name, style = t("screenTitle"), modifier = Modifier.semantics { heading() })
                        val line = if (label) "Label · ${b.releases.size} releases" else listOfNotNull(b.location.takeIf { it.isNotEmpty() }, s.label?.takeIf { it.isNotEmpty() }?.let { "on $it" }).joinToString(" · ")
                        if (line.isNotEmpty()) Text(line, style = t("secondary"), color = Tide.textMuted)
                    }
                }
                if (label && b.roster.isNotEmpty()) {
                    Text("Artists", style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 16.dp).semantics { heading() })
                    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        b.roster.forEach { a ->
                            Text(a.name, style = t("chip"), modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { onArtist(a) }
                                .padding(vertical = 14.dp, horizontal = 4.dp))
                        }
                    }
                }
                if (!label || (onLike != null && b.releases.isNotEmpty())) Row(pad.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (!label) Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clip(rad("pill")).background(Tide.accent)
                        .clickable(role = Role.Button, onClick = onPlayAll).padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                        Text("Play all", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
                    }
                    // The quiet pill beside the filled one, as the player's More playlists is drawn.
                    if (onLike != null && b.releases.isNotEmpty()) MoreLikeIcon(b.name, onLike)
                }
                ListControls(s.selection, "Newest first", onSelect, s.start) {
                    ListChip("Unheard", s.counts.unheard, s.selection.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
                    ListChip("Albums only", s.counts.albums, s.selection.albumsOnly) { onSelect { it.copy(albumsOnly = !it.albumsOnly) } }
                    ListChip("Not owned", s.counts.notOwned, s.selection.notOwned) { onSelect { it.copy(notOwned = !it.notOwned) } }
                    s.scenes?.let { SceneChips(it) }
                }
                TasteLine(s.taste, onTasteRetry)
                s.slow?.let { ProgressLine(it, onStop) }
                if (s.slow == null && s.moreToRead > 0) Text("Read the next 800", style = t("secondary"), color = Tide.accent,
                    modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onReadNext).padding(vertical = 14.dp))
                StatusLine(s.status, onRetry)
                if (s.held == 0) Placeholder("No releases here yet")
                else if (s.rows.isEmpty()) Placeholder("Nothing left under these filters", "Clear filters") { onSelect { it.copy(albumsOnly = false, notOwned = false, unheardOnly = false) } }
            }
        }
        if (label) itemsIndexed(s.rows, key = { _, it -> it.key }) { _, i -> ReleaseRow(i.release, heart, playing == i.key, starting == i.key, onOpen, onPlay, onReleaseArtist, onLikeRelease) }
        else itemsIndexed(s.rows, key = { _, it -> it.key }) { n, i ->
            ReleaseCell(i.release, i.key in s.owned, playing == i.key, starting == i.key, onOpen, onPlay,
                Modifier.padding(start = if (n % 2 == 0) 20.dp else 0.dp, end = if (n % 2 == 1) 20.dp else 0.dp), onLikeRelease)
        }
    }
}

/** The order menu (the list's own order, Supporters, Bought by fans you follow, Your taste; chosen again reverses) and the chips. */
@Composable
internal fun ListControls(sel: ListSelection, position: String, onSelect: ((ListSelection) -> ListSelection) -> Unit, start: StartUi? = null, chips: @Composable () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Box {
            OrderButton(sel.orderLabel(position), sel.reversed) { menu = true }
            DropdownMenu(menu, onDismissRequest = { menu = false }) {
                listOf(ListOrder.Position to position, ListOrder.Supporters to "Supporters", ListOrder.Following to "Bought by fans you follow", ListOrder.Taste to dev.bandpass.feed.Order.Taste.label, ListOrder.Random to "Random").forEach { (o, name) ->
                    DropdownMenuItem(
                        text = { Text(name, style = t("body"), color = if (sel.order == o) Tide.accent else Tide.text) },
                        onClick = { menu = false; onSelect { if (o == ListOrder.Random) it.copy(order = o, reversed = false, seed = System.nanoTime()) else if (it.order == o) it.copy(reversed = !it.reversed) else it.copy(order = o, reversed = false) } },
                        modifier = Modifier.semantics { if (sel.order == o) stateDescription = if (o == ListOrder.Random) "Chosen, tap to shuffle again" else "Chosen, tap to reverse" },
                    )
                }
            }
        }
        start?.let { StartMenu(it) }
        chips()
    }
    start?.let { TasteLine(TasteNote(it.note.line), {}) }
}

@Composable
internal fun OrderButton(label: String, reversed: Boolean, onClick: () -> Unit) {
    Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onClick)
        .semantics(mergeDescendants = true) { contentDescription = "Order: $label. Change the order" }, verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.defaultMinSize(minHeight = sz("controlVisual")).clip(rad("control")).background(Tide.accentTint).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_sort), null, tint = Tide.accent, modifier = Modifier.size(16.dp).rotate(if (reversed) 180f else 0f))
            Text(label, style = t("secondary"), color = Tide.accent, modifier = Modifier.padding(start = 6.dp), maxLines = 1)
        }
    }
}

@Composable
private fun ReleaseCell(r: BandRelease, owned: Boolean, isPlaying: Boolean, isStarting: Boolean, onOpen: (BandRelease) -> Unit, onPlay: (BandRelease) -> Unit, modifier: Modifier, onLike: ((BandRelease) -> Unit)? = null) = Likeable(r.title, onLike?.let { { it(r) } }) { long ->
    // The bottom room sits inside the clip, so its rounded corner never reaches the last line of text.
    Column(modifier.clip(rad("artGrid")).playingRow(isPlaying).press(r.title, long) { onOpen(r) }.padding(bottom = 16.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(1f).clip(rad("artGrid")).background(Tide.surface2)) {
            Art(TrackRef.artUrl(r.artId, 16), "artGrid", 400.dp, Modifier.fillMaxSize())
            PlayButton(isPlaying, isStarting, r.title, { onPlay(r) }, Modifier.align(Alignment.BottomEnd).padding(8.dp).clip(rad("pill")).background(Tide.scrim))
        }
        Text(r.title, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp), color = if (isPlaying) Tide.accent else Tide.text)
        listOfNotNull(year(r.releasedAt), if (owned) "owned" else null).joinToString(" · ").takeIf { it.isNotEmpty() }?.let {
            Text(it, style = t("secondary"), color = Tide.textMuted)
        }
    }
}

@Composable
private fun ReleaseRow(r: BandRelease, heart: @Composable (BandRelease) -> Unit, isPlaying: Boolean, isStarting: Boolean, onOpen: (BandRelease) -> Unit, onPlay: (BandRelease) -> Unit, onArtist: (BandRelease) -> Unit, onLike: ((BandRelease) -> Unit)? = null) = Likeable(r.title, onLike?.let { { it(r) } }) { long ->
    Row(Modifier.fillMaxWidth().playingRow(isPlaying).press(r.title, long) { onOpen(r) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Art(TrackRef.artUrl(r.artId, 16), "artRow", sz("artRow"))
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(r.title, style = t("rowTitle"), color = if (isPlaying) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            // On a label's page each release names its own artist: the link to their page (the person, 2026-11-03).
            NameLink(r.artist, t("secondary"), Tide.textMuted, { onArtist(r) })
            Text(listOfNotNull(if (r.type == "a") "Album" else "Track", year(r.releasedAt)).joinToString(" · "), style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(top = 4.dp))
        }
        heart(r)
        PlayButton(isPlaying, isStarting, r.title, { onPlay(r) })
    }
}

// ---- Following (feature spec item 8) ----

data class FollowingState(val bands: List<FollowedBandRow>, val order: FollowOrder, val reversed: Boolean, val status: Status, val slow: Reading? = null, val moreToRead: Int = 0, val reading: Boolean = false)

@Composable
fun FollowingScreen(s: FollowingState, onBack: () -> Unit, onOrder: (FollowOrder) -> Unit, onStop: () -> Unit, onReadNext: () -> Unit, onRetry: () -> Unit, onOpen: (FollowedBandRow) -> Unit) {
    var menu by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("following", ready = s.bands.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Text("Following", style = t("screenTitle"), modifier = pad.semantics { heading() })
            Text("${s.bands.size} artists and labels", style = t("caption"), color = Tide.textMuted, modifier = pad.padding(top = 4.dp))
            Box(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                val name = s.order.label + if (s.reversed) ", reversed" else ""
                OrderButton(name, s.reversed) { menu = true }
                DropdownMenu(menu, onDismissRequest = { menu = false }) {
                    FollowOrder.entries.forEach { o ->
                        DropdownMenuItem(text = { Text(o.label, style = t("body"), color = if (s.order == o) Tide.accent else Tide.text) },
                            onClick = { menu = false; onOrder(o) }, modifier = Modifier.semantics { if (s.order == o) stateDescription = "Chosen, tap to reverse" })
                    }
                }
            }
            s.slow?.let { ProgressLine(it, onStop) }
            if (s.slow == null && s.moreToRead > 0) Text("Read the next 800", style = t("secondary"), color = Tide.accent,
                modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onReadNext).padding(vertical = 14.dp))
            StatusLine(s.status, onRetry)
            // "You don't follow anyone" only when a read said so, never after a failure (UX review).
            if (s.bands.isEmpty() && (s.reading || s.status == Status.Loading)) Placeholder("Reading who you follow…")
            else if (s.bands.isEmpty() && s.status == Status.Ready) Placeholder("You don't follow anyone yet")
        }
        items(s.bands, key = { it.bandId }) { b ->
            Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")).clickable(role = Role.Button) { onOpen(b) }.padding(horizontal = 20.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Art(imageUrl(b.imageId, 42), "pill", 48.dp)
                Text(b.name, style = t("rowTitle"), modifier = Modifier.padding(start = 14.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}
