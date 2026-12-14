package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.feed.SceneHit
import dev.bandpass.ui.theme.Tide

/**
 * Spec 032: the Radio screen as drawn. [line]: the state's one line (AC-9); [failed]: the scenes could not be loaded, with
 * Retry; [nothing]: a query that matches no scene. [playing]: the scene the player is on, [sounding] whether it plays now.
 */
data class RadioState(
    val text: String, val hits: List<SceneHit>, val line: String?, val failed: Boolean, val enabled: Boolean, val starting: Long? = null,
    val nothing: Boolean = false, val playing: Long? = null, val sounding: Boolean = false,
)

/**
 * Spec 032: a search box over every scene, searched on the phone (AC-5, AC-10), and the rows it finds. The fan's own scenes
 * come first under Your scenes, with how many of their albums are there (AC-2, AC-4). A row opens its scene's list; its
 * Play plays the scene (AC-6, AC-7).
 */
@Composable
fun RadioScreen(s: RadioState, onBack: () -> Unit, onType: (String) -> Unit, onRetry: () -> Unit, onOpen: (SceneHit) -> Unit, onPlay: (SceneHit) -> Unit) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp, vertical = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Text("Radio", style = t("screenTitle"), modifier = pad.semantics { heading() })
            val hint = if (s.enabled) Tide.textMuted else Tide.textDisabled
            Row(pad.padding(top = 12.dp).height(sz("search")).clip(rad("pill")).background(Tide.surface1).padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_search), null, tint = hint)
                    BasicTextField(s.text, onType, enabled = s.enabled, singleLine = true, textStyle = t("body").copy(color = Tide.text), cursorBrush = SolidColor(Tide.accent),
                        modifier = Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp).semantics { contentDescription = "Search scenes" },
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                                if (s.text.isEmpty()) Text("Find a scene", style = t("body"), color = hint)
                                inner()
                            }
                        })
                    if (s.text.isNotEmpty()) IconAction(R.drawable.ic_close, "Clear the search", { onType("") })
            }
            if (s.failed) StatusLine(Status.Failed, onRetry, failed = dev.bandpass.Net.away(dev.bandpass.feed.Scenes.AWAY))
            s.line?.takeUnless { s.failed }?.let { Text(it, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
            if (s.nothing) Placeholder("No scene matches “${s.text.trim()}”", "Clear the search") { onType("") }
        }
        // The fan's own scenes come first under their own label, the rest under another once both are there.
        val mine = s.hits.filter { it.mine }; val rest = s.hits.filterNot { it.mine }
        if (mine.isNotEmpty()) item(key = "mine") { Section("Your scenes") }
        items(mine, key = { it.id }) { h -> SceneRow(h, s.starting == h.id, s.playing == h.id, s.playing == h.id && s.sounding, { onOpen(h) }, { onPlay(h) }) }
        if (mine.isNotEmpty() && rest.isNotEmpty()) item(key = "rest") { Section("More scenes") }
        if (mine.isEmpty() && rest.isNotEmpty()) item(key = "top") { Spacer(Modifier.height(12.dp)) }
        items(rest, key = { it.id }) { h -> SceneRow(h, s.starting == h.id, s.playing == h.id, s.playing == h.id && s.sounding, { onOpen(h) }, { onPlay(h) }) }
    }
}

@Composable
private fun Section(text: String) =
    Text(text, style = t("secondary").copy(fontWeight = FontWeight(500)), color = Tide.textMuted, modifier = pad.padding(top = 28.dp, bottom = 4.dp).semantics { heading() })

@Composable
private fun SceneRow(h: SceneHit, starting: Boolean, current: Boolean, sounding: Boolean, onOpen: () -> Unit, onPlay: () -> Unit) {
    val count = if (h.count == 1) "1 of your albums" else "${h.count} of your albums"
    Row(Modifier.fillMaxWidth().playingRow(current).defaultMinSize(minHeight = sz("row"))
        .clickable(role = Role.Button, onClickLabel = "open ${h.name}", onClick = onOpen).padding(start = 20.dp, end = 8.dp, top = 14.dp, bottom = 14.dp)
        .semantics(mergeDescendants = true) { if (h.mine) contentDescription = listOf(h.name, h.sentence, "your scene", count).filter { it.isNotEmpty() }.joinToString(", ") },
        verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(h.name, style = t("rowTitle").copy(fontWeight = FontWeight(500)), color = if (current) Tide.accent else Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (h.sentence.isNotEmpty()) Text(h.sentence, style = t("caption"), color = Tide.textMuted, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
            if (h.mine) Text(count, style = t("count"), color = Tide.textMuted, modifier = Modifier.padding(top = 6.dp))
        }
        // The list rows' own Play: the filled accent circle (ui/Feed.kt), Pause while this scene sounds.
        Box(Modifier.padding(start = 8.dp).size(sz("minTouch")), contentAlignment = Alignment.Center) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(Tide.accent))
            PlayButton(sounding, starting, h.name, onPlay, size = 22.dp, tint = Tide.onAccent)
        }
    }
}
