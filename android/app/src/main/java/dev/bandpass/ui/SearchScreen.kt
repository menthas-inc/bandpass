package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.bandcamp.Search
import dev.bandpass.bandcamp.SearchHit
import dev.bandpass.feed.SearchState
import dev.bandpass.play.TrackRef
import dev.bandpass.ui.theme.Tide

private val chips = listOf(Search.Filter.All to "All", Search.Filter.Artists to "Artists", Search.Filter.Albums to "Albums", Search.Filter.Tracks to "Tracks", Search.Filter.Labels to "Labels")
private val sections = listOf(Search.Kind.Artist to "Artists", Search.Kind.Label to "Labels", Search.Kind.Album to "Albums", Search.Kind.Track to "Tracks")

// ---- Search (frame 10) ----

@Composable
fun SearchScreen(
    s: SearchState, heart: @Composable (SearchHit) -> Unit, playing: String?, starting: String?,
    onBack: () -> Unit, onType: (String) -> Unit, onChip: (Search.Filter) -> Unit, onRetry: () -> Unit,
    onBand: (SearchHit) -> Unit, onAlbum: (SearchHit) -> Unit, onTrack: (SearchHit) -> Unit, onAddTrack: (SearchHit) -> Unit = {},
    /** Spec 020: Like this on an album's or a track's long press, and for a link pasted into the field (AC-22, AC-23); null with no token. */
    onLike: ((SearchHit) -> Unit)? = null, onLink: ((String) -> Unit)? = null,
) {
    // A pasted link is not searched for: it is offered as what to find music like. Pressed, never taken by itself, since a half-typed address parses too.
    val link = onLink != null && Search.link(s.text) != null
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(start = 8.dp, end = 20.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_back, "Back", onBack)
                Row(Modifier.weight(1f).height(sz("search")).clip(rad("pill")).background(Tide.surface1).padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_search), null, tint = Tide.textMuted)
                    // The field fills the pill's height, so the whole 56 dp pill takes the touch.
                    BasicTextField(s.text, onType, singleLine = true, textStyle = t("body").copy(color = Tide.text), cursorBrush = SolidColor(Tide.accent),
                        modifier = Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp).focusRequester(focus),
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                                if (s.text.isEmpty()) Text("Search Bandcamp", style = t("body"), color = Tide.textMuted)
                                inner()
                            }
                        })
                    if (s.text.isNotEmpty()) IconAction(R.drawable.ic_close, "Clear the search", { onType("") })
                }
            }
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                chips.forEach { (f, name) ->
                    val on = s.filter == f
                    Box(Modifier.defaultMinSize(minWidth = sz("minTouch"), minHeight = sz("minTouch")).selectable(on, role = Role.Tab) { onChip(f) }, contentAlignment = Alignment.Center) {
                        Box(Modifier.height(sz("chipVisual")).clip(rad("chip")).background(if (on) Tide.text else Tide.surface1).padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                            Text(name, style = t("chip"), color = if (on) Tide.baseMid else Tide.text)
                        }
                    }
                }
            }
            // The quiet in-flight state (feature spec item 22).
            if (s.busy) Text("Searching…", style = t("caption"), color = Tide.textMuted, modifier = pad.semantics { liveRegion = LiveRegionMode.Polite })
            if (s.failure != null) StatusLine(statusOfSearch(s), onRetry, failed = "Couldn't search")
            if (link) Text("Find music like this link", style = t("body"), color = Tide.accent,
                modifier = pad.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button) { onLink?.invoke(s.text) }.padding(vertical = 14.dp))
            else if (s.asked && !s.busy && s.failure == null && s.hits.isEmpty()) Placeholder("No results for “${s.text.trim()}”")
        }
        for ((kind, name) in sections) {
            val group = s.hits.filter { it.kind == kind }
            if (group.isEmpty()) continue
            if (s.filter == Search.Filter.All) item(key = "h$name") { Text(name, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 16.dp, bottom = 4.dp).semantics { heading() }) }
            items(group, key = { "${it.kind}${it.id}" }) { h ->
                when (h.kind) {
                    Search.Kind.Artist, Search.Kind.Label -> HitRow(imageUrl(h.imageId, 42), "pill", h.name, if (h.kind == Search.Kind.Label) "Label" else "Artist") { onBand(h) }
                    Search.Kind.Album -> HitRow(TrackRef.artUrl(h.artId, 16), "artSmall", h.name, h.bandName, onLike?.let { { it(h) } }) { onAlbum(h) }
                    // A track's row is not a button (its controls are), so its long press is a gesture of its own, and a named action for a screen reader.
                    Search.Kind.Track -> Likeable(h.name, onLike?.let { { it(h) } }) { long -> Row(Modifier.fillMaxWidth().playingRow(playing == "t${h.id}")
                        .then(if (long == null) Modifier else Modifier.pointerInput(h.id) { detectTapGestures(onLongPress = { long() }) }.semantics(mergeDescendants = true) { customActions = listOf(CustomAccessibilityAction("More like this, ${h.name}") { onLike?.invoke(h); true }) })
                        .padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Art(TrackRef.artUrl(h.artId, 16), "artSmall", 56.dp)
                        Column(Modifier.weight(1f).padding(start = 14.dp)) {
                            Text(h.name, style = t("rowTitle"), color = if (playing == "t${h.id}") Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            NameLink(h.bandName, t("secondary"), Tide.textMuted, { onBand(h) })
                        }
                        heart(h)
                        IconAction(R.drawable.ic_playlist_add, "Add ${h.name} to a playlist", { onAddTrack(h) })
                        PlayButton(playing == "t${h.id}", starting == "t${h.id}", h.name, { onTrack(h) })
                    } }
                }
            }
        }
    }
}

private fun statusOfSearch(s: SearchState): Status = when (s.failure) {
    is dev.bandpass.bandcamp.Failure.Paused -> (s.failure as dev.bandpass.bandcamp.Failure.Paused).let { Status.Paused(it.until, it.why) }
    dev.bandpass.bandcamp.Failure.Shape -> Status.Changed
    dev.bandpass.bandcamp.Failure.Network -> Status.NoConnection(slow = dev.bandpass.Net.online.value)
    else -> Status.Failed
}

@Composable
private fun HitRow(art: String?, corner: String, title: String, line: String, onLike: (() -> Unit)? = null, onClick: () -> Unit) = Likeable(title, onLike) { long ->
    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")).press(title, long, onClick = onClick).padding(horizontal = 20.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Art(art, corner, 56.dp)
        Column(Modifier.weight(1f).padding(start = 14.dp)) {
            Text(title, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(line, style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
