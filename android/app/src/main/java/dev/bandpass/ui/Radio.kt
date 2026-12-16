package dev.bandpass.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.bandpass.R
import dev.bandpass.feed.Kind
import dev.bandpass.feed.KindRow
import dev.bandpass.feed.Kinds
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.Place
import dev.bandpass.feed.SceneEntry
import dev.bandpass.feed.SceneHit
import dev.bandpass.feed.Scenes
import dev.bandpass.ui.theme.Tide

/** The radio being asked for and the one on the player, for every page that draws radios. */
data class OnAir(val starting: Long? = null, val playing: Long? = null,
    /** 034 AC-8: where the one on the player sits in the tree, null for a catch-all, and whether it is the fan's own: every level over it shows a wave. */
    val place: Place? = null, val own: Boolean = false) {
    fun within(kind: Kind) = place?.kind == kind
    fun within(kind: Kind, sub: String) = within(kind) && place?.sub == sub
    companion object {
        fun of(starting: Long?, playing: Long?, index: List<SceneEntry>, mine: List<MyScene>) =
            OnAir(starting, playing, playing?.let { id -> index.firstOrNull { it.id == id } }?.takeUnless { it.mixed }?.place, playing != null && mine.any { it.id == playing })
    }
}
/** What a press on a radio does, the same on every page: open its list, or play it. */
class RadioPress(val open: (SceneHit) -> Unit, val play: (SceneHit) -> Unit)

/** Spec 034: Radio's landing, everything on it worked out on the phone. [own]: the fan's, most of their albums first. */
data class RadioPage(val own: List<SceneHit> = emptyList(), val usual: List<Pair<SceneHit, Int>> = emptyList(), val discover: List<SceneHit> = emptyList(), val groups: List<Pair<String, List<KindRow>>> = emptyList())

/**
 * The Radio screen as drawn. [line]: the state's one line (032 AC-9); [failed]: the radios could not be loaded, with Retry.
 * With words typed, [hits] take the page's place; [nothing]: they match no radio.
 */
data class RadioState(
    val text: String, val hits: List<SceneHit>, val line: String?, val failed: Boolean, val enabled: Boolean, val air: OnAir = OnAir(),
    val nothing: Boolean = false, val page: RadioPage = RadioPage(),
)

/**
 * Spec 034: the search, the fan's own radios behind one card, the ones they start most, three to discover, and the sixteen
 * kinds in their two groups. The covers are worked out on the phone ([RadioCover]).
 */
@Composable
fun RadioScreen(s: RadioState, press: RadioPress, onBack: () -> Unit, onType: (String) -> Unit, onRetry: () -> Unit, onYours: () -> Unit = {}, onOthers: () -> Unit = {}, onKind: (Kind) -> Unit = {}, onGroup: (String) -> Unit = {},
    /** Spec 037: the guest app: the mark and Log in take the Back's place. */
    onLogIn: (() -> Unit)? = null) {
    val typed = Scenes.words(s.text).isNotEmpty()
    BackHandler(typed) { onType("") }
    // Two places: the page's own is still there when the search is cleared.
    val page = rememberLazyListState(); val found = rememberLazyListState()
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), if (typed) found else page, bottomRoom()) {
        item(key = "top") {
            if (onLogIn == null) TopRow(onBack) else GuestTop(onLogIn)
            Text("Radio", style = t("screenTitle"), modifier = pad.semantics { heading() })
            SearchField(s.text, "Find a radio", s.enabled, onType = onType)
            if (s.failed) StatusLine(Status.Failed, onRetry, failed = if (s.page.groups.isEmpty()) dev.bandpass.Net.away(Scenes.AWAY) else Scenes.OWN_AWAY)
            s.line?.takeUnless { s.failed }?.let { Text(it, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite }) }
        }
        if (typed) { found(s.text, s.hits, s.nothing, s.air, press) { onType("") }; return@LazyColumn }
        val p = s.page
        if (p.own.isNotEmpty()) item(key = "yours") { YoursCard(p.own, s.air.own, onYours) }
        if (p.usual.isNotEmpty()) item(key = "usual") {
            Head("Your usual", Modifier.padding(top = 16.dp))
            LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(p.usual, key = { it.first.id }) { (h, n) -> RadioTile(h, if (n == 1) "1 play" else "$n plays", s.air, press, Modifier.width(136.dp)) }
            }
        }
        if (p.discover.isNotEmpty()) {
            item(key = "discover") { Head("Discover something new", Modifier.padding(top = 16.dp)) { IconAction(R.drawable.ic_shuffle, "Show others", onOthers) } }
            // One cover a screen travels: a radio started from here is in Your usual as well.
            items(p.discover, key = { "new ${it.id}" }) { h -> RadioRow(h, s.air, press, travels = p.usual.none { it.first.id == h.id }) }
        }
        for ((name, kinds) in p.groups) item(key = name) {
            HeadAll(name, kinds.sumOf { it.count }, Modifier.padding(top = 16.dp), s.air.place?.kind?.group == name) { onGroup(name) }
            Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 4.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                for (four in kinds.chunked(4)) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { for (k in four) KindTile(k.kind, Modifier.weight(1f), s.air.within(k.kind)) { onKind(k.kind) } }
            }
        }
    }
}

