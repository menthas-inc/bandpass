package dev.bandpass.ui

import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.foundation.Canvas
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.LinearEasing
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import dev.bandpass.R
import dev.bandpass.play.Hearts
import dev.bandpass.ui.theme.Tide
import java.text.DateFormat
import java.util.Date
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import android.provider.Settings
import kotlinx.coroutines.delay

fun t(name: String) = Tide.type.getValue(name)
fun sz(name: String) = Tide.size.getValue(name)
fun rad(name: String) = RoundedCornerShape(Tide.radius.getValue(name))

/** An icon-only control: 48 dp to the touch whatever its drawn size, with a spoken label (AC-35). */
@Composable
fun IconAction(@DrawableRes icon: Int, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, tint: Color = Tide.text, enabled: Boolean = true, size: Dp = 24.dp) {
    Box(
        modifier
            .defaultMinSize(sz("minTouch"), sz("minTouch"))
            .clip(RoundedCornerShape(50))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Icon(painterResource(icon), contentDescription = null, tint = if (enabled) tint else Tide.textDisabled, modifier = Modifier.size(size)) }
}

/** Back and the screen's title on one row; [end] takes what sits at the row's far end. */
@Composable
fun BackTitle(title: String?, onBack: () -> Unit, modifier: Modifier = Modifier.padding(horizontal = 8.dp), titleModifier: Modifier = Modifier, end: @Composable RowScope.() -> Unit = {}) =
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        IconAction(R.drawable.ic_back, "Back", onBack)
        if (title == null) Spacer(Modifier.weight(1f))
        else Text(title, style = t("screenTitle"), modifier = Modifier.weight(1f).semantics { heading() }.then(titleModifier))
        end()
    }

@Composable
fun Heart(state: Hearts.State, itemName: String, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 24.dp) {
    val on = state == Hearts.State.On || (state as? Hearts.State.Pending)?.on == true
    val pending = state is Hearts.State.Pending
    val label = when {
        pending -> "Wishlist $itemName, updating"
        on -> "Wishlist $itemName, on your wishlist"
        else -> "Wishlist $itemName, not on your wishlist"
    }
    IconAction(if (on) R.drawable.ic_heart_filled else R.drawable.ic_heart, label, onClick, modifier,
        tint = if (on) Tide.accent.copy(alpha = if (pending) 0.5f else 1f) else Tide.text, size = size)
}

@Composable
fun Art(url: String?, corner: String, size: Dp, modifier: Modifier = Modifier) {
    Box(modifier.size(size).clip(rad(corner)).background(Tide.surface2)) {
        if (url != null) AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(size))
    }
}

/** Whether the person turned animations off; motion is then replaced, not slowed (feature spec item 23). */
@Composable
fun animationsOff(): Boolean {
    val resolver = LocalContext.current.contentResolver
    return Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
}

/** Whether the player is sounding or about to: a list's current row shows Pause only then, as the player does (2026-12-14). */
val LocalSounding = androidx.compose.runtime.compositionLocalOf { true }

/** Spec 034 AC-8: what plays is in here: three bars that move while it sounds, and stand still paused or with animations off. The name beside it says it in words. */
@Composable
internal fun Wave(modifier: Modifier = Modifier, tint: Color = Tide.accent) {
    // Read while drawing only, so a moving wave recomposes nothing.
    val at = if (LocalSounding.current && !animationsOff()) rememberInfiniteTransition("wave").animateFloat(0f, 1f, infiniteRepeatable(tween(1200, easing = LinearEasing)), "wave") else null
    Canvas(modifier.size(14.dp)) {
        val w = size.width / 5
        for (i in 0..2) {
            val h = size.height * (0.6f + (if (at == null) WAVE_STILL[i] else 0.4f * kotlin.math.sin(2f * Math.PI.toFloat() * ((i + 1) * at.value + i * 0.3f))))
            drawRoundRect(tint, Offset(2 * i * w, size.height - h), Size(w, h), CornerRadius(w / 2))
        }
    }
}
private val WAVE_STILL = floatArrayOf(-0.1f, 0.3f, -0.3f)

