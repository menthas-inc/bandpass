package dev.bandpass.ui

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.util.LruCache
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.colorspace.ColorSpaces
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import dev.bandpass.feed.Kind
import dev.bandpass.feed.Place
import dev.bandpass.ui.theme.Lines
import dev.bandpass.ui.theme.contours
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** A cover's numbers, the same for the same [seed] on every phone (mulberry32, as the approved design's). */
internal class Chance(seed: Int) {
    private var s = seed
    fun next(): Double {
        s += 0x6d2b79f5
        var t = (s xor (s ushr 15)) * (1 or s)
        t = (t + (t xor (t ushr 7)) * (61 or t)) xor t
        return ((t xor (t ushr 14)).toLong() and 0xFFFFFFFFL) / 4294967296.0
    }
}

/**
 * Spec 034: one radio's or one kind's cover, in a 100 box: a contour map whose hill is the mark, in the kind's hue, a little
 * to either side of it a radio. Worked out from the seed alone: nothing is downloaded or stored.
 */
internal class Cover(seed: Int, kind: Kind, private val mark: List<Part>) {
    private val chance = Chance(seed)
    private val hills = List(4) { val a = chance.next() * 2 * PI; val d = 34 + chance.next() * 34; floatArrayOf((50 + d * cos(a)).toFloat(), (50 + d * sin(a)).toFloat(), (.7 + chance.next() * .8).toFloat(), (15 + chance.next() * 14).toFloat()) }
    private val p1 = (chance.next() * 6).toFloat()
    private val p2 = (chance.next() * 6).toFloat()
    val jitter = (chance.next() - .5) * 18
    private val hue = (kind.hue + jitter) * PI / 180
    private fun tone(l: Float, c: Double) = Color(l, (c * cos(hue)).toFloat(), (c * sin(hue)).toFloat(), 1f, ColorSpaces.Oklab).convert(ColorSpaces.Srgb)
    val ground = tone(.185f, .004)
    private val lineTone = tone(.58f, .008)
    private val ink = tone(.76f, .014)

    private fun heights(): FloatArray {
        val at = mark.flatMap { p -> p.xy.toList().chunked(2) { (x, y) -> floatArrayOf(O + x * S, O + y * S) } }
        return FloatArray(N * N) { i ->
            val x = (i % N) * STEP - EDGE; val y = (i / N) * STEP - EDGE
            var near = Float.MAX_VALUE
            for (q in at) { val dx = q[0] - x; val dy = q[1] - y; val d = dx * dx + dy * dy; if (d < near) near = d }
            var v = .16f * sin(x * .05f + p1) * cos(y * .045f + p2) + .1f * sin((x + y) * .07f + p2)
            for (h in hills) { val dx = x - h[0]; val dy = y - h[1]; val r = h[3] * h[3]; v += h[2] * r / (dx * dx + dy * dy + r) }
            // The land flattens towards the mark and the mark's own hill rises through it, so its outline is what the lines follow.
            val e = max(0f, sqrt(near) - 4.5f)
            v * (1 - exp(-(e / 17) * (e / 17))) + 1.75f * exp(-e / 13)
        }
    }

    fun draw(px: Int): Bitmap {
        val lines = Lines(); val index = Lines()
        contours(heights(), N, N, -EDGE, -EDGE, STEP, LEVELS, 4, lines, index)
        val out = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out).apply { drawColor(ground.toArgb()); scale(px / 100f, px / 100f) }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        // Solid tones, not see-through ones: a line is many short pieces, and their ends would show where they overlap.
        paint.strokeWidth = .8f; paint.color = lineTone.copy(alpha = .24f).compositeOver(ground).toArgb(); canvas.drawLines(lines.a, 0, lines.n, paint)
        paint.strokeWidth = 1f; paint.color = lineTone.copy(alpha = .46f).compositeOver(ground).toArgb(); canvas.drawLines(index.a, 0, index.n, paint)
        canvas.translate(O, O); canvas.scale(S, S)
        paint.color = ink.toArgb(); paint.strokeWidth = 1.8f
        for (p in mark) {
            if (p.dot > 0) { paint.style = Paint.Style.FILL; canvas.drawCircle(p.xy[0], p.xy[1], p.dot, paint); paint.style = Paint.Style.STROKE; continue }
            val path = Path().apply { moveTo(p.xy[0], p.xy[1]); for (i in 2 until p.xy.size step 2) lineTo(p.xy[i], p.xy[i + 1])
                if (p.xy[0] == p.xy[p.xy.size - 2] && p.xy[1] == p.xy[p.xy.size - 1]) close() }
            canvas.drawPath(path, paint)
        }
        return out
    }

    companion object {
        /** The mark's 24 box in the cover's 100. */
        private const val S = 2.55f; private const val O = 50 - 12 * S
        private const val STEP = 2f; private const val EDGE = 2f; private const val N = 53
        /** The first is above every hill, so that the fourth real level is the first index line. */
        private val LEVELS = floatArrayOf(99f) + FloatArray(13) { .12f + it * .135f }

        fun of(id: Long, place: Place) = Cover((id * 7919).toInt(), place.kind, Marks.of(place.kind.name, place.sub))
        fun of(kind: Kind) = Cover("cat ${kind.name}".fold(7) { a, c -> a * 31 + c.code }, kind, Marks.of(kind.name, ""))
    }
}

/** The covers drawn so far, kept while there is room. Two sizes: a row's and a tile's. */
private val drawn = object : LruCache<String, ImageBitmap>(32 * 1024 * 1024) { override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height * 4 }
private const val ROW_PX = 240; private const val TILE_PX = 480

/** The cover that travels between two screens: the app's shared-transition scope, and the screen's own. Null, and covers stay where they are. */
internal val LocalTravel = compositionLocalOf<Pair<SharedTransitionScope, AnimatedVisibilityScope>?> { null }

/** A radio's cover; give it a width. [large]: wider than a row's. [travels]: it is the one that moves into, or out of, the radio's own page. */
@Composable
internal fun RadioCover(id: Long, place: Place, corner: String, modifier: Modifier = Modifier, large: Boolean = false, travels: Boolean = true) =
    CoverBox("$id/${place.kind.name}/${place.sub}", corner, modifier, large, travels) { Cover.of(id, place) }

@Composable
internal fun KindCover(kind: Kind, corner: String, modifier: Modifier = Modifier, large: Boolean = false) =
    CoverBox(kind.name, corner, modifier, large, travels = true) { Cover.of(kind) }

/** Drawn once, off the main thread; its ground until then, or the other size of it when that is at hand. Decoration: the name is always beside it. */
@Composable
private fun CoverBox(name: String, corner: String, modifier: Modifier, large: Boolean, travels: Boolean, make: () -> Cover) = key(name) {
    val px = if (large) TILE_PX else ROW_PX
    val cover = remember { make() }
    val image by produceState(drawn["$name/$px"] ?: drawn["$name/${if (large) ROW_PX else TILE_PX}"], px) {
        value = drawn["$name/$px"] ?: withContext(Dispatchers.Default) { cover.draw(px).asImageBitmap() }.also { drawn.put("$name/$px", it) }
    }
    val travel = LocalTravel.current.takeIf { travels }
    val moving = if (travel == null) Modifier else with(travel.first) { Modifier.sharedElement(rememberSharedContentState("cover/$name"), travel.second) }
    Box(moving.then(modifier).aspectRatio(1f).clip(rad(corner)).background(cover.ground)) {
        image?.let { Image(it, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
    }
}