/** The fan's own radios, two a row, most of their albums first. */
@Composable
fun YourRadiosScreen(own: List<SceneHit>, air: OnAir, press: RadioPress, onBack: () -> Unit) {
    val room = bottomRoom()
    LazyVerticalGrid(
        GridCells.Fixed(2), Modifier.fillMaxSize().statusBarsPadding(),
        contentPadding = PaddingValues(20.dp, 0.dp, 20.dp, room.calculateBottomPadding()),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(22.dp),
    ) {
        item(key = "top", span = { GridItemSpan(maxLineSpan) }) {
            Column {
                Row(Modifier.offset(x = (-12).dp).padding(vertical = 8.dp)) { IconAction(R.drawable.ic_back, "Back", onBack) }
                Text("Your radios", style = t("screenTitle"), modifier = Modifier.semantics { heading() })
                Text("${own.size} from your collection, most of yours first", style = t("secondary"), color = Tide.textMuted, modifier = Modifier.padding(top = 8.dp))
            }
        }
        items(own, key = { it.id }) { h -> RadioTile(h, ofYours(h), air, press, Modifier.fillMaxWidth(), large = true) }
    }
}

/** Every radio of one [kind]: the fan's own first, then its subgroups; a chip or a subgroup's count narrows the page to it (AC-6: Back widens it again, where it was). [first]: the subgroup it was opened at, from a radio in it. */
@Composable
fun KindScreen(kind: Kind, index: List<SceneEntry>, mine: List<MyScene>, air: OnAir, press: RadioPress, onBack: () -> Unit, onGroup: () -> Unit, first: String? = null) {
    var sub by rememberSaveable { mutableStateOf(first) }
    val view = remember(index, mine, sub) { Kinds.page(index, mine, kind, sub) }
    val whole = rememberLazyListState()
    val narrowed = key(sub) { rememberLazyListState() }
    val chips = rememberLazyListState()
    // The chip that is on stays on screen, with the one before it, however the page came to it.
    LaunchedEffect(sub) {
        val at = if (sub == null) 0 else if (sub == Kinds.YOURS) 1 else view.subs.indexOfFirst { it.first == sub } + if (view.own > 0) 2 else 1
        val shown = chips.layoutInfo.visibleItemsInfo.firstOrNull { it.index == at }
        if (shown == null || shown.offset < 0 || shown.offset + shown.size > chips.layoutInfo.viewportEndOffset) chips.animateScrollToItem((at - 1).coerceAtLeast(0))
    }
    BackHandler(sub != null && sub != first) { sub = null }
    Searchable("Find in ${kind.name}", remember(index) { index.filter { it.place.kind == kind } }, mine, air, press, if (sub == null) whole else narrowed, onBack, top = {
        Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            KindCover(kind, "artAlbum", Modifier.width(88.dp))
            Column(Modifier.padding(start = 16.dp)) {
                NameLink(kind.group, t("secondary"), Tide.textMuted, onGroup)
                Text(kind.name, style = t("screenTitle"), modifier = Modifier.padding(top = 2.dp).semantics { heading() })
                Text(radios(view.count), style = t("time"), color = Tide.textMuted, modifier = Modifier.padding(top = 6.dp))
            }
        }
        LazyRow(Modifier.padding(top = 12.dp), chips, contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Chip("All", view.count, sub == null) { sub = null } }
            if (view.own > 0) item { Chip(Kinds.YOURS, view.own, sub == Kinds.YOURS, air.own && air.within(kind)) { sub = Kinds.YOURS } }
            items(view.subs, key = { it.first }) { (name, n) -> Chip(name, n, sub == name, air.within(kind, name)) { sub = name } }
        }
    }) {
        if (view.yours.isNotEmpty()) item(key = "yours") { if (sub == null && view.own > view.yours.size) HeadAll(Kinds.YOURS, view.own, Modifier.padding(top = 8.dp), air.own && air.within(kind)) { sub = Kinds.YOURS } else Head(Kinds.YOURS, Modifier.padding(top = 8.dp)) }
        items(view.yours, key = { it.id }) { h -> RadioRow(h, air, press) }
        for (v in view.sections) {
            item(key = "sub ${v.name}") { if (sub == null) HeadAll(v.name, v.count, Modifier.padding(top = 8.dp), air.within(kind, v.name)) { sub = v.name } else Head(v.name, Modifier.padding(top = 8.dp)) }
            items(v.hits, key = { it.id }) { h -> RadioRow(h, air, press) }
        }
    }
}

