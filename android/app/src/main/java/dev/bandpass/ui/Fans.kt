package dev.bandpass.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.bandpass.R
import dev.bandpass.sync.FanPick
import dev.bandpass.ui.theme.Tide

/** Spec 030 AC-7: the night's fans to follow, one row a fan. A press opens their page; Remove takes them off for good. */
@Composable
fun FansScreen(fans: List<FanPick>, none: String?, onBack: () -> Unit, onOpen: (FanPick) -> Unit, onRemove: (FanPick) -> Unit, onRetry: (() -> Unit)? = null) {
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), state = rememberListPosition("fans", ready = fans.isNotEmpty()), contentPadding = bottomRoom()) {
        item {
            Row(Modifier.padding(horizontal = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
            Text("Fans to follow", style = t("screenTitle"), modifier = pad.semantics { heading() })
            if (fans.isEmpty()) Placeholder(none ?: "No fans to follow yet. The list is made every night.", if (onRetry != null) "Retry" else null) { onRetry?.invoke() }
        }
        // The person, 2026-12-05: five at a time; a removed fan lets the next one in.
        items(fans.take(5), key = { it.fanId }) { f ->
            Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = sz("row")), verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).defaultMinSize(minHeight = sz("row")).clickable(role = Role.Button) { onOpen(f) }.padding(start = 20.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Art(imageUrl(f.imageId, 9), "chip", 48.dp)
                Column(Modifier.padding(start = 12.dp), verticalArrangement = Arrangement.Center) {
                    Text(f.name, style = t("rowTitle"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("@${f.username}", style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Bought ${f.before} of yours first · ${f.perYear} a year", style = t("secondary"), color = Tide.textMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                }
                IconAction(R.drawable.ic_close, "Remove ${f.name}", { onRemove(f) }, Modifier.padding(end = 8.dp))
            }
        }
    }
}
