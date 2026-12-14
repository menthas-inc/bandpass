package dev.bandpass.ui

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.SceneFilter
import dev.bandpass.feed.SceneGroup
import dev.bandpass.feed.SceneOn
import dev.bandpass.feed.Taste
import dev.bandpass.feed.TasteScores
import dev.bandpass.ui.theme.Tide

/** Spec 033: the fan's scenes over a list, as a screen draws them: the group, and the presses. Null when there is nothing to draw. */
class SceneUi(val group: SceneGroup, val press: (String) -> Unit, val none: () -> Unit, val expand: () -> Unit) {
    val any get() = group.rows.any { it.on }
}
/** What the list's ranker keeps ([on]) and what the screen draws ([ui]). */
class Scenes(val on: SceneOn, val ui: SceneUi?)

/**
 * A list's scenes: its [keys] (taste keys) asked as the list arrives and as it grows, through [holder] (keys held are not asked
 * again, and a failed ask waits for a key never asked); the choices for this list ([owner]) and nowhere else. Off for good on
 * this screen once the server says it has no atlas or the phone is not connected.
 */
@Composable
internal fun rememberScenes(holder: TasteScores, fan: Long?, mine: List<MyScene>?, owner: Any, keys: List<String>): Scenes {
    val cuts by holder.scores.collectAsState()
    var on by remember(owner) { mutableStateOf(emptySet<String>()) }
    var expanded by remember(owner) { mutableStateOf(false) }
    val drawn = remember(owner) { arrayOf(emptyList<String>()) }
    var off by remember { mutableStateOf(false) }
    val online by dev.bandpass.Net.online.collectAsState()
    LaunchedEffect(keys, fan, online) {
        if (fan == null || keys.isEmpty() || off || !online) return@LaunchedEffect
        val note = holder.load(fan, keys)
        if (note.line == Taste.NEEDS_SERVER || note.line == Taste.NOT_BUILT) off = true
    }
    if (off || mine.isNullOrEmpty()) return Scenes(SceneOn(), null)
    val (group, next) = SceneFilter.rows(mine, cuts, keys, on, drawn[0], expanded)
    drawn[0] = next
    // With nothing on the ranker keeps all: no map to compare on every draw.
    val keep = if (on.isEmpty()) SceneOn() else SceneOn(cuts, on)
    return Scenes(keep, group?.let { SceneUi(it, press = { id -> on = if (id in on) on - id else on + id }, none = { on = emptySet() }, expand = { expanded = true }) })
}

/** In a list's chip row: the head, the scenes as chips with their counts, None while any is on, More. */
@Composable
internal fun SceneChips(s: SceneUi) {
    Text("Your scenes", style = t("secondary"), color = Tide.textMuted, modifier = Modifier.semantics { heading() })
    if (s.any) SmallAction("None", "Show every scene", s.none)
    s.group.rows.forEach { r -> ListChip(r.label, r.count, r.on) { s.press(r.id) } }
    if (s.group.more > 0) SmallAction("More (${s.group.more})", "More scenes, ${s.group.more}", s.expand)
}

/** In a filter sheet: a section of switch rows, as the web's rail draws them. */
@Composable
internal fun SceneSection(s: SceneUi) {
    // Who bought's head: the name, and None at its end while any is on.
    Row(pad.padding(top = 20.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Your scenes", style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f).semantics { heading() })
        if (s.any) SmallAction("None", "Show every scene", s.none)
    }
    s.group.rows.forEach { r -> SwitchRow(r.label, r.count, r.on) { s.press(r.id) } }
    if (s.group.more > 0) Row(pad) { SmallAction("More scenes (${s.group.more})", "More scenes, ${s.group.more}", s.expand) }
}