/** Dance or Listening: its eight kinds, a rail each. */
@Composable
fun GroupScreen(group: String, index: List<SceneEntry>, mine: List<MyScene>, air: OnAir, press: RadioPress, onBack: () -> Unit, onKind: (Kind) -> Unit) {
    val rows = remember(index, mine) { Kinds.rows(index, mine, group) }
    Searchable("Find in $group", remember(index) { index.filter { it.place.kind.group == group } }, mine, air, press, rememberLazyListState(), onBack, top = {
        Text(group, style = t("screenTitle"), modifier = pad.semantics { heading() })
        Text("${radios(rows.sumOf { it.count })} of ${rows.count { it.count > 0 }} kinds", style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 8.dp))
    }) {
        for (r in rows) if (r.count > 0) item(key = r.kind.name) {
            HeadAll(r.kind.name, r.count, Modifier.padding(top = 10.dp), air.within(r.kind)) { onKind(r.kind) }
            LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                items(r.hits, key = { it.id }) { h ->
                    val on = air.playing == h.id
                    Column(Modifier.width(108.dp).clickable(role = Role.Button, onClickLabel = "open ${h.name}") { press.open(h) }.semantics(mergeDescendants = true) { if (on) stateDescription = "Playing" }) {
                        RadioCover(h.id, h.place, "artRow", Modifier.fillMaxWidth(), large = true)
                        Text(h.name, style = t("caption"), color = if (on) Tide.accent else Tide.text, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
        }
    }
}

/** A page of the tree: its top, then its body, or what a search inside it finds. */
@Composable
private fun Searchable(hint: String, index: List<SceneEntry>, mine: List<MyScene>, air: OnAir, press: RadioPress, list: androidx.compose.foundation.lazy.LazyListState, onBack: () -> Unit, top: @Composable () -> Unit, body: LazyListScope.() -> Unit) {
    var text by rememberSaveable { mutableStateOf<String?>(null) }
    val q = text
    BackHandler(q != null) { text = null }
    val own = remember(index, mine) { index.mapTo(HashSet()) { it.id }.let { here -> mine.filter { it.id in here } } }
    val hits = remember(index, own, q) { if (q == null || Scenes.words(q).isEmpty()) emptyList() else Scenes.search(index, own, q) }
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), if (q == null) list else rememberLazyListState(), bottomRoom()) {
        item(key = "top") {
            TopRow({ if (q != null) text = null else onBack() }) { if (q == null) IconAction(R.drawable.ic_search, hint, { text = "" }) }
            if (q == null) top() else SearchField(q, hint, true, focused = true) { text = it }
        }
        if (q == null) body() else if (Scenes.words(q).isNotEmpty()) found(q, hits, hits.isEmpty(), air, press) { text = "" }
    }
}

