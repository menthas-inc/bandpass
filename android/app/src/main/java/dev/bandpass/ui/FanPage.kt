package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.data.CollectionRow
import dev.bandpass.feed.ListCounts
import dev.bandpass.feed.ListSelection
import dev.bandpass.ui.theme.Tide

/** Spec 030 AC-8: a fan's page, their purchases as far as this visit has read them (memory only), ranked by the lists' own controls. */
data class FanPageState(val name: String, val username: String, val imageId: Long, val rows: List<CollectionRow>, val status: Status, val more: Boolean,
    val held: Int = rows.size, val counts: ListCounts = ListCounts(0, 0, 0, 0), val selection: ListSelection = ListSelection(),
    val taste: dev.bandpass.feed.TasteNote = dev.bandpass.feed.TasteNote(), val slow: Reading? = null, val moreToRead: Int = 0,
    /** The download: how many have landed, while it runs; [total] how many the night counted public (0 when it did not say). */
    val reading: Int? = null, val total: Int = 0,
    /** Spec 033: the fan's scenes over the list; null, none drawn. */
    val scenes: SceneUi? = null,
    /** Spec 036: Albums start on. */
    val start: StartUi? = null,
)

/**
 * A fan from Fans to follow: who they are, Follow on Bandcamp (Bandpass never follows for the person), and their purchases newest first (downloaded whole on the first open, a loading page meanwhile)
 * as the feed draws a story (heart, play, More like this, the heard mark, Share on the long press) under the band page's orders and chips.
 */
@Composable
fun FanPageScreen(s: FanPageState, playing: String?, starting: String?, now: Long, onBack: () -> Unit, onFollow: () -> Unit, onOpen: (CollectionRow) -> Unit,
    onPlay: (CollectionRow) -> Unit, onMore: () -> Unit, heart: @Composable (CollectionRow) -> Unit = {}, isHeard: (CollectionRow) -> Boolean = { false },
    onSelect: ((ListSelection) -> ListSelection) -> Unit = {}, onPlayAll: () -> Unit = {}, onShare: (CollectionRow) -> Unit = {}, onMarkHeard: (CollectionRow) -> Unit = {},
    onLike: ((CollectionRow) -> Unit)? = null, onTasteRetry: () -> Unit = {}, onStop: () -> Unit = {}, onReadNext: () -> Unit = {}) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("fan/${s.username}", ready = s.rows.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Row(pad.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Art(imageUrl(s.imageId, 9), "chip", 72.dp)
                Column(Modifier.padding(start = 16.dp)) {
                    Text(s.name, style = t("screenTitle"), maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
                    Text("@${s.username}", style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            // The first open is a loading page: who they are and how far the download is, nothing to sort yet (the person, 2026-12-05).
            s.reading?.let { n ->
                val of = maxOf(s.total, n)
                Text(if (s.total > 0) "%,d/%,d downloaded".format(n, of) else "%,d downloaded".format(n), style = t("body"), modifier = pad.padding(top = 32.dp))
                LinearProgressIndicator(progress = { if (of > 0) n.toFloat() / of else 0f }, color = Tide.accent, trackColor = Tide.surface1,
                    modifier = pad.padding(top = 12.dp).fillMaxWidth())
                Text("Stop", style = t("secondary"), color = Tide.accent,
                    modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onStop).padding(vertical = 14.dp))
                return@item
            }
            Row(pad.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                if (s.rows.isNotEmpty()) Row(Modifier.defaultMinSize(minHeight = sz("minTouch")).clip(rad("pill")).background(Tide.accent)
                    .clickable(role = Role.Button, onClick = onPlayAll).padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(18.dp))
                    Text("Play all", style = t("body"), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
                }
                Text("Follow on Bandcamp", style = t("secondary"), color = Tide.accent,
                    modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onFollow).padding(vertical = 14.dp))
            }
            ListControls(s.selection, "Newest first", onSelect, s.start) {
                ListChip("Unheard", s.counts.unheard, s.selection.unheardOnly) { onSelect { it.copy(unheardOnly = !it.unheardOnly) } }
                ListChip("Albums only", s.counts.albums, s.selection.albumsOnly) { onSelect { it.copy(albumsOnly = !it.albumsOnly) } }
                ListChip("Not owned", s.counts.notOwned, s.selection.notOwned) { onSelect { it.copy(notOwned = !it.notOwned) } }
                if (s.counts.hidden > 0 || s.selection.hiddenOnly) ListChip("Private", s.counts.hidden, s.selection.hiddenOnly) { onSelect { it.copy(hiddenOnly = !it.hiddenOnly) } }
                s.scenes?.let { SceneChips(it) }
            }
            TasteLine(s.taste, onTasteRetry)
            s.slow?.let { ProgressLine(it, onStop) }
            if (s.slow == null && s.moreToRead > 0) Text("Read the next 800", style = t("secondary"), color = Tide.accent,
                modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onReadNext).padding(vertical = 14.dp))
            if (s.held > 0) Text(when {
                s.more -> if (s.total > 0) "%,d of %,d bought, downloaded so far".format(s.held, maxOf(s.total, s.held)) else "%,d bought, downloaded so far".format(s.held)
                s.rows.size == s.held -> "%,d bought".format(s.held)
                else -> "%,d of %,d bought".format(s.rows.size, s.held)
            }, style = t("caption"), color = Tide.textMuted, modifier = pad.padding(top = 4.dp, bottom = 8.dp))
            StatusLine(s.status, onMore)
            when {
                s.held == 0 && s.status == Status.Ready && !s.more -> Placeholder("Nothing they bought is public")
                s.held > 0 && s.rows.isEmpty() -> Placeholder("Nothing left under these filters", "Clear filters") { onSelect { it.copy(albumsOnly = false, notOwned = false, unheardOnly = false, hiddenOnly = false) } }
            }
        }
        if (s.reading == null) items(s.rows, key = { it.key }) { r ->
            val line = (if (r.type == "a") "Album" else "Track") + (if (r.hidden) " · Private" else "") + " · " + FeedModel.age(r.added * 1000, now).replace("Updated", "Bought")
            ListRow(RowView(r.key, r.title, r.artist, r.artId, line, heard = isHeard(r)), { heart(r) }, playing == r.key, starting == r.key,
                { onOpen(r) }, { onPlay(r) }, { onShare(r) }, { onMarkHeard(r) }, onLike = onLike?.let { { it(r) } })
        }
        if (s.more && s.reading == null && s.status != Status.Loading) item {
            Text("Download the rest", style = t("secondary"), color = Tide.accent,
                modifier = pad.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onMore).padding(vertical = 14.dp))
        }
    }
}
