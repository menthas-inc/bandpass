package dev.bandpass.ui.theme

import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random

/** Line segments as x0 y0 x1 y1 in [a], [n] floats used; kept between frames so a frame allocates nothing. */
internal class Lines {
    var a = FloatArray(4096); private set
    var n = 0; private set
    fun clear() { n = 0 }
    fun add(x0: Float, y0: Float, x1: Float, y1: Float) {
        if (n + 4 > a.size) a = a.copyOf(a.size * 2)
        a[n++] = x0; a[n++] = y0; a[n++] = x1; a[n++] = y1
    }
    /** Make room for [size] floats and say they are used, for a caller that writes [a] itself. */
    fun fill(size: Int): FloatArray { if (size > a.size) a = FloatArray(size * 2); n = size; return a }
}

/** Three bodies under their own gravity and a weak pull to the centre, so none leaves; chaotic, so each seed moves its own way. */
internal class ThreeBody(seed: Int) {
    val x = DoubleArray(3); val y = DoubleArray(3)
    private val vx = DoubleArray(3); private val vy = DoubleArray(3)
    val m = DoubleArray(3)
    private val ax = DoubleArray(3); private val ay = DoubleArray(3)

    init {
        val r = Random(seed)
        for (i in 0..2) {
            val a = i * 2.094 + r.nextDouble() * 0.9; val d = 0.7 + r.nextDouble() * 0.6; val v = 0.35 + r.nextDouble() * 0.35
            x[i] = cos(a) * d; y[i] = sin(a) * d
            vx[i] = -sin(a) * v + (r.nextDouble() - 0.5) * 0.3; vy[i] = cos(a) * v + (r.nextDouble() - 0.5) * 0.3
            m[i] = 0.7 + r.nextDouble() * 0.6
        }
        val mass = m.sum()
        val (cx, cy) = centre()
        val px = (0..2).sumOf { m[it] * vx[it] } / mass; val py = (0..2).sumOf { m[it] * vy[it] } / mass
        for (i in 0..2) { x[i] -= cx; y[i] -= cy; vx[i] -= px; vy[i] -= py }
        accelerate()
    }

    fun centre(): Pair<Double, Double> { val mass = m.sum(); return (0..2).sumOf { m[it] * x[it] } / mass to (0..2).sumOf { m[it] * y[it] } / mass }

    /** Moves [time] on, in leapfrog steps of at most 0.004 (energy holds, momentum exactly). */
    fun advance(time: Double) {
        var left = time
        while (left > 0) {
            val h = minOf(left, 0.004); left -= h
            for (i in 0..2) { vx[i] += ax[i] * h / 2; vy[i] += ay[i] * h / 2; x[i] += vx[i] * h; y[i] += vy[i] * h }
            accelerate()
            for (i in 0..2) { vx[i] += ax[i] * h / 2; vy[i] += ay[i] * h / 2 }
        }
    }

    private fun accelerate() {
        for (i in 0..2) {
            ax[i] = -PULL * x[i]; ay[i] = -PULL * y[i]
            for (j in 0..2) if (i != j) {
                val dx = x[j] - x[i]; val dy = y[j] - y[i]; val r2 = dx * dx + dy * dy + SOFT
                val f = m[j] / (r2 * sqrt(r2)); ax[i] += dx * f; ay[i] += dy * f
            }
        }
    }

    private companion object { const val PULL = 0.15; const val SOFT = 0.08 }
}

