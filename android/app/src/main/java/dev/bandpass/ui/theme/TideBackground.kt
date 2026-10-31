package dev.bandpass.ui.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.toArgb
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/**
 * Tide's background (design/android/tide/README.md, Background): gradient, three glows with a colour split,
 * a centre darken, scanlines and noise. Seeded per screen so it never changes between visits; nothing animates.
 * [artGlow] puts glow 1 behind the art (player, album).
 */
fun Modifier.tideBackground(seed: Int, artGlow: Boolean = false): Modifier = drawBehind {
    // 1. Linear gradient at 170°.
    val rad = Math.toRadians(Tide.baseAngle.toDouble() - 90)
    val dx = cos(rad).toFloat() * size.height / 2
    val dy = sin(rad).toFloat() * size.height / 2
    val c = center
    drawRect(Brush.linearGradient(listOf(Tide.baseTop, Tide.baseMid, Tide.baseBottom), Offset(c.x - dx, c.y - dy), Offset(c.x + dx, c.y + dy)))

    // 2 and 3. Glows, alternating blue and yellow, biased to edges and corners, each echoed in the other colour.
    val rnd = Random(seed)
    repeat(3) { i ->
        val colour = if (i % 2 == 0) Tide.glowBlue else Tide.glowYellow
        val other = if (i % 2 == 0) Tide.glowYellow else Tide.glowBlue
        val w = size.width * (0.60f + rnd.nextFloat() * 0.70f)
        val h = size.height * (0.24f + rnd.nextFloat() * 0.36f)
        val behindArt = artGlow && i == 0
        val at = if (behindArt) Offset(size.width / 2, size.height * 0.28f)
        else Offset(size.width * edge(rnd), size.height * edge(rnd))
        val alpha = if (behindArt) 0.42f else 0.20f + rnd.nextFloat() * 0.16f
        glow(colour, alpha, at, w, h)
        val off = (4 + rnd.nextFloat() * 8) * density
        glow(other, alpha * 0.35f, at + Offset(off, -off), w, h, BlendMode.Screen)
    }

    // 4. Centre darken, so content sits on the darkest area.
    glow(Color(0xFF03040A), 0.6f, c, size.width * 1.2f, size.height * 0.8f, plateau = false)

    // 5. Scanlines: 1 dp black at 0.22 every 2 dp. 6. Noise at 0.35, overlay.
    drawRect(ShaderBrush(ImageShader(scanlines(density), TileMode.Repeated, TileMode.Repeated)))
    drawRect(ShaderBrush(ImageShader(noise((180 * density).toInt()), TileMode.Repeated, TileMode.Repeated)), alpha = 0.35f, blendMode = BlendMode.Overlay)
}

private fun edge(rnd: Random) = if (rnd.nextBoolean()) rnd.nextFloat() * 0.3f else 0.7f + rnd.nextFloat() * 0.3f

/** A radial glow scaled into an ellipse: full alpha at the centre, 35 % at 40 % radius, 0 at the edge. */
private fun DrawScope.glow(colour: Color, alpha: Float, at: Offset, w: Float, h: Float, blend: BlendMode = BlendMode.SrcOver, plateau: Boolean = true) {
    val r = w / 2
    val stops = if (plateau) arrayOf(0f to colour.copy(alpha = alpha), 0.4f to colour.copy(alpha = alpha * 0.35f), 1f to Color.Transparent)
    else arrayOf(0f to colour.copy(alpha = alpha), 1f to Color.Transparent)
    scale(1f, h / w, pivot = at) {
        drawCircle(Brush.radialGradient(*stops, center = at, radius = r), radius = r, center = at, blendMode = blend)
    }
}

private var scanCache: Pair<Float, ImageBitmap>? = null
private fun scanlines(density: Float): ImageBitmap = scanCache?.takeIf { it.first == density }?.second ?: run {
    val period = (2 * density).toInt().coerceAtLeast(2)
    val line = density.toInt().coerceAtLeast(1)
    val bmp = android.graphics.Bitmap.createBitmap(1, period, android.graphics.Bitmap.Config.ARGB_8888)
    for (y in 0 until line) bmp.setPixel(0, y, Color.Black.copy(alpha = 0.22f).toArgb())
    bmp.asImageBitmap().also { scanCache = density to it }
}

private var noiseCache: Pair<Int, ImageBitmap>? = null
// shortcut: white noise, not fractal; upgrade if the live pass reads it as flat next to the mock.
private fun noise(px: Int): ImageBitmap = noiseCache?.takeIf { it.first == px }?.second ?: run {
    val rnd = Random(180)
    val pixels = IntArray(px * px) { val v = rnd.nextInt(256); android.graphics.Color.argb(255, v, v, v) }
    android.graphics.Bitmap.createBitmap(pixels, px, px, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap().also { noiseCache = px to it }
}