private fun LazyListScope.found(text: String, hits: List<SceneHit>, nothing: Boolean, air: OnAir, press: RadioPress, onClear: () -> Unit) {
    if (nothing) { item(key = "nothing") { Box(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) { Placeholder("No radio matches “${text.trim()}”", "Clear the search", onClear) } }; return }
    val (mine, rest) = hits.partition { it.mine }
    if (mine.isNotEmpty()) item(key = "found mine") { Head("Your radios", Modifier.padding(top = 16.dp)) }
    items(mine, key = { it.id }) { h -> RadioRow(h, air, press) }
    if (rest.isNotEmpty()) item(key = "found rest") { Head(if (mine.isEmpty()) "Radios" else "More radios", Modifier.padding(top = 8.dp)) {
        // The list stops at fifty, so the number does too.
        val most = hits.size >= Scenes.MAX
        Text("${rest.size}${if (most) "+" else ""}", style = t("time"), color = Tide.textMuted, modifier = Modifier.padding(end = 12.dp)
            .semantics { contentDescription = if (most) "${rest.size} or more" else radios(rest.size); liveRegion = LiveRegionMode.Polite })
    } }
    items(rest, key = { it.id }) { h -> RadioRow(h, air, press) }
}

/** An open radio's head (the list screen's [RecList]): its cover, where it sits, its name, and Play for the whole of it. [focus] goes on the name. */
@Composable
internal fun RadioHead(h: SceneHit, air: OnAir, focus: Modifier, onKind: () -> Unit, onPlay: () -> Unit) = Column {
    val on = air.playing == h.id; val pause = on && LocalSounding.current
    Row(Modifier.padding(start = 20.dp, end = 20.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(contentAlignment = Alignment.BottomEnd) { RadioCover(h.id, h.place, "card", Modifier.width(116.dp), large = true); if (on) WaveOnCover(Modifier.padding(5.dp)) }
        Column(Modifier.padding(start = 16.dp)) {
            NameLink("${h.place.kind.name} · ${h.place.sub}", t("secondary"), Tide.textMuted, onKind, maxLines = 2)
            Text(h.name, style = t("sheetTitle"), modifier = Modifier.padding(top = 4.dp).semantics { heading(); if (on) stateDescription = "Playing" }.then(focus))
            if (h.mine) Text(ofYours(h), style = t("time"), color = Tide.textMuted, modifier = Modifier.padding(top = 6.dp))
        }
    }
    if (h.sentence.isNotEmpty()) Text(h.sentence, style = t("secondary"), color = Tide.textMuted, modifier = pad.padding(top = 14.dp))
    Row(pad.padding(top = 14.dp).fillMaxWidth().defaultMinSize(minHeight = 52.dp).clip(rad("pill")).background(Tide.accent)
        .clickable(role = Role.Button, onClick = onPlay).semantics(mergeDescendants = true) { if (air.starting == h.id) stateDescription = "Starting" },
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        if (air.starting == h.id && animationsOff()) Box(Modifier.size(22.dp).border(1.5.dp, Tide.onAccent, CircleShape))
        else if (air.starting == h.id) androidx.compose.material3.CircularProgressIndicator(color = Tide.onAccent, strokeWidth = 1.5.dp, modifier = Modifier.size(22.dp))
        else Icon(painterResource(if (pause) R.drawable.ic_pause else R.drawable.ic_play), null, tint = Tide.onAccent, modifier = Modifier.size(22.dp))
        Text(if (pause) "Pause" else "Play this radio", style = t("body").copy(fontWeight = FontWeight(500)), color = Tide.onAccent, modifier = Modifier.padding(start = 8.dp))
    }
}

// ---- the pieces ----

private fun radios(n: Int) = if (n == 1) "1 radio" else "%,d radios".format(n)
private fun ofYours(h: SceneHit) = if (h.count == 1) "1 of your albums" else "${h.count} of your albums"

/** Spec 037: the guest's top: the mark and the name, and Log in where Settings is in the full app. No Back: Back leaves the app. */
@Composable
private fun GuestTop(onLogIn: () -> Unit) = Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
    Icon(painterResource(R.drawable.ic_mark), null, tint = Tide.mark, modifier = Modifier.size(28.dp))
    Text("Bandpass", style = t("body").copy(fontSize = 22.sp, fontWeight = FontWeight(500)), modifier = Modifier.padding(start = 12.dp).weight(1f))
    // 44 dp drawn inside the 48 dp touch size.
    Box(Modifier.defaultMinSize(sz("minTouch"), sz("minTouch")).clickable(role = Role.Button, onClick = onLogIn), contentAlignment = Alignment.Center) {
        Row(Modifier.defaultMinSize(minHeight = 44.dp).clip(rad("pill")).background(Tide.accent.copy(alpha = 0.14f)).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_person), null, tint = Tide.accent, modifier = Modifier.size(22.dp))
            Text("Log in", style = t("body").copy(fontWeight = FontWeight(500)), color = Tide.accent, modifier = Modifier.padding(start = 8.dp))
        }
    }
}