/** Contours of [f], an [nx] × [ny] grid sampled every [step] from ([ox], [oy]), at each of [levels] (marching squares); every [indexEvery]th level goes to [index], the rest to [lines]. */
internal fun contours(f: FloatArray, nx: Int, ny: Int, ox: Float, oy: Float, step: Float, levels: FloatArray, indexEvery: Int, lines: Lines, index: Lines) {
    // Corners a b (top), d c (bottom); edges 0 top, 1 right, 2 bottom, 3 left. Each edge's point is worked out the same way from
    // either cell beside it, so neighbouring segments share their ends exactly.
    for ((l, level) in levels.withIndex()) {
        val out = if (l % indexEvery == 0) index else lines
        for (j in 0 until ny - 1) {
            val y0 = oy + j * step; val y1 = oy + (j + 1) * step
            for (i in 0 until nx - 1) {
                val a = f[j * nx + i]; val b = f[j * nx + i + 1]; val c = f[(j + 1) * nx + i + 1]; val d = f[(j + 1) * nx + i]
                val case = (if (a > level) 8 else 0) or (if (b > level) 4 else 0) or (if (c > level) 2 else 0) or (if (d > level) 1 else 0)
                if (case == 0 || case == 15) continue
                val x0 = ox + i * step; val x1 = ox + (i + 1) * step
                fun ex(e: Int) = when (e) { 0 -> x0 + step * (level - a) / (b - a); 2 -> x0 + step * (level - d) / (c - d); 1 -> x1; else -> x0 }
                fun ey(e: Int) = when (e) { 1 -> y0 + step * (level - b) / (c - b); 3 -> y0 + step * (level - a) / (d - a); 0 -> y0; else -> y1 }
                fun seg(e: Int, g: Int) = out.add(ex(e), ey(e), ex(g), ey(g))
                when (case) {
                    1, 14 -> seg(3, 2); 2, 13 -> seg(2, 1); 3, 12 -> seg(3, 1); 4, 11 -> seg(0, 1)
                    6, 9 -> seg(0, 2); 7, 8 -> seg(0, 3)
                    5 -> { seg(0, 3); seg(2, 1) }
                    10 -> { seg(0, 1); seg(2, 3) }
                }
            }
        }
    }
}

/** A lens that reads the picture at d·(1 + k·|d|²)/z (relative to the centre, in widths) puts the point s at d = s × this, for |s|² = [r2]. */
internal fun lensFactor(r2: Float, k: Float, z: Float): Float {
    val s = sqrt(r2)
    if (s == 0f) return z
    var rho = z * s // Newton on rho + k rho³ = z s, from the lens-free answer
    repeat(3) { rho -= (rho + k * rho * rho * rho - z * s) / (1 + 3 * k * rho * rho) }
    return rho / s
}

/**
 * One frame of the background's map, in pixels: three three-body systems push hills around a height field, its contours are the lines,
 * and each of three colour channels gets its own slow turn, scale and drift and then its own strength of lens. Drawing is [tideBackground]'s.
 * Sizes are in units of a 150th of the width, as in the design's preview.
 */
internal class TideMap(seeds: IntArray = intArrayOf(11, 29, 47)) {
    private val bodies = seeds.map(::ThreeBody)
    /** The ordinary contours and every fifth (the index contours), the lens applied. Drawn once; the channels are copies of the drawing. */
    val lines = Lines()
    val index = Lines()
    /** Per colour channel, its turn (degrees), scale and drift (pixels) about the centre, for the drawing's copies. */
    val turn = FloatArray(3); val scale = FloatArray(3); val driftX = FloatArray(3); val driftY = FloatArray(3)
    /** The slow clock of the drift, the noise, the lens's breathing and the focus band: a third of real time. */
    var t = 0f; private set

    private var last = Double.NaN
    private val raw = Lines(); private val rawIndex = Lines()
    private var f = FloatArray(0); private var colA = FloatArray(0); private var colS = FloatArray(0); private var colC = FloatArray(0)
    private var rowA = FloatArray(0); private var rowS = FloatArray(0); private var rowC = FloatArray(0)
    private val peaks = FloatArray(9 * 4)

    fun frame(w: Float, h: Float, player: Boolean, seconds: Double) {
        val dt = if (last.isNaN()) 0.0 else (seconds - last).coerceIn(0.0, 0.25)
        last = seconds
        bodies.forEachIndexed { i, b -> b.advance(dt * SIM_RATE * SPEED[i]) }
        t = (seconds / 3).toFloat()
        val u = w / 150f
        height(w, h, u, if (player) PLAYER else MAIN)
        val gs = STEP * u; val margin = MARGIN * u
        val nx = ((w + 2 * margin) / gs).toInt() + 2; val ny = ((h + 2 * margin) / gs).toInt() + 2
        raw.clear(); rawIndex.clear()
        contours(f, nx, ny, -margin, -margin, gs, LEVELS, 5, raw, rawIndex)
        val z = 1 + 0.035f * sin(t * 0.06f)
        lens(raw, lines, w, h, z); lens(rawIndex, index, w, h, z)
        for (c in 0..2) {
            turn[c] = Math.toDegrees(sin(t * 0.13f * (c + 1) * 0.7f + c * 2.1f) * 0.04 * (if (c == 1) -1 else 1)).toFloat()
            // The lens's colour fringe: one scale a channel stands in for its own strength of lens.
            scale[c] = (1 + sin(t * 0.11f + c * 1.7f) * 0.03f) * FRINGE[c]
            driftX[c] = sin(t * 0.17f + c * 2.1f) * 4 * u; driftY[c] = cos(t * 0.15f + c * 1.3f) * 4 * u
        }
    }

