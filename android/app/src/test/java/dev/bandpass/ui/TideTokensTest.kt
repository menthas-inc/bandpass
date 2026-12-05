package dev.bandpass.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.test.core.app.ApplicationProvider
import dev.bandpass.ui.theme.Tide
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import java.io.File

/** Tide.kt is a transcription of the design's tokens.json; this keeps the two from drifting (BP-9). */
@RunWith(RobolectricTestRunner::class)
class TideTokensTest {
    private val tide = File("../../design/android/tide")
    private val tokens = Json.parseToJsonElement(File(tide, "tokens.json").readText()).jsonObject
    private fun obj(vararg path: String): JsonObject = path.fold(tokens) { o, k -> o[k]!!.jsonObject }

    private fun parse(css: String): Int {
        css.trim().let { s ->
            if (s.startsWith("#")) return (0xFF000000 or s.drop(1).toLong(16)).toInt()
            val (r, g, b, a) = s.substringAfter("(").substringBefore(")").split(",").map { it.trim().toDouble() }
            return Color(r.toInt(), g.toInt(), b.toInt(), (a * 255).toInt()).toArgb()
        }
    }

    @Test fun colours() {
        val c = obj("color")
        val expected = mapOf(
            "text" to Tide.text, "textMuted" to Tide.textMuted, "textDisabled" to Tide.textDisabled,
            "accent" to Tide.accent, "onAccent" to Tide.onAccent, "accentTint" to Tide.accentTint,
            "surface1" to Tide.surface1, "surface2" to Tide.surface2, "surfaceSelected" to Tide.surfaceSelected,
            "outline" to Tide.outline, "miniPlayer" to Tide.miniPlayer, "scrim" to Tide.scrim,
        )
        for ((k, v) in expected) assertEquals(k, parse(c[k]!!.jsonPrimitive.content), v.toArgb())
        val nested = mapOf(
            listOf("base", "top") to Tide.baseTop, listOf("base", "mid") to Tide.baseMid, listOf("base", "bottom") to Tide.baseBottom,
            listOf("map", "base") to Tide.mapBase,
            listOf("sheet", "top") to Tide.sheetTop, listOf("sheet", "bottom") to Tide.sheetBottom, listOf("sheet", "flat") to Tide.sheetFlat,
        )
        for ((k, v) in nested) assertEquals(k.joinToString("."), parse(c[k[0]]!!.jsonObject[k[1]]!!.jsonPrimitive.content), v.toArgb())
        val lines = c["map"]!!.jsonObject["lines"]!!.jsonArray.map { parse(it.jsonPrimitive.content) }
        assertEquals("map.lines", lines, Tide.mapLines.map { it.toArgb() })
    }

    @Test fun sizesAndRadii() {
        for ((k, v) in obj("size")) assertEquals("size.$k", v.jsonPrimitive.double.toFloat(), (Tide.size[k] ?: error("no size.$k")).value)
        for ((k, v) in obj("radius")) assertEquals("radius.$k", v.jsonPrimitive.double.toFloat(), (Tide.radius[k] ?: error("no radius.$k")).value)
    }

    @Test fun type() {
        for ((k, v) in obj("type")) {
            if (k == "family" || k == "weights") continue
            val style = Tide.type[k] ?: error("no type.$k")
            assertEquals("type.$k size", v.jsonObject["size"]!!.jsonPrimitive.double.toFloat(), style.fontSize.value)
            v.jsonObject["weight"]?.let { assertEquals("type.$k weight", it.jsonPrimitive.int, style.fontWeight!!.weight) }
        }
    }

    @Test fun everyIconIsADrawable() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val res = context.resources
        File(tide, "icons").listFiles()!!.filter { it.extension == "svg" }.forEach {
            val name = "ic_" + it.nameWithoutExtension.replace('-', '_')
            assertTrue("missing drawable $name", res.getIdentifier(name, "drawable", context.packageName) != 0)
        }
    }
}

