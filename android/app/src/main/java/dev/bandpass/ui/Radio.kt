package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.feed.SceneHit
import dev.bandpass.ui.theme.Tide

/** Spec 032: the Radio screen as drawn. [line]: the state's one line (AC-9); [failed]: the server did not answer, with Retry. */
data class RadioState(val text: String, val hits: List<SceneHit>, val line: String?, val failed: Boolean, val enabled: Boolean, val starting: Long? = null)

/**
 * Spec 032: a search box over every scene, searched on the phone (AC-5, AC-10), and the rows it finds. The fan's own scenes
 * come first on the accent's tint with how many of their albums are there (AC-2, AC-4). A row opens its scene's list; its
 * Play plays the scene (AC-6, AC-7).
 */
@Composable
fun RadioScreen(s: RadioState, onBack: () -> Unit, onType: (String) -> Unit, onRetry: () -> Unit, onOpen: (SceneHit) -> Unit, onPlay: (SceneHit) -> Unit) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(start = 8.dp, end = 20.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconAction(R.drawable.ic_back, "Back", onBack)
                Row(Modifier.weight(1f).height(sz("search")).clip(rad("pill")).background(Tide.surface1).padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_search), null, tint = Tide.textMuted)
                    BasicTextField(s.text, onType, enabled = s.enabled, singleLine = true, textStyle = t("body").copy(color = Tide.text), cursorBrush = SolidColor(Tide.accent),
                        modifier = Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp).semantics { contentDescription = "Search scenes" },
                        decorationBox = { inner ->
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                                if (s.text.isEmpty()) Text("Find a scene", style = t("body"), color = Tide.textMuted)
                                inner()
                            }
                        })
                    if (s.text.isNotEmpty()) IconAction(R.drawable.ic_close, "Clear the search", { onType("") })
                }
            }
            Text("Radio", style = t("screenTitle"), modifier = pad.padding(top = 8.dp).semantics { heading() })
            if (s.failed) StatusLine(Status.Failed, onRetry, failed = dev.bandpass.feed.Scenes.AWAY.trimEnd('.'))
            s.line?.let { Text(it, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
        }
        items(s.hits, key = { it.id }) { h -> SceneRow(h, s.starting == h.id, { onOpen(h) }, { onPlay(h) }) }
    }
}

@Composable
private fun SceneRow(h: SceneHit, starting: Boolean, onOpen: () -> Unit, onPlay: () -> Unit) {
    val count = if (h.count == 1) "1 of your albums" else "${h.count} of your albums"
    Row(Modifier.fillMaxWidth().background(if (h.mine) Tide.accentTint else androidx.compose.ui.graphics.Color.Transparent).defaultMinSize(minHeight = sz("row"))
        .clickable(role = Role.Button, onClickLabel = "open ${h.name}", onClick = onOpen).padding(start = 20.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)
        .semantics(mergeDescendants = true) { if (h.mine) contentDescription = "${h.name}, your scene, $count" },
        verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(h.name, style = t("rowTitle"), color = Tide.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (h.sentence.isNotEmpty()) Text(h.sentence, style = t("secondary"), color = Tide.textMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (h.mine) Text(count, style = t("count"), color = Tide.textMuted)
        }
        PlayButton(false, starting, h.name, onPlay)
    }
}