@Composable
private fun TopRow(onBack: () -> Unit, end: @Composable () -> Unit = {}) = Row(Modifier.fillMaxWidth().padding(8.dp)) {
    IconAction(R.drawable.ic_back, "Back", onBack); Spacer(Modifier.weight(1f)); end()
}

@Composable
private fun SearchField(text: String, hint: String, enabled: Boolean, focused: Boolean = false, onType: (String) -> Unit) {
    val ink = if (enabled) Tide.textMuted else Tide.textDisabled
    val focus = remember { FocusRequester() }
    if (focused) LaunchedEffect(Unit) { focus.requestFocus() }
    Row(pad.padding(top = 14.dp).height(androidx.compose.foundation.layout.IntrinsicSize.Min).defaultMinSize(minHeight = sz("search")).clip(rad("pill")).background(Tide.surface1).padding(start = 18.dp, end = if (text.isEmpty()) 18.dp else 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(painterResource(R.drawable.ic_search), null, tint = ink)
        BasicTextField(text, onType, enabled = enabled, singleLine = true, textStyle = t("body").copy(color = Tide.text), cursorBrush = SolidColor(Tide.accent),
            modifier = Modifier.weight(1f).fillMaxHeight().padding(start = 12.dp).focusRequester(focus).semantics { if (text.isEmpty()) contentDescription = hint },   // a description would be read over what was typed
            decorationBox = { inner ->
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                    if (text.isEmpty()) Text(hint, style = t("body"), color = ink)
                    inner()
                }
            })
        if (text.isNotEmpty()) IconAction(R.drawable.ic_close, "Clear the search", { onType("") })
    }
}

@Composable
private fun Head(text: String, modifier: Modifier = Modifier, on: Boolean = false, end: @Composable () -> Unit = {}) =
    Row(modifier.fillMaxWidth().defaultMinSize(minHeight = sz("minTouch")).padding(start = 20.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
            Text(text, style = t("playerLinks").copy(fontWeight = FontWeight(500)), modifier = Modifier.weight(1f, fill = false).semantics { heading() })
            if (on) Wave(Modifier.padding(start = 10.dp))
        }
        end()
    }

/** A head that shows all there is under it: the whole row presses, not only its count. */
@Composable
private fun HeadAll(text: String, n: Int, modifier: Modifier = Modifier, on: Boolean = false, onClick: () -> Unit) =
    Head(text, modifier.clickable(role = Role.Button, onClick = onClick).semantics(mergeDescendants = true) { contentDescription = "All ${"%,d".format(n)} in $text"; if (on) stateDescription = "Playing" }, on) {
        Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("%,d".format(n), style = t("time"), color = Tide.textMuted)
            Icon(painterResource(R.drawable.ic_chevron), null, tint = Tide.textMuted, modifier = Modifier.size(20.dp))
        }
    }

@Composable
private fun YoursCard(own: List<SceneHit>, on: Boolean, onClick: () -> Unit) =
    Row(pad.padding(top = 14.dp).fillMaxWidth().clip(rad("card")).background(Tide.surface1).clickable(role = Role.Button, onClick = onClick).padding(start = 14.dp, end = 12.dp, top = 12.dp, bottom = 12.dp).semantics(mergeDescendants = true) { if (on) stateDescription = "Playing" },
        verticalAlignment = Alignment.CenterVertically) {
        // Each over the one before by 26 dp, a rim of the page between them.
        Row(horizontalArrangement = Arrangement.spacedBy((-26).dp)) { own.take(3).forEach { h ->
            RadioCover(h.id, h.place, "artSmall", Modifier.width(56.dp).border(2.dp, Tide.mapBase, rad("artSmall")), travels = false)
        } }
        Column(Modifier.weight(1f).padding(start = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) { Text("Your radios", style = t("rowTitle")); if (on) Wave(Modifier.padding(start = 10.dp)) }
            Text("${own.size} from your collection", style = t("caption"), color = Tide.textMuted, modifier = Modifier.padding(top = 2.dp))
        }
        Icon(painterResource(R.drawable.ic_chevron), null, tint = Tide.textMuted)
    }

