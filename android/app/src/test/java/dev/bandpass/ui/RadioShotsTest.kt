package dev.bandpass.ui

import android.graphics.Bitmap
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import dev.bandpass.data.RecRow
import dev.bandpass.feed.MyScene
import dev.bandpass.feed.RecCounts
import dev.bandpass.feed.RecEntry
import dev.bandpass.feed.RecSelection
import dev.bandpass.feed.RecStanding
import dev.bandpass.feed.RecView
import dev.bandpass.feed.SceneEntry
import dev.bandpass.feed.Scenes
import dev.bandpass.ui.theme.Tide
import dev.bandpass.ui.theme.TideTheme
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Spec 032: screenshots of the radio surfaces from the real scene names, for a look. Runs only where the research files are. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w411dp-h914dp-xxhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RadioShotsTest {
    @get:Rule val compose = createComposeRule()
    private val sets = File(System.getProperty("user.dir"), "../../ml/research/scenes2/review/sets")
    private val out = File(System.getProperty("user.dir"), "build/radio-shots").apply { mkdirs() }

    private fun names(): JsonObject = Json.parseToJsonElement(File(sets, "atlas-ee592b54f0f0.names.json").readText()).jsonObject
    private fun review(): JsonObject = Json.parseToJsonElement(File(sets, "both-b50-1000-linkage-c20-s100-share30.json").readText()).jsonObject
    /** The server's own sort, as GET /scenes/names sends it: id to kind, subgroup. */
    private val sorted by lazy { Json.parseToJsonElement(File(System.getProperty("user.dir"), "../../server/scene-kinds.json").readText()).jsonObject
        .flatMap { (k, of) -> of.jsonObject.keys.map { it.toLong() to dev.bandpass.feed.Kinds.place(k.substringBefore('/'), k.substringAfter('/')) } }.toMap() }
    private fun index() = names().mapNotNull { (id, v) ->
        val o = v.jsonObject; val name = o["name"]?.jsonPrimitive?.content ?: return@mapNotNull null
        val flags = o["flags"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
        if ("not-a-scene" in flags) return@mapNotNull null
        SceneEntry(id.toLong(), name, o["sentence"]?.jsonPrimitive?.content.orEmpty(), o["aliases"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(),
            if ("blob" in flags || "catchall" in flags) 1 else 0, o["albums"]?.jsonPrimitive?.int?.toLong() ?: 0,
            sorted[id.toLong()] ?: dev.bandpass.feed.Kinds.place("", ""), mixed = "catchall" in flags)
    }
    private fun mine(index: List<SceneEntry>): List<MyScene> {
        val byId = index.associateBy { it.id }
        return review()["nodes"]!!.jsonArray.map { it.jsonObject }.filter { it["ask"]?.jsonPrimitive?.content == "recognise" }.mapNotNull { n ->
            val id = n["id"]!!.jsonPrimitive.content.removePrefix("r").toLong()
            byId[id]?.let { MyScene(id, it.name, n["mine"]!!.jsonPrimitive.int) }
        }
    }

    private val shown = androidx.compose.runtime.mutableStateOf<(@Composable () -> Unit)?>(null)
    private var set = false
    private fun shoot(name: String, content: @Composable () -> Unit) {
        shown.value = content
        if (!set) { set = true; compose.setContent { TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) { shown.value?.invoke() } } } }
        compose.waitForIdle()
        File(out, "$name.png").outputStream().use { compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun ready() = assumeTrue(File(sets, "atlas-ee592b54f0f0.names.json").exists())

    @Test fun home() { ready()
        shoot("1-home") { HomeScreen(HomeState("Updated 12 min ago", 214, listOf(null, null, null), owned = 1204, wished = 318, following = 87, playlists = 12,
            forYou = ForYouCard(null, "41 unheard", listOf(null, null, null), true), fans = FansCard("12 to go"), radio = true), onFeed = {}, onPlayFeed = {}, onAdmin = {}) }
    }

    // The radio card as chosen (2026-12-07): accent contours in the art's box.
    @Test fun radioCard() {
        shoot("11-radio-card") { HomeScreen(HomeState("Updated 12 min ago", 214, listOf(null, null, null), owned = 1204, wished = 318, following = 87, playlists = 12,
            forYou = ForYouCard(null, "41 unheard", listOf(null, null, null), true), fans = FansCard("12 to go"), radio = true), onFeed = {}, onPlayFeed = {}, onAdmin = {}) }
    }

    private val press = RadioPress({}, {})
    private fun page(idx: List<SceneEntry>, mine: List<MyScene>): RadioPage {
        val plays = mine.take(5).mapIndexed { i, m -> dev.bandpass.data.ScenePlay(m.id, 41 - i * 8, 1) }
        val new = dev.bandpass.feed.Kinds.discover(idx, mine, emptySet(), kotlin.random.Random(4))
        return RadioPage(Scenes.search(idx, mine, ""), Scenes.usual(idx, mine, plays), new.map { id -> idx.first { it.id == id }.hit(null) }, dev.bandpass.feed.Kinds.GROUPS.map { it to dev.bandpass.feed.Kinds.rows(idx, mine, it) })
    }
    /** Covers are drawn off the main thread: wait for them before the picture. */
    private fun settle() { repeat(40) { Thread.sleep(50); compose.waitForIdle() } }
    private fun shootCovers(name: String, content: @Composable () -> Unit) { shown.value = content
        if (!set) { set = true; compose.setContent { TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) { shown.value?.invoke() } } } }
        settle(); shoot(name, content) }

    /** 034: the whole landing in one tall picture, then each page of the tree. */
    @Test @Config(qualifiers = "w411dp-h1650dp-xxhdpi") fun radioPage() { ready()
        val idx = index(); val mine = mine(idx); val p = page(idx, mine)
        shootCovers("2-radio") { RadioScreen(RadioState("", emptyList(), null, failed = false, enabled = true, air = OnAir.of(null, mine[0].id, idx, mine), page = p), press, {}, {}, {}) }
    }
    @Test @Config(qualifiers = "w411dp-h1180dp-xxhdpi") fun radioTree() { ready()
        val idx = index(); val mine = mine(idx)
        shootCovers("2-your-radios") { YourRadiosScreen(Scenes.search(idx, mine, ""), OnAir(playing = mine[1].id), press) {} }
        val house = dev.bandpass.feed.Kinds.ALL.first()
        shootCovers("2-house") { KindScreen(house, idx, mine, OnAir.of(null, mine.first { m -> idx.any { it.id == m.id && it.place.kind == house } }.id, idx, mine), press, {}, {}) }
        shootCovers("2-dance") { GroupScreen("Dance", idx, mine, OnAir.of(null, mine[0].id, idx, mine), press, {}, {}) }
    }

    @Test fun radioSearch() { ready()
        val idx = index(); val mine = mine(idx)
        for ((file, q) in listOf("3-radio-detroit-house-groove" to "detroit house groove", "4-radio-groo-detr-hou" to "groo detr hou", "5-radio-dub-techno" to "dub techno"))
            shootCovers(file) { RadioScreen(RadioState(q, Scenes.search(idx, mine, q), Scenes.line(true, mine, q, 1), failed = false, enabled = true), press, {}, {}, {}) }
    }

    @Test fun radioStates() { ready()
        shoot("6-radio-no-atlas-yet") { RadioScreen(RadioState("", emptyList(), Scenes.line(false, null, "", 0), failed = false, enabled = false), press, {}, {}, {}) }
        val idx = index(); val mine = mine(idx)
        shoot("7-radio-nothing-matches") { RadioScreen(RadioState("zydeco polka", Scenes.search(idx, mine, "zydeco polka"), null, failed = false, enabled = true, nothing = true), press, {}, {}, {}) }
    }

    @Test fun sceneList() { ready()
        val idx = index(); val node = review()["nodes"]!!.jsonArray.first().jsonObject
        val id = node["id"]!!.jsonPrimitive.content.removePrefix("r").toLong(); val e = idx.first { it.id == id }
        val rows = node["items"]!!.jsonArray.mapIndexed { i, x -> val o = x.jsonObject
            RecRow(i + 1, o["key"]!!.jsonPrimitive.content.drop(1).toLong(), 1, o["title"]!!.jsonPrimitive.content, o["artist"]!!.jsonPrimitive.content,
                o["art"]?.jsonPrimitive?.content?.toLongOrNull() ?: 0, o["lead"]?.jsonPrimitive?.content?.toLongOrNull() ?: 1, "", false) }
        val view = RecView(rows.map { RecEntry(it, false) }, rows.size, rows.size, RecCounts(rows.size, 0, 0))
        shootCovers("8-scene-list") { RecList(RecsState(e.name, RecStanding(null, list = true), view, RecSelection(), key = "scene/$id"), heart = {}, playing = null, starting = null,
            onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null, head = { RadioHead(e.hit(MyScene(id, e.name, 27)), OnAir(playing = id), it, {}, {}) }) }
    }

    @Test fun sceneOrderSheet() { ready()
        val idx = index(); val node = review()["nodes"]!!.jsonArray.first().jsonObject
        val id = node["id"]!!.jsonPrimitive.content.removePrefix("r").toLong(); val e = idx.first { it.id == id }
        val rows = node["items"]!!.jsonArray.mapIndexed { i, x -> val o = x.jsonObject
            RecRow(i + 1, o["key"]!!.jsonPrimitive.content.drop(1).toLong(), 1, o["title"]!!.jsonPrimitive.content, o["artist"]!!.jsonPrimitive.content, 0, 1, "", false) }
        val view = RecView(rows.map { RecEntry(it, false) }, rows.size, rows.size, RecCounts(rows.size, 0, 0))
        compose.setContent { TideTheme { Box(Modifier.fillMaxSize().background(Tide.baseMid)) {
            RecList(RecsState(e.name, RecStanding(e.sentence, list = true), view, RecSelection(), key = "scene/$id", choices = dev.bandpass.feed.SceneOrder.entries.map { it.label }, chosen = 1), heart = {}, playing = null, starting = null,
                onBack = {}, onRetry = {}, onSelect = {}, onOpen = {}, onPlay = {}, onQueue = {}, onMarkHeard = {}, onHide = null) } } }
        compose.onNodeWithContentDescription("Filters").performClick(); compose.waitForIdle()
        File(out, "9-scene-order-sheet.png").outputStream().use { compose.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test fun ownedGrid() { ready()
        fun cell(i: Long, title: String, kind: String) = dev.bandpass.data.CollectionRow(list = "owned", key = "a$i", type = "a", itemId = i, bandId = 7, albumId = 0, artId = 0, featuredTrackId = 11,
            title = title, artist = "Some band", supporters = 3, purchasable = true, preorder = false, trackCount = 9, price = 9.0, currency = "USD", added = 0, position = i, fetchedAt = 0, kind = kind)
        val r = dev.bandpass.feed.ListRanking.rank(listOf(cell(1, "Dazwischen", "Track"), cell(2, "Free your mind", "Track"), cell(3, "Hypnotic rythms", "Album"), cell(4, "Under the lily pads", "Track")), dev.bandpass.feed.ListSelection(), dev.bandpass.feed.Known())
        shoot("10-owned-grid") { CollectionScreen(CollectionState(CollectionTab.Owned, r.items, held = 4, total = 4, counts = r.counts, selection = dev.bandpass.feed.ListSelection(), status = Status.Ready), heart = {}, playing = "a3", starting = null,
            onBack = {}, onTab = {}, onSelect = {}, onStop = {}, onReadNext = {}, onRetry = {}, onOpen = {}, onPlay = {}) }
    }
}
