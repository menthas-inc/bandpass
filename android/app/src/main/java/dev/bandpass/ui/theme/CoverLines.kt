package dev.bandpass.ui.theme

import android.content.Context
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/** How coloured the map's lines may get (OKLCH chroma); chosen on design/android/tide/contour-tint-examples.html. */
internal const val COVER_CHROMA = 0.09f

/**
 * The map's three line colours for a cover's pixels (README, Background): each keeps its graphite lightness and takes the
 * cover's most common hue (by pixel count, coloured pixels only; the channels 14° apart), chroma up to [COVER_CHROMA] and
 * inside sRGB. Graphite when under a tenth of the cover has colour.
 */
internal fun coverLines(pixels: IntArray): List<Color> {
    val n = IntArray(24); val sa = FloatArray(24); val sb = FloatArray(24)
    var coloured = 0
    for (p in pixels) {
        val (l, a, b) = oklab(p)
        if (hypot(a, b) < 0.035f || l < 0.12f || l > 0.95f) continue
        coloured++
        val k = (((atan2(b, a) * 180 / PI + 360) % 360) / 15).toInt().coerceAtMost(23)
        n[k]++; sa[k] += a; sb[k] += b
    }
    if (pixels.isEmpty() || coloured * 10 < pixels.size) return Tide.mapLines
    // A bin counts half of each neighbour, so a hue split across a boundary still wins.
    val k = (0 until 24).filter { n[it] > 0 }.maxBy { n[it] + 0.5f * (n[(it + 23) % 24] + n[(it + 1) % 24]) }
    val a = sa[k] / n[k]; val b = sb[k] / n[k]
    val c = min(hypot(a, b), COVER_CHROMA); val h = atan2(b, a)
    return Tide.mapLines.mapIndexed { i, g -> inGamut(oklab(g.toArgb())[0], c, h + (i - 1) * 14 * PI.toFloat() / 180) }
}

/** The cover at [artUrl] as line colours, faded over a second and a bit; graphite while nothing is loaded. */
@Composable
internal fun rememberCoverLines(artUrl: String?): List<Color> {
    val context = LocalContext.current
    // Keeps the last cover's colours while the next one loads.
    val target by produceState(Tide.mapLines, artUrl) { value = artUrl?.let { coverPixels(context, it) }?.let(::coverLines) ?: Tide.mapLines }
    return target.map { animateColorAsState(it, tween(1200), label = "mapLine").value }
}

private suspend fun coverPixels(context: Context, url: String): IntArray? {
    val r = SingletonImageLoader.get(context).execute(ImageRequest.Builder(context).data(url).size(48).allowHardware(false).build())
    val bmp = (r as? SuccessResult)?.image?.toBitmap(48, 48) ?: return null
    return IntArray(bmp.width * bmp.height).also { bmp.getPixels(it, 0, bmp.width, 0, 0, bmp.width, bmp.height) }
}

private fun lin(c: Int): Float { val v = c / 255f; return if (v <= 0.04045f) v / 12.92f else ((v + 0.055f) / 1.055f).pow(2.4f) }
private fun gamma(v: Float): Float = if (v <= 0.0031308f) 12.92f * v else 1.055f * v.pow(1 / 2.4f) - 0.055f

private fun oklab(argb: Int): FloatArray {
    val r = lin(argb shr 16 and 0xFF); val g = lin(argb shr 8 and 0xFF); val b = lin(argb and 0xFF)
    val l = cbrt(0.4122214708f * r + 0.5363325363f * g + 0.0514459929f * b)
    val m = cbrt(0.2119034982f * r + 0.6806995451f * g + 0.1073969566f * b)
    val s = cbrt(0.0883024619f * r + 0.2817188376f * g + 0.6299787005f * b)
    return floatArrayOf(0.2104542553f * l + 0.7936177850f * m - 0.0040720468f * s, 1.9779984951f * l - 2.4285922050f * m + 0.4505937099f * s, 0.0259040371f * l + 0.7827717662f * m - 0.8086757660f * s)
}

/** Linear sRGB of an OKLab colour, or null outside sRGB. */
private fun linear(l: Float, a: Float, b: Float): FloatArray? {
    val l3 = (l + 0.3963377774f * a + 0.2158037573f * b).pow(3); val m3 = (l - 0.1055613458f * a - 0.0638541728f * b).pow(3); val s3 = (l - 0.0894841775f * a - 1.2914855480f * b).pow(3)
    val rgb = floatArrayOf(4.0767416621f * l3 - 3.3077115913f * m3 + 0.2309699292f * s3, -1.2684380046f * l3 + 2.6097574011f * m3 - 0.3413193965f * s3, -0.0041960863f * l3 - 0.7034186147f * m3 + 1.7076147010f * s3)
    return rgb.takeIf { it.all { v -> v in -1e-4f..1.0001f } }
}

/** The colour at lightness [l] and hue [h] with the most chroma up to [c] that sRGB holds: chroma gives way, never the hue or lightness. */
private fun inGamut(l: Float, c: Float, h: Float): Color {
    var lo = 0f; var hi = c
    if (linear(l, c * cos(h), c * sin(h)) != null) lo = c else repeat(16) { val mid = (lo + hi) / 2; if (linear(l, mid * cos(h), mid * sin(h)) != null) lo = mid else hi = mid }
    val rgb = linear(l, lo * cos(h), lo * sin(h))!!.map { gamma(it.coerceIn(0f, 1f)) }
    return Color(rgb[0], rgb[1], rgb[2])
}