/** The play control with the thin accent ring while a press waits for sound (AC-18); a still ring with animations off. */
@Composable
fun PlayButton(current: Boolean, starting: Boolean, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 24.dp, enabled: Boolean = true, tint: Color = Tide.text) {
    val playing = current && LocalSounding.current
    val still = animationsOff()
    Box(modifier, contentAlignment = Alignment.Center) {
        IconAction(if (playing) R.drawable.ic_pause else R.drawable.ic_play, if (playing) "Pause $label" else "Play $label", onClick, size = size, enabled = enabled, tint = tint)
        val ring = Modifier.size(size + 16.dp).semantics { contentDescription = "Starting" }
        if (starting && still) Box(ring.border(1.5.dp, Tide.accent, CircleShape))
        else if (starting) CircularProgressIndicator(color = Tide.accent, strokeWidth = 1.5.dp, modifier = ring)
    }
}

/** A Bandcamp failure as what a screen shows. */
fun statusOf(f: dev.bandpass.bandcamp.Failure?): Status = when (f) {
    null, dev.bandpass.bandcamp.Failure.Spent -> Status.Ready
    is dev.bandpass.bandcamp.Failure.Paused -> Status.Paused(f.until, f.why)
    dev.bandpass.bandcamp.Failure.RateLimited -> Status.Paused(System.currentTimeMillis() + 3 * 3_600_000L)
    dev.bandpass.bandcamp.Failure.Network -> Status.NoConnection(slow = dev.bandpass.Net.online.value)
    dev.bandpass.bandcamp.Failure.Shape -> Status.Changed
    dev.bandpass.bandcamp.Failure.LoggedOut -> Status.Lapsed
    else -> Status.Failed
}

/** A press's failure in one notice: the press's own words, then the connection or the pause when it is that (the audit, 2026-12-14). */
fun failedLine(f: dev.bandpass.bandcamp.Failure?, failed: String): String = when (val s = statusOf(f)) {
    is Status.NoConnection, is Status.Paused -> "$failed. ${statusText(s, failed)}."
    else -> failed
}

/** A status in the app's words, or null when there is nothing to say; [failed] is the screen's own line for a failure. */
fun statusText(status: Status, failed: String): String? = when (status) {
    Status.Loading -> "Refreshing…"
    is Status.NoConnection -> if (status.slow) "The connection is too slow" else "No connection"
    Status.Failed -> failed
    is Status.Paused -> DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(status.until)).let { at -> when (status.why) {
        dev.bandpass.bandcamp.Pause.Limit -> "Paused by Bandcamp's limit until $at"
        dev.bandpass.bandcamp.Pause.Own -> "Paused by Bandpass's own limit until $at"
        dev.bandpass.bandcamp.Pause.Unanswered -> "Bandcamp isn't answering. Trying again at $at"
    } }
    Status.Changed -> "Bandcamp changed something: this can't be read right now"
    else -> null
}

/** How long a load runs before its line says the connection is slow. */
private const val SLOW_MS = 5_000L

/** The line at the top of a list for a failure, a pause or a changed answer; the last data stays below it (AC-34). */
@Composable
fun StatusLine(status: Status, onRetry: () -> Unit, failed: String = "Couldn't refresh") {
    // A load still going after a few seconds says why (the subway, 2026-12-13).
    var slow by remember(status) { mutableStateOf(false) }
    if (status == Status.Loading) LaunchedEffect(Unit) { delay(SLOW_MS); slow = true }
    val text = (if (slow) "Still loading. The connection is slow." else statusText(status, failed)) ?: return
    Row(Modifier.fillMaxWidth().padding(horizontal = sz("screenPad"), vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = t("secondary"), color = Tide.textMuted, modifier = Modifier.weight(1f))
        if (status == Status.Failed || status is Status.NoConnection) Text("Retry", style = t("secondary"), color = Tide.accent,
            modifier = Modifier.defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onRetry).padding(horizontal = 8.dp).semantics { role = Role.Button })
    }
}

/** Loading and empty: one sentence, and the one action that fixes it when there is one. */
@Composable
fun Placeholder(text: String, action: String? = null, onAction: () -> Unit = {}) {
    Column(Modifier.fillMaxWidth().padding(sz("screenPad")), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text, style = t("body"), color = Tide.textMuted)
        if (action != null) Text(action, style = t("body"), color = Tide.accent,
            modifier = Modifier.padding(top = 8.dp).defaultMinSize(minHeight = sz("minTouch")).clickable(role = Role.Button, onClick = onAction).padding(8.dp))
    }
}

