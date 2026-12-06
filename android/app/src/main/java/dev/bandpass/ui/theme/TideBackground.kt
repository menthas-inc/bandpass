package dev.bandpass.ui.theme

import android.provider.Settings
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.CompositingStrategy
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntSize
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlin.math.sin
import kotlin.random.Random

/**
 * Tide's background (design/android/tide/README.md, Background), a moving contour map in graphite. [TideMap] works out
 * the lines, drawn once in white at half the screen's resolution; three tinted copies, each turned,
 * scaled and moved on its own, make the colour channels; then a tilt-shift (all of it soft, a sharp band drifting up and down),
 * a horizontal anamorphic streak, grain and a vignette. About 15 frames a second, none while the app is stopped or [running]
 * is false (a screen covered by another), one still frame when the system's animations are off. [player] lays the map out
 * around the player's cover; [lines] are the channels' colours, graphite unless the playing cover gives others ([rememberCoverLines]).
 */
fun Modifier.tideBackground(player: Boolean = false, running: Boolean = true, lines: List<Color> = Tide.mapLines): Modifier = composed {
    val map = remember { TideMap() }
    val soft = rememberGraphicsLayer()
    val base = rememberGraphicsLayer()
    val ch0 = rememberGraphicsLayer(); val ch1 = rememberGraphicsLayer(); val ch2 = rememberGraphicsLayer()
    val split = rememberGraphicsLayer()
    val sharp = rememberGraphicsLayer()
    val streak = rememberGraphicsLayer()
    val context = LocalContext.current
    val still = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val clock = remember { mutableLongStateOf(0L) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(running, still) {
        if (!running || still) return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            val start = withFrameNanos { it } - clock.longValue // carry on where a pause left it
            while (true) { withFrameNanos { clock.longValue = it - start }; delay(FRAME_GAP_MS) }
        }
    }
    val paint = remember { android.graphics.Paint().apply { isAntiAlias = true; style = android.graphics.Paint.Style.STROKE; strokeWidth = 0f } }
    drawBehind {
        if (size.width <= 0f || size.height <= 0f) return@drawBehind
        map.frame(size.width, size.height, player, clock.longValue / 1e9)
        val u = size.width / 150f
        // Half resolution and scaled up: it is soft anyway, and at full size the Pixel 9's RenderThread took two thirds of a core.
        // The lines are 1 px hairlines (no tessellation), drawn once: the channels are copies of [base], not three drawings.
        val half = IntSize((size.width / 2).toInt(), (size.height / 2).toInt())
        base.compositingStrategy = CompositingStrategy.Offscreen
        base.record(half) {
            drawContext.canvas.nativeCanvas.let { canvas ->
                canvas.scale(0.5f, 0.5f)
                paint.color = android.graphics.Color.argb(0.12f, 1f, 1f, 1f)
                canvas.drawLines(map.lines.a, 0, map.lines.n, paint)
                paint.color = android.graphics.Color.argb(0.24f, 1f, 1f, 1f)
                canvas.drawLines(map.index.a, 0, map.index.n, paint)
            }
        }
        listOf(ch0, ch1, ch2).forEachIndexed { c, ch ->
            ch.colorFilter = ColorFilter.tint(lines[c], BlendMode.Modulate)
            ch.blendMode = BlendMode.Plus
            ch.pivotOffset = Offset(half.width / 2f, half.height / 2f)
            ch.rotationZ = map.turn[c]; ch.scaleX = map.scale[c]; ch.scaleY = map.scale[c]
            ch.translationX = map.driftX[c] / 2; ch.translationY = map.driftY[c] / 2
            ch.record(half) { drawLayer(base) }
        }
        split.compositingStrategy = CompositingStrategy.Offscreen
        split.record(half) { drawLayer(ch0); drawLayer(ch1); drawLayer(ch2) }
        // Tilt-shift: all of it soft, then a sharp band travelling slowly up and down.
        soft.renderEffect = BlurEffect(3 * u, 3 * u)
        soft.record(half) { drawLayer(split) }
        val fy = half.height * (0.5f + 0.28f * sin(map.t * 0.05f)); val band = half.height * 0.12f
        sharp.compositingStrategy = CompositingStrategy.Offscreen
        sharp.record(half) {
            drawLayer(split)
            drawRect(Brush.verticalGradient(0f to Color.Transparent, 0.3f to Color.Black, 0.7f to Color.Black, 1f to Color.Transparent, startY = fy - 2 * band, endY = fy + 2 * band), blendMode = BlendMode.DstIn)
        }
        // Anamorphic: the same smeared sideways, added on top.
        streak.renderEffect = BlurEffect(6 * u, 0f)
        streak.alpha = 0.7f; streak.blendMode = BlendMode.Plus
        streak.record(half) { drawLayer(split) }
        drawRect(Tide.mapBase)
        scale(2f, 2f, pivot = Offset.Zero) { drawLayer(soft); drawLayer(sharp); drawLayer(streak) }
        // Grain, moved each frame, and the vignette, so the content sits on the darkest part.
        val tile = noise((180 * density).toInt())
        translate(-Random.nextInt(tile.width).toFloat(), -Random.nextInt(tile.height).toFloat()) { grain(tile, Size(size.width + tile.width, size.height + tile.height), 0.16f) }
        scale(1f, 1.9f, pivot = center) {
            drawRect(Brush.radialGradient(0.316f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f), center = center, radius = size.width * 0.633f),
                topLeft = Offset(-size.width, -size.height), size = Size(size.width * 3, size.height * 3))
        }
    }
}

private fun DrawScope.grain(tile: ImageBitmap, area: Size, alpha: Float) =
    drawRect(ShaderBrush(ImageShader(tile, TileMode.Repeated, TileMode.Repeated)), size = area, alpha = alpha, blendMode = BlendMode.Overlay)

private const val FRAME_GAP_MS = 55L

private var noiseCache: Pair<Int, ImageBitmap>? = null
// shortcut: white noise, not fractal; upgrade if the live pass reads it as flat.
private fun noise(px: Int): ImageBitmap = noiseCache?.takeIf { it.first == px }?.second ?: run {
    val rnd = Random(180)
    val pixels = IntArray(px * px) { val v = rnd.nextInt(256); android.graphics.Color.argb(255, v, v, v) }
    android.graphics.Bitmap.createBitmap(pixels, px, px, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap().also { noiseCache = px to it }
}
