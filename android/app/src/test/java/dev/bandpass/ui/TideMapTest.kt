package dev.bandpass.ui

import dev.bandpass.ui.theme.Lines
import dev.bandpass.ui.theme.ThreeBody
import dev.bandpass.ui.theme.TideMap
import dev.bandpass.ui.theme.contours
import dev.bandpass.ui.theme.lensFactor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToLong
import kotlin.math.sqrt

/** The background's moving map (design/android/tide/README.md, Background): its contours, its bodies, its lens, and what a frame costs. */
class TideMapTest {
    @Test fun aRoundHillsContoursAreClosedCirclesAtTheirLevel() {
        val step = 5f; val n = 61; val o = -150f; val r = 40f
        val f = FloatArray(n * n) { val x = o + (it % n) * step; val y = o + (it / n) * step; 1f / (1f + (x * x + y * y) / (r * r)) }
        val lines = Lines(); val index = Lines()
        contours(f, n, n, o, o, step, floatArrayOf(0.2f, 0.5f), 2, lines, index)
        for ((ls, level) in listOf(index to 0.2f, lines to 0.5f)) {
            val want = r * sqrt(1 / level - 1)
            assertTrue("a circle of radius $want needs segments, got ${ls.n / 4}", ls.n / 4 > (2 * Math.PI * want / step).toInt())
            val ends = HashMap<Pair<Long, Long>, Int>()
            for (i in 0 until ls.n step 2) {
                val x = ls.a[i]; val y = ls.a[i + 1]
                assertEquals("on the level $level", want, hypot(x, y), 0.03f * want)
                ends.merge((x * 1000).roundToLong() to (y * 1000).roundToLong(), 1, Int::plus)
            }
            assertTrue("every end is shared by two segments (closed)", ends.values.all { it == 2 })
        }
    }

    @Test fun theBodiesMoveKeepTheirCentreAndStayNear() {
        val b = ThreeBody(29)
        val start = b.x.copyOf()
        var far = 0.0
        repeat(2000) { b.advance(0.05); for (i in 0..2) far = maxOf(far, hypot(b.x[i], b.y[i])) }
        assertTrue("moved", (0..2).any { abs(b.x[it] - start[it]) > 0.1 })
        assertTrue("stayed within reach, went to $far", far < 6)
        val (cx, cy) = b.centre()
        assertEquals(0.0, cx, 1e-6); assertEquals(0.0, cy, 1e-6)
    }

    @Test fun theLensPutsAPointWhereItsReadComesFrom() {
        for (k in floatArrayOf(0.2f, 0.34f)) for (z in floatArrayOf(0.965f, 1.035f)) for (s in floatArrayOf(0.05f, 0.4f, 0.9f, 1.2f)) {
            val rho = s * lensFactor(s * s, k, z)
            assertEquals("k $k z $z s $s", z * s, rho * (1 + k * rho * rho), 1e-3f)
        }
    }

    /** The CPU half of a frame at a phone's size; the GPU half is read on the phone (dumpsys gfxinfo). */
    @Test fun aFramesCpuWorkIsSmall() {
        val map = TideMap()
        repeat(60) { map.frame(1080f, 2400f, player = false, seconds = it / 24.0) }
        val frames = 240
        val start = System.nanoTime()
        repeat(frames) { map.frame(1080f, 2400f, player = it % 2 == 0, seconds = 3 + it / 24.0) }
        val ms = (System.nanoTime() - start) / 1e6 / frames
        val segs = map.lines.n / 4 + map.index.n / 4
        println("TideMap.frame: %.2f ms a frame on this JVM, %d segments".format(ms, segs))
        assertTrue("segments drawn: $segs", segs > 200)
        // shortcut: a generous bound on the Mac's JVM; the phone's own number comes from the live check.
        assertTrue("%.2f ms a frame".format(ms), ms < 6)
    }
}