/**
 * A name that opens its page (the person, 2026-11-03): drawn as the plain text it was, so rows keep their height; Compose
 * widens a small target's touch area to 48 dp around it, which the access check measures.
 */
@Composable
fun NameLink(text: String, style: androidx.compose.ui.text.TextStyle, color: Color, onClick: () -> Unit, modifier: Modifier = Modifier, maxLines: Int = 1) =
    Text(text, style = style, color = color, maxLines = maxLines, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
        modifier = modifier.clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = onClick))

/** A thing built once and released on leaving the screen. */
@Composable
fun <T : Any> rememberHeld(build: suspend () -> T, release: (T) -> Unit): androidx.compose.runtime.State<T?> =
    androidx.compose.runtime.produceState<T?>(null) { val held = build(); value = held; awaitDispose { release(held) } }

/** A message with an action stays until pressed by default; an error here leaves by itself after five seconds (the person, 2026-11-03). */
suspend fun androidx.compose.material3.SnackbarHostState.brief(message: String, action: String? = null): androidx.compose.material3.SnackbarResult =
    kotlinx.coroutines.withTimeoutOrNull(5_000) { showSnackbar(message, action, duration = androidx.compose.material3.SnackbarDuration.Indefinite) }
        ?: androidx.compose.material3.SnackbarResult.Dismissed

/** The app's messages: a tap anywhere on one hides it. */
@Composable
fun Notices(host: androidx.compose.material3.SnackbarHostState, modifier: Modifier = Modifier) = androidx.compose.material3.SnackbarHost(host, modifier) { data ->
    androidx.compose.material3.Snackbar(data, Modifier.clickable(onClickLabel = "Dismiss") { data.dismiss() })
}

/** The row of what is playing: a wash across it, and "Playing" for TalkBack, so it stands out in any list. */
fun Modifier.playingRow(on: Boolean): Modifier = if (!on) this else background(Tide.playingRow).semantics { stateDescription = "Playing" }

/**
 * Spec 020 AC-22: a release's row offers More like this on a long press, and Share where the row has no share icon (2026-12-05),
 * in the row's menu (the app's own menu, as a playlist's long press opens). [row] is handed the long press to put on its own click
 * with [press]; with neither entry it is handed none, and the row is as it was.
 */
@Composable
internal fun Likeable(title: String, onLike: (() -> Unit)?, onShare: (() -> Unit)? = null, row: @Composable (long: (() -> Unit)?) -> Unit) {
    if (onLike == null && onShare == null) { row(null); return }
    var menu by remember { mutableStateOf(false) }
    Box {
        row { menu = true }
        androidx.compose.material3.DropdownMenu(menu, { menu = false }) {
            if (onLike != null) MoreLikeItem("More like this", title) { menu = false; onLike() }
            if (onShare != null) androidx.compose.material3.DropdownMenuItem({ Text("Share", style = t("body")) }, { menu = false; onShare() },
                Modifier.semantics { contentDescription = "Share $title" },
                leadingIcon = { Icon(painterResource(R.drawable.ic_share), null, tint = Tide.text) })
        }
    }
}

/** More like this as a menu entry, with its icon, 48 dp tall and spoken "<label>, <title>". */
@Composable
internal fun MoreLikeItem(label: String, title: String, onClick: () -> Unit) =
    androidx.compose.material3.DropdownMenuItem({ Text(label, style = t("body")) }, onClick, Modifier.semantics { contentDescription = "$label, $title" },
        leadingIcon = { Icon(painterResource(R.drawable.ic_more_like), null, tint = Tide.text) })

/** More like this as an icon, in a row and beside a page's filled Play (2026-12-05: the icon replaced the "Like this" pill). */
@Composable
internal fun MoreLikeIcon(name: String, onLike: () -> Unit) = IconAction(R.drawable.ic_more_like, "More like this, $name", onLike)

/** A row's own press, with the long press [Likeable] hands it when there is one. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
internal fun Modifier.press(title: String, long: (() -> Unit)?, enabled: Boolean = true, onClick: () -> Unit): Modifier =
    combinedClickable(enabled = enabled, role = Role.Button, onLongClickLabel = long?.let { "see more for $title" }, onLongClick = long, onClick = onClick)

@Composable
fun WithShare(name: String, onShare: () -> Unit, heart: @Composable () -> Unit) = androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
    heart()
    IconAction(R.drawable.ic_share, "Share $name", onShare)
}
