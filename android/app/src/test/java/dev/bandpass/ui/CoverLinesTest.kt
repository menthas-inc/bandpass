package dev.bandpass.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.colorspace.ColorSpaces
import dev.bandpass.ui.theme.Tide
import dev.bandpass.ui.theme.coverLines
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot

/** The map's line colours taken from the playing cover (design/android/tide/README.md, Background). */
class CoverLinesTest {
    private fun rgb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
    private fun lab(c: Color) = c.convert(ColorSpaces.Oklab).let { floatArrayOf(it.red, it.green, it.blue) }
    private fun lab(argb: Int) = lab(Color(argb))
    private fun hue(l: FloatArray) = (Math.toDegrees(atan2(l[2], l[1]).toDouble()) + 360) % 360
    private fun apart(a: Double, b: Double) = abs(((a - b) % 360 + 540) % 360 - 180)
    private fun cover(vararg parts: Pair<Int, Int>) = parts.flatMap { (argb, n) -> List(n) { argb } }.toIntArray()

    @Test fun aGreyCoverOrNothingKeepsTheGraphite() {
        assertEquals(Tide.mapLines, coverLines(IntArray(48 * 48) { rgb(it % 256, it % 256, it % 256) }))
        // A spot of colour under a tenth of the cover is not enough.
        assertEquals(Tide.mapLines, coverLines(cover(rgb(128, 128, 128) to 95, rgb(220, 40, 40) to 5)))
        assertEquals(Tide.mapLines, coverLines(IntArray(0)))
    }

    @Test fun eachLineKeepsItsGraphiteLightnessAndTakesTheCoversHue() {
        val orange = rgb(224, 122, 46)
        val lines = coverLines(cover(orange to 70, rgb(16, 16, 16) to 30))
        assertEquals(3, lines.size)
        lines.forEachIndexed { i, c ->
            val got = lab(c); val graphite = lab(Tide.mapLines[i])
            assertEquals("line $i keeps graphite's lightness", graphite[0], got[0], 0.01f)
            assertTrue("line $i within 20° of the cover's hue", apart(hue(got), hue(lab(orange))) < 20)
            val chroma = hypot(got[1], got[2])
            assertTrue("line $i is coloured, at most the cap: $chroma", chroma > 0.05f && chroma <= 0.091f)
        }
        assertTrue("the middle line is the cover's hue", apart(hue(lab(lines[1])), hue(lab(orange))) < 3)
    }

    @Test fun theMostCommonHueWinsOverTheMostVivid() {
        val green = rgb(70, 150, 90) // graphite is bluish, so a blue here would pass on graphite alone
        val lines = coverLines(cover(green to 60, rgb(250, 20, 30) to 25, rgb(10, 10, 10) to 15))
        assertTrue(apart(hue(lab(lines[1])), hue(lab(green))) < 3)
    }
}
