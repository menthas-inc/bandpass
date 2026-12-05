package dev.bandpass.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.bandpass.R

/** Tide, transcribed from design/android/tide/tokens.json (TideTokensTest keeps them equal). Dark only. */
object Tide {
    val baseTop = Color(0xFF070912)
    val baseMid = Color(0xFF05060C)
    val baseBottom = Color(0xFF040509)
    const val baseAngle = 170f
    /** The background's map: its ground and the three colour channels its contours are drawn in (README, Background). */
    val mapBase = Color(0xFF08090C)
    val mapLines = listOf(Color(0xFF697387), Color(0xFF4B5569), Color(0xFF7D8C9B))
    val text = Color(0xFFECEAF2)
    val textMuted = Color(0xFF9EA3BA)
    val textDisabled = Color(0xFF5F6480)
    val accent = Color(0xFFF2B9A5)
    val onAccent = Color(0xFF2A1714)
    val accentTint = Color(242, 185, 165, (0.12 * 255).toInt())
    val surface1 = Color(236, 234, 242, (0.06 * 255).toInt())
    val surface2 = Color(236, 234, 242, (0.09 * 255).toInt())
    val surfaceSelected = Color(236, 234, 242, (0.16 * 255).toInt())
    val outline = Color(236, 234, 242, (0.16 * 255).toInt())
    val sheetTop = Color(0xFF1D2338)
    val sheetBottom = Color(0xFF121729)
    val sheetFlat = Color(0xFF151A2C)
    val miniPlayer = Color(0xFF2A2C44)
    val scrim = Color(5, 8, 18, (0.60 * 255).toInt())
    /** The playing row in a list: the accent's wash, a step stronger than accentTint's story highlight (the person, 2026-11-03). */
    val playingRow = Color(242, 185, 165, (0.20 * 255).toInt())
    /** The brand mark's ochre light on dark surfaces (design/bandpass-brand/BRAND.md); the mark only, never a control (Tide question 3). */
    val mark = Color(0xFFEF9F27)

    val radius: Map<String, Dp> = mapOf(
        "chip" to 18.dp, "control" to 20.dp, "pill" to 28.dp, "row" to 20.dp, "card" to 26.dp, "artSmall" to 14.dp,
        "artRow" to 18.dp, "artGrid" to 20.dp, "artAlbum" to 24.dp, "sheet" to 32.dp,
    )
    val size: Map<String, Dp> = mapOf(
        "minTouch" to 48.dp, "play" to 84.dp, "transportSide" to 64.dp, "heartPlayer" to 64.dp, "playlistButton" to 56.dp,
        "row" to 64.dp, "trackRow" to 56.dp, "sheetRow" to 48.dp, "chipVisual" to 36.dp, "controlVisual" to 40.dp,
        "segment" to 44.dp, "search" to 56.dp, "miniPlayer" to 60.dp, "artRow" to 76.dp, "artPlayer" to 250.dp,
        "artAlbum" to 140.dp, "screenPad" to 20.dp, "playerPad" to 24.dp,
    )

    private fun ui(weight: Int) = Font(R.font.bricolage_grotesque, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
    val uiFamily = FontFamily(ui(400), ui(500))
    val numericFamily = FontFamily(Font(R.font.ibm_plex_mono, FontWeight.Normal))

    private fun style(size: Int, weight: Int = 400, lineHeight: Double? = null, numeric: Boolean = false) = TextStyle(
        fontFamily = if (numeric) numericFamily else uiFamily, fontSize = size.sp, fontWeight = FontWeight(weight),
        lineHeight = lineHeight?.em ?: TextStyle.Default.lineHeight, color = text,
    )
    val type: Map<String, TextStyle> = mapOf(
        "screenTitle" to style(30, 500, 1.1), "playerTitle" to style(28, 500, 1.15), "playerLinks" to style(20),
        "sheetTitle" to style(24, 500), "rowTitle" to style(17), "body" to style(16), "secondary" to style(14),
        "caption" to style(13), "chip" to style(13), "time" to style(12, numeric = true), "count" to style(11, numeric = true),
    )
}

/** Material's components (the wavy progress, sheets, snackbars) take their colours from Tide. */
@Composable
fun TideTheme(content: @Composable () -> Unit) = MaterialTheme(
    colorScheme = darkColorScheme(
        primary = Tide.accent, onPrimary = Tide.onAccent, background = Tide.baseMid, onBackground = Tide.text,
        surface = Tide.sheetFlat, onSurface = Tide.text, onSurfaceVariant = Tide.textMuted, outline = Tide.outline,
        surfaceContainer = Tide.sheetFlat, secondaryContainer = Tide.accentTint, scrim = Tide.scrim,
    ),
    content = content,
)