/** The filled accent circle the list rows play with (ui/Feed.kt), Pause while this radio sounds. */
@Composable
private fun PlayDot(h: SceneHit, air: OnAir, press: RadioPress, modifier: Modifier = Modifier, dot: Dp = 44.dp) =
    Box(modifier.size(sz("minTouch")), contentAlignment = Alignment.Center) {
        Box(Modifier.size(dot).clip(CircleShape).background(Tide.accent))
        PlayButton(air.playing == h.id, air.starting == h.id, h.name, { press.play(h) }, size = dot / 2, tint = Tide.onAccent)
    }

@Composable
private fun RadioTile(h: SceneHit, line: String, air: OnAir, press: RadioPress, modifier: Modifier, large: Boolean = false) {
    val on = air.playing == h.id
    Box(modifier) {
        Column(Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "open ${h.name}") { press.open(h) }.semantics(mergeDescendants = true) { if (on) stateDescription = "Playing" }) {
            RadioCover(h.id, h.place, "artGrid", Modifier.fillMaxWidth(), large = true)
            Text(h.name, style = t("body"), color = if (on) Tide.accent else Tide.text, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
            Text(line, style = t("time"), color = Tide.textMuted, modifier = Modifier.padding(top = 3.dp))
        }
        if (on) WaveOnCover(Modifier.align(Alignment.TopStart).padding(5.dp))
        // In the cover's corner; the cover is as tall as it is wide.
        Box(Modifier.fillMaxWidth().aspectRatio(1f), contentAlignment = Alignment.BottomEnd) { PlayDot(h, air, press, Modifier.padding(4.dp), if (large) 44.dp else 40.dp) }
    }
}

@Composable
private fun RadioRow(h: SceneHit, air: OnAir, press: RadioPress, travels: Boolean = true) {
    val on = air.playing == h.id
    Row(Modifier.fillMaxWidth().playingRow(on).defaultMinSize(minHeight = sz("row")).clickable(role = Role.Button, onClickLabel = "open ${h.name}") { press.open(h) }.padding(start = 20.dp, end = 12.dp, top = 8.dp, bottom = 8.dp)
        .semantics(mergeDescendants = true) { if (on) stateDescription = "Playing"; if (h.mine) contentDescription = listOf(h.name, h.sentence, "your radio", ofYours(h)).filter { it.isNotEmpty() }.joinToString(", ") },
        verticalAlignment = Alignment.CenterVertically) {
        Box(contentAlignment = Alignment.BottomEnd) { RadioCover(h.id, h.place, "artRow", Modifier.width(68.dp), travels = travels); if (on) WaveOnCover() }
        Column(Modifier.weight(1f).padding(start = 14.dp, end = 4.dp)) {
            Text(h.name, style = t("rowTitle"), color = if (on) Tide.accent else Tide.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (h.sentence.isNotEmpty()) Text(h.sentence, style = t("caption"), color = Tide.textMuted, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp))
            if (h.mine) Text(ofYours(h), style = t("time"), color = Tide.textMuted, modifier = Modifier.padding(top = 3.dp))
        }
        PlayDot(h, air, press)
    }
}

/** The wave on a cover, in a dark circle so it reads on every hue. */
@Composable
private fun WaveOnCover(modifier: Modifier = Modifier) =
    Box(modifier.padding(5.dp).size(26.dp).clip(CircleShape).background(Tide.mapBase), contentAlignment = Alignment.Center) { Wave() }

@Composable
private fun KindTile(kind: Kind, modifier: Modifier, on: Boolean, onClick: () -> Unit) =
    Column(modifier.clickable(role = Role.Button, onClick = onClick).semantics(mergeDescendants = true) { if (on) stateDescription = "Playing" }) {
        Box(contentAlignment = Alignment.BottomEnd) {
            KindCover(kind, "artRow", Modifier.fillMaxWidth())
            if (on) WaveOnCover()
        }
        Text(kind.name, style = t("caption"), color = if (on) Tide.accent else Tide.text, modifier = Modifier.padding(top = 6.dp))
    }