    private fun height(w: Float, h: Float, u: Float, layout: FloatArray) {
        val gs = STEP * u; val margin = MARGIN * u
        val nx = ((w + 2 * margin) / gs).toInt() + 2; val ny = ((h + 2 * margin) / gs).toInt() + 2
        if (f.size < nx * ny) f = FloatArray(nx * ny)
        if (colA.size < nx) { colA = FloatArray(nx); colS = FloatArray(nx); colC = FloatArray(nx) }
        if (rowA.size < ny) { rowA = FloatArray(ny); rowS = FloatArray(ny); rowC = FloatArray(ny) }
        // The slow noise is separable, so it costs a row and a column of sines, not a sine a point.
        for (i in 0 until nx) { val xu = (i * gs - margin) / u; colA[i] = sin(xu * 0.031f + t * 0.07f); colS[i] = sin(xu * 0.05f); colC[i] = cos(xu * 0.05f) }
        for (j in 0 until ny) { val yu = (j * gs - margin) / u; rowA[j] = cos(yu * 0.023f - t * 0.05f); rowS[j] = sin(yu * 0.05f - t * 0.09f); rowC[j] = cos(yu * 0.05f - t * 0.09f) }
        var p = 0
        bodies.forEachIndexed { s, b ->
            val cx = layout[s * 3] * w; val cy = layout[s * 3 + 1] * h; val size = layout[s * 3 + 2] * u
            for (i in 0..2) { peaks[p++] = (cx + b.x[i] * size).toFloat(); peaks[p++] = (cy + b.y[i] * size).toFloat(); peaks[p++] = b.m[i].toFloat(); peaks[p++] = (size * 0.8f) * (size * 0.8f) }
        }
        for (j in 0 until ny) {
            val y = j * gs - margin
            for (i in 0 until nx) {
                val x = i * gs - margin
                var v = 0.22f * colA[i] * rowA[j] + 0.12f * (colS[i] * rowC[j] + colC[i] * rowS[j])
                var q = 0
                while (q < peaks.size) {
                    val dx = x - peaks[q]; val dy = y - peaks[q + 1]; val s2 = peaks[q + 3]
                    v += peaks[q + 2] * s2 / (dx * dx + dy * dy + s2); q += 4
                }
                f[j * nx + i] = v
            }
        }
    }

    private fun lens(src: Lines, out: Lines, w: Float, h: Float, z: Float) {
        val a = src.a; val o = out.fill(src.n)
        var i = 0
        while (i < src.n) {
            val dx = a[i] - w / 2; val dy = a[i + 1] - h / 2
            val g = lensFactor((dx * dx + dy * dy) / (w * w), LENS, z)
            o[i] = w / 2 + dx * g; o[i + 1] = h / 2 + dy * g; i += 2
        }
    }

    private companion object {
        const val SIM_RATE = 0.1333; val SPEED = doubleArrayOf(1.0, 0.7, 1.3)
        const val STEP = 5f; const val MARGIN = 30f
        val LEVELS = FloatArray(16) { -0.25f + it * 0.16f }
        const val LENS = 0.27f
        val FRINGE = floatArrayOf(0.97f, 1f, 1.03f)
        // Per system: centre as a fraction of width and height, then its size in units.
        val MAIN = floatArrayOf(0.3f, 0.25f, 34f, 0.68f, 0.58f, 46f, 0.38f, 0.85f, 26f)
        val PLAYER = floatArrayOf(0.5f, 0.32f, 48f, 0.75f, 0.73f, 30f, 0.25f, 0.87f, 22f)
    }
}
