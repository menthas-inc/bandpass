package dev.bandpass.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import dev.bandpass.feed.PickAsk
import dev.bandpass.feed.PickBook
import dev.bandpass.feed.PickList
import dev.bandpass.feed.PickNote
import dev.bandpass.feed.RadioStart
import dev.bandpass.feed.Start
import dev.bandpass.feed.TasteNote
import dev.bandpass.ui.theme.Tide

/**
 * Spec 036 AC-8 to AC-11: "Albums start on" on one list. [chosen]: the list's choice; [connected]: Your taste and Best fit are
 * offered only then; [note]: the line under the group when a pick was chosen and the server has none.
 */
data class StartUi(val list: PickList, val chosen: Start, val connected: Boolean, val note: PickNote = PickNote(), val onPick: (Start) -> Unit = {}) {
    val offered get() = list.offers.filter { connected || it.by == null }
}

/** The picks of a list asked once as it is drawn, and again when the choice changes (AC-6): the line to draw under the group. */
@Composable
internal fun rememberPicks(book: PickBook, fan: Long?, ask: PickAsk?, keys: List<String>): PickNote {
    var note by remember { mutableStateOf(PickNote()) }
    LaunchedEffect(ask?.id, keys, fan) { note = if (ask != null && keys.isNotEmpty()) book.load(fan, ask, keys) else PickNote() }
    return if (ask == null) PickNote() else note
}

/** The sheet's group: one choice of one (AC-10), the choice kept apart from the filters. */
@Composable
internal fun StartGroup(s: StartUi) {
    SheetHead("Albums start on")
    Column(Modifier.selectableGroup()) { s.offered.forEach { StartRow(it.label, it == s.chosen) { s.onPick(it) } } }
    TasteLine(TasteNote(s.note.line), {})
}

@Composable
internal fun StartRow(label: String, chosen: Boolean, onClick: () -> Unit) {
    Row(Modifier.padding(horizontal = 8.dp).fillMaxWidth().defaultMinSize(minHeight = sz("sheetRow")).clip(rad("row"))
        .background(if (chosen) Tide.accentTint else Tide.accentTint.copy(alpha = 0f))
        .selectable(chosen, role = Role.RadioButton, onClick = onClick).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = t("body"), color = if (chosen) Tide.accent else Tide.text, modifier = Modifier.weight(1f))
    }
}

/** The list controls' menu (artist, fan, Owned, Wishlist): a button beside the order, and the line under the controls. */
@Composable
internal fun StartMenu(s: StartUi) {
    var menu by remember { mutableStateOf(false) }
    Box {
        OrderButton("Albums start on: ${s.chosen.label}", false) { menu = true }
        DropdownMenu(menu, onDismissRequest = { menu = false }) {
            s.offered.forEach { o ->
                DropdownMenuItem(text = { Text(o.label, style = t("body"), color = if (o == s.chosen) Tide.accent else Tide.text) },
                    onClick = { menu = false; s.onPick(o) }, modifier = Modifier.semantics { if (o == s.chosen) stateDescription = "Chosen" })
            }
        }
    }
}

/** Settings' "Radio albums start on" (decision 4): one setting for every radio. */
@Composable
internal fun RadioStartGroup(chosen: RadioStart, onPick: (RadioStart) -> Unit) {
    Column(Modifier.selectableGroup()) { RadioStart.entries.forEach { StartRow(it.label, it == chosen) { onPick(it) } } }
}
