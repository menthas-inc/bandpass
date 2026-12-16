package dev.bandpass.ui

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * Spec 034: the marks the radio covers are built on, one a subgroup ("House/Deep house") and one a kind, drawn in a 24 box
 * as [Part]s: a stroked line through its points, or a filled dot. Not drawables: a cover's hill is the mark's own shape, so
 * its points are read as well as drawn.
 */
internal class Part(val xy: FloatArray, /** The dot's radius; 0 for a line. */ val dot: Float = 0f)

private const val CIRCLE = 48
private fun line(p: List<Pair<Double, Double>>) = Part(FloatArray(p.size * 2) { i -> p[i / 2].let { if (i % 2 == 0) it.first else it.second }.toFloat() })
/** A line through x y, x y… */
private fun L(vararg n: Number) = Part(FloatArray(n.size) { n[it].toFloat() })
private fun F(from: Double, to: Double, steps: Int, f: (Double) -> Pair<Double, Double>) = line((0..steps).map { f(from + (to - from) * it / steps) })
/** An arc about x y from one angle to another, in degrees; [ry] for an ellipse. */
private fun A(x: Number, y: Number, r: Number, a: Number, b: Number, ry: Number = r) =
    F(a.toDouble(), b.toDouble(), CIRCLE / 2) { val t = it * PI / 180; x.toDouble() + r.toDouble() * cos(t) to y.toDouble() + ry.toDouble() * sin(t) }
private fun C(x: Number, y: Number, r: Number) = F(0.0, 360.0, CIRCLE) { val t = it * PI / 180; x.toDouble() + r.toDouble() * cos(t) to y.toDouble() + r.toDouble() * sin(t) }
private fun D(x: Number, y: Number, r: Number = 1.5) = Part(floatArrayOf(x.toFloat(), y.toFloat()), r.toFloat())
private fun R(x: Number, y: Number, w: Number, h: Number): Part {
    val (l, t) = x.toDouble() to y.toDouble(); val (r, b) = l + w.toDouble() to t + h.toDouble()
    return L(l, t, r, t, r, b, l, b, l, t)
}
/** Cubic curves: a start, then two handles and an end each. */
private fun B(vararg n: Number): Part {
    val p = n.map { it.toDouble() }; val out = ArrayList<Pair<Double, Double>>(); var x = p[0]; var y = p[1]
    for (i in 2 until p.size step 6) {
        for (k in 0..12) { val t = k / 12.0; val u = 1 - t
            fun at(a: Double, b: Double, c: Double, d: Double) = u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
            out += at(x, p[i], p[i + 2], p[i + 4]) to at(y, p[i + 1], p[i + 3], p[i + 5]) }
        x = p[i + 4]; y = p[i + 5]
    }
    return line(out)
}
/** A wave from [x0] to [x1] about [y]: its height, its cycles and where in one it starts. */
private fun sine(x0: Double, x1: Double, y: Number, amp: Number, cycles: Number, phase: Number = 0) =
    F(x0, x1, 40) { it to y.toDouble() + amp.toDouble() * sin(phase.toDouble() + (it - x0) / (x1 - x0) * cycles.toDouble() * 2 * PI) }
private fun star(y: Double, points: Int, outer: Double, inner: Double) =
    line((0..points * 2).map { val a = -PI / 2 + it * PI / points; val r = if (it % 2 == 0) outer else inner; 12 + r * cos(a) to y + r * sin(a) })
private fun turned(degrees: Double, vararg parts: Part): List<Part> { val c = cos(degrees * PI / 180); val s = sin(degrees * PI / 180)
    return parts.map { p -> Part(FloatArray(p.xy.size) { i -> val dx = p.xy[i and 1.inv()] - 12; val dy = p.xy[i or 1] - 12; (12 + if (i % 2 == 0) dx * c - dy * s else dx * s + dy * c).toFloat() }, p.dot) } }

private val ROOF = L(4, 12, 12, 5, 20, 12)
private val BODY = L(6.5, 10.2, 6.5, 19.5, 17.5, 19.5, 17.5, 10.2)

internal object Marks {
    /** The subgroup's own mark, else its kind's. */
    fun of(kind: String, sub: String): List<Part> = all["$kind/$sub"] ?: all.getValue(kind)

    val all: Map<String, List<Part>> = mapOf(
        "House" to listOf(ROOF, BODY),
        "House/Deep house" to listOf(L(5, 9.5, 12, 3.8, 19, 9.5), L(7.2, 8, 7.2, 13.2), L(16.8, 8, 16.8, 13.2), sine(3.5, 20.5, 16, 1.1, 2), sine(5.5, 18.5, 20, 1.1, 1.5)),
        "House/Classic & Chicago" to listOf(ROOF, BODY, L(10.2, 13, 10.2, 19.5), L(13.8, 13, 13.8, 19.5)),
        "House/Lo-fi & leftfield" to turned(-14.0, ROOF, BODY, D(12, 15, 1.7)),
        "House/Soulful & afro" to listOf(ROOF, BODY, C(12, 14.6, 2.6)),
        "House/Melodic & progressive" to listOf(L(4, 9.5, 12, 3, 20, 9.5), L(4, 14.5, 12, 8, 20, 14.5), L(4, 19.5, 12, 13, 20, 19.5)),
        "House/Funky & tech house" to listOf(ROOF, BODY, L(12, 11.5, 12, 19.5), L(6.5, 15, 17.5, 15)),
        "Minimal" to listOf(C(12, 9.5, 3.6), L(5, 18, 19, 18)),
        "Minimal/Rominimal" to listOf(D(4.8, 12, 1.7), C(12, 12, 3.1), D(19.2, 12, 1.7)),
        "Minimal/Minimal deep tech" to listOf(C(12, 8, 3.4), L(5, 15.5, 19, 15.5), L(8.5, 19.5, 15.5, 19.5)),
        "Minimal/Microhouse" to listOf(5.5, 12.0, 18.5).let { p -> p.flatMap { y -> p.map { x -> D(x, y, if (x == 12.0 && y == 12.0) 2.6 else 1.2) } } },
        "Minimal/Minimal techno" to listOf(L(8, 5, 8, 19), L(16, 5, 16, 19), D(12, 12, 1.6)),
        "Techno & electro" to listOf(L(5, 9, 5, 15), L(9.7, 4.5, 9.7, 19.5), L(14.3, 7.5, 14.3, 16.5), L(19, 10.5, 19, 13.5)),
        "Techno & electro/Hypnotic & deep" to listOf(C(12, 12, 8.2), C(12, 12, 4.6), D(12, 12, 1.5)),
        "Techno & electro/Dub techno" to listOf(L(4, 18, 9, 6), L(9.5, 18, 13.7, 8), L(14.5, 18, 17.8, 10), L(19, 18, 20.4, 14.6)),
        "Techno & electro/Hardgroove & tribal" to listOf(L(3.5, 15, 7, 8, 10.5, 15, 14, 8, 17.5, 15, 20.5, 9), L(5, 19.5, 19, 19.5)),
        "Techno & electro/Industrial & hard" to listOf(L(12, 3.5, 19.4, 7.8, 19.4, 16.2, 12, 20.5, 4.6, 16.2, 4.6, 7.8, 12, 3.5), C(12, 12, 3.2)),
        "Techno & electro/Detroit" to listOf(L(4, 19.5, 4, 11, 9.3, 7.5, 9.3, 11, 14.6, 7.5, 14.6, 11, 20, 7.5, 20, 19.5, 4, 19.5), L(6.2, 7, 6.2, 4)),
        "Techno & electro/Acid" to listOf(sine(3.5, 20.5, 10.5, 4.6, 1.5), D(6.2, 19, 1.5), D(12, 19, 1.5), D(17.8, 19, 1.5)),
        "Techno & electro/Electro" to listOf(L(13.5, 3.5, 6, 13.5, 11.6, 13.5, 10.2, 20.5, 18, 10, 12.4, 10, 13.5, 3.5)),
        "Techno & electro/Ghettotech" to listOf(R(6, 3.8, 12, 16.4), C(12, 14.6, 3.1), D(12, 7.8, 1.5)),
        "Techno & electro/EBM & new beat" to listOf(L(5, 5, 19, 19), L(19, 5, 5, 19), L(12, 3.5, 12, 7), L(12, 17, 12, 20.5)),
        "Disco & funk" to listOf(C(12, 13.2, 7), A(12, 13.2, 3, 0, 360, 7), L(5, 13.2, 19, 13.2), L(12, 2.8, 12, 6)),
        "Disco & funk/Italo & cosmic" to listOf(C(12, 12, 5), A(12, 12, 10, 20, 160, 3.2), A(12, 12, 10, -22, 22, 3.2), A(12, 12, 10, 158, 202, 3.2)),
        "Disco & funk/Edits" to listOf(C(6.8, 17.4, 2.6), C(17.2, 17.4, 2.6), L(8.4, 15.2, 16.5, 4), L(15.6, 15.2, 7.5, 4)),
        "Disco & funk/Funk & boogie" to listOf(star(12.6, 5, 8.8, 3.8)),
        "Trance & rave" to listOf(L(12, 19.5, 3.6, 8), L(12, 19.5, 8, 5), L(12, 19.5, 16, 5), L(12, 19.5, 20.4, 8)),
        "Trance & rave/Psytrance & psybient" to listOf(F(0.0, 17.0, 70) { 12 + (1 + it * .42) * cos(it) to 12 + (1 + it * .42) * sin(it) }),
        "Trance & rave/Old-school rave" to listOf(C(12, 12, 8.2), D(9.2, 9.6, 1.2), D(14.8, 9.6, 1.2), A(12, 12.4, 4.4, 15, 165)),
        "Trance & rave/Hardcore & gabber" to listOf(L(5, 5, 12, 10.5, 19, 5), L(5, 11, 12, 16.5, 19, 11), D(12, 20, 1.4)),
        "Jungle & D&B" to listOf(A(16.5, 16.5, 12.6, 178, 272), A(6.6, 6.6, 12.6, -2, 92), L(4.5, 19.5, 14, 10)),
        "Jungle & D&B/Drum & bass" to listOf(A(12, 8, 7.5, 0, 360, 2.8), L(4.5, 8, 4.5, 16), L(19.5, 8, 19.5, 16), A(12, 16, 7.5, 0, 180, 2.8)),
        "Bass & garage" to listOf(R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)),
        "Bass & garage/UK bass" to listOf(R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)),
        "Bass & garage/UK garage" to listOf(L(4, 19.5, 4, 8.5, 12, 4.2, 20, 8.5, 20, 19.5), L(7.8, 11.5, 16.2, 11.5), L(7.8, 15.5, 16.2, 15.5), L(7.8, 19.5, 16.2, 19.5)),
        "Bass & garage/Dubstep" to listOf(F(3.5, 20.5, 40) { it to 12 + (1.2 + (it - 3.5) * .42) * sin((it - 3.5) / 17 * 5 * PI) }),
        "Club" to listOf(C(12, 12, 3.4)) + (0..7).map { val a = it * PI / 4; L(12 + 6.2 * cos(a), 12 + 6.2 * sin(a), 12 + 9 * cos(a), 12 + 9 * sin(a)) },
        "Club/Footwork & juke" to listOf(L(3.8, 19.5, 8, 19.5, 8, 14.8, 12.2, 14.8, 12.2, 10.1, 16.4, 10.1, 16.4, 5.4, 20.4, 5.4)),
        "Club/Ballroom & Jersey" to listOf(A(12, 18, 12.4, 208, 332), L(12, 18.5, 2.6, 12.4), L(12, 18.5, 7.6, 7), L(12, 18.5, 16.4, 7), L(12, 18.5, 21.4, 12.4)),
        "Club/Latin & African club" to listOf(C(9, 8.8, 5), L(12.8, 12.4, 19.5, 19.5), D(7.4, 8, 0.9), D(10.4, 7.2, 0.9), D(9.4, 10.8, 0.9)),
        "Chill" to listOf(A(12, 12.5, 5.4, 180, 360), L(3.5, 12.5, 20.5, 12.5), L(6.5, 16.2, 17.5, 16.2), L(9.5, 19.8, 14.5, 19.8)),
        "Chill/Lo-fi" to listOf(L(5, 9.5, 16, 9.5, 16, 15.5, 13.5, 19, 7.5, 19, 5, 15.5, 5, 9.5), A(16, 13, 3, -90, 90), L(8.6, 3.8, 8.6, 6.4), L(12.4, 3.8, 12.4, 6.4)),
        "Chill/Trip-hop" to listOf(A(12, 12, 8, 40, 290), A(16, 9.4, 6.6, 73, 233)),
        "Ambient" to listOf(L(7, 5.5, 14, 5.5), L(4, 9.8, 20, 9.8), L(6.5, 14.1, 17, 14.1), L(10, 18.4, 18.5, 18.4)),
        "Ambient/Drone" to listOf(L(3.5, 12, 20.5, 12), A(12, 12, 5, 200, 340), A(12, 12, 5, 20, 160)),
        "Ambient/Berlin school" to listOf(sine(3.5, 20.5, 6.5, 1.9, 2), sine(3.5, 20.5, 12, 1.9, 2, 1.2), sine(3.5, 20.5, 17.5, 1.9, 2, 2.4)),
        "Jazz & soul" to listOf(B(4.5, 5.2, 8, 3.4, 9.6, 4.6, 9.8, 8, 10, 11, 9.4, 14, 10.4, 16.8, 11.4, 20.6, 17, 20.8, 17.6, 15.6, 17.8, 13.4, 17.6, 11.4, 18.8, 8.6), L(15.6, 8.6, 21, 8.6), D(13.4, 8.4, 1.2), D(13.6, 12.2, 1.2)),
        "Jazz & soul/Soul & R&B" to listOf(F(0.0, 2 * PI, 50) { 12 + 8 * sin(it) * sin(it) * sin(it) to 11.4 - (6.5 * cos(it) - 2.5 * cos(2 * it) - cos(3 * it) - .5 * cos(4 * it)) }),
        "Jazz & soul/UK & new jazz" to listOf(D(7.3, 17.6, 2.5), D(17.3, 15.6, 2.5), L(9.4, 17.6, 9.4, 6.4, 19.4, 4.2, 19.4, 15.6), L(9.4, 10, 19.4, 7.8)),
        "Hip-hop & beats" to listOf(R(4, 4, 6.6, 6.6), R(13.4, 4, 6.6, 6.6), R(4, 13.4, 6.6, 6.6), D(16.7, 16.7, 3)),
        "Hip-hop & beats/Beat tapes" to listOf(R(3.5, 6, 17, 12.5), C(8.6, 12, 1.9), C(15.4, 12, 1.9), L(8.5, 18.5, 9.6, 16, 14.4, 16, 15.5, 18.5)),
        "Rock, indie & folk" to listOf(B(12, 20.6, 8.2, 18.6, 3.8, 11, 3.8, 7.6, 3.8, 4.6, 8, 3.8, 12, 3.8, 16, 3.8, 20.2, 4.6, 20.2, 7.6, 20.2, 11, 15.8, 18.6, 12, 20.6), D(12, 9.4, 1.6)),
        "Rock, indie & folk/Folk & Americana" to listOf(L(12, 3.5, 6, 11, 9, 11, 4.5, 16.6, 19.5, 16.6, 15, 11, 18, 11, 12, 3.5), L(12, 16.6, 12, 20.5)),
        "Synth & vapor" to listOf(A(12, 12, 8.2, 150, 390), L(4.4, 12.2, 19.6, 12.2), L(5.3, 16.1, 18.7, 16.1), L(8.4, 19.8, 15.6, 19.8)),
        "Synth & vapor/Games & chiptune" to listOf(L(7.4, 7.6, 7.4, 16.4), L(3, 12, 11.8, 12), D(16, 14.6, 1.7), D(20, 10.2, 1.7)),
        "Global & reggae" to listOf(C(12, 12, 8.4), A(12, 12, 3.8, 0, 360, 8.4), L(3.6, 12, 20.4, 12)),
        "Global & reggae/Dub & reggae" to listOf(D(5.6, 12, 1.9), A(5.6, 12, 5.4, -52, 52), A(5.6, 12, 10, -48, 48), A(5.6, 12, 14.6, -40, 40)),
        "Experimental" to listOf(C(9.4, 9.4, 5.4), R(9.6, 9.6, 10, 10)),
        "Trance & rave/Breakcore" to listOf(L(3, 12, 6.6, 12, 8.8, 5, 12, 19.5, 14.6, 7.5, 16.8, 14.5, 18, 12, 21, 12)),
        "Trance & rave/Breaks" to listOf(A(10.6, 10.8, 7.6, 130, 310), L(5.7, 16.6, 10.2, 12.8, 9.4, 9.6, 15.5, 5), A(13.6, 13.4, 7.6, -50, 130), L(8.7, 19.2, 13.2, 15.4, 12.4, 12.2, 18.5, 7.6)),
        "Trance & rave/Hard house & bounce" to listOf(L(3.5, 20, 20.5, 20), F(4.0, 18.0, 40) { it to 17.4 - (if (it < 11) 11.0 * abs(sin(PI * (it + 3) / 14)) else 6.5 * abs(sin(PI * (it - 11) / 8))) }, D(19, 16.4, 1.9)),
        "Jungle & D&B/Halftime" to listOf(L(8.6, 4, 15.4, 4, 18.8, 20, 5.2, 20, 8.6, 4), L(12, 16, 18.6, 7), L(6.2, 16, 17.8, 16)),
        "Bass & garage/Future bass" to listOf(L(7, 4.8, 17, 4.8, 20.8, 10, 12, 20.6, 3.2, 10, 7, 4.8), L(3.2, 10, 20.8, 10), L(12, 20.6, 8.4, 10, 12, 4.8, 15.6, 10, 12, 20.6)),
        "Bass & garage/Grime & bassline" to listOf(A(12, 7.2, 3.6, 180, 360), L(8.4, 7.2, 8.4, 11.4), L(15.6, 7.2, 15.6, 11.4), A(12, 11.4, 3.6, 0, 180), A(12, 11.4, 7, 0, 180), L(12, 18.4, 12, 21)),
        "Club/Edits & bootlegs" to listOf(L(9.4, 7.5, 3.5, 7.5, 3.5, 16.5, 7.6, 16.5), L(14.6, 16.5, 20.5, 16.5, 20.5, 7.5, 16.4, 7.5), L(14.6, 3.5, 9.4, 20.5)),
        "Club/Deconstructed" to listOf(L(3.5, 9.5, 3.5, 3.5, 9.5, 3.5), L(15.5, 5, 21, 5, 21, 10.5), L(19.5, 15, 19.5, 20.5, 14, 20.5), L(8.5, 19, 3, 19, 3, 13.5), L(12, 7.8, 16.2, 12, 12, 16.2, 7.8, 12, 12, 7.8)),
        "Club/Hyperpop" to listOf(B(11, 4, 11.6, 9.6, 13.4, 11.4, 19, 12.6, 13.4, 13.8, 11.6, 15.6, 11, 21, 10.4, 15.6, 8.6, 13.8, 3, 12.6, 8.6, 11.4, 10.4, 9.6, 11, 4), L(19, 3.4, 19, 7.8), L(16.8, 5.6, 21.2, 5.6)),
        "Chill/New age & fourth world" to listOf(B(12, 4.6, 7.6, 9, 7.6, 14.4, 12, 18.6, 16.4, 14.4, 16.4, 9, 12, 4.6), B(6.6, 9.4, 3.4, 9.6, 3, 10, 3, 10, 3.4, 15.6, 7, 18.6, 12, 18.6), B(17.4, 9.4, 20.6, 9.6, 21, 10, 21, 10, 20.6, 15.6, 17, 18.6, 12, 18.6)),
        "Ambient/Modern classical" to listOf(R(3.8, 5, 16.4, 14.2), L(9.3, 13, 9.3, 19.2), L(14.7, 13, 14.7, 19.2), R(7.8, 5, 3, 8), R(13.2, 5, 3, 8)),
        "Jazz & soul/Fusion & jazz-funk" to listOf(D(7.4, 9.6, 2), B(7.4, 9.6, 5.4, 3.4, 16.6, 1.8, 16.6, 9.4, 16.6, 14.8, 11.4, 18.4, 6, 20.6), D(20.2, 7, 1.3), D(20.2, 12, 1.3)),
        "Jazz & soul/Spiritual jazz" to listOf(B(3, 13, 7, 7, 17, 7, 21, 13, 17, 19, 7, 19, 3, 13), C(12, 13, 2.8), L(12, 2.8, 12, 5.4), L(5.6, 4.6, 6.9, 6.9), L(18.4, 4.6, 17.1, 6.9)),
        "Rock, indie & folk/Indie & dream pop" to listOf(B(7, 18.4, 2, 18.4, 1.8, 11.8, 6.8, 11.4, 7, 5.4, 14.8, 4.6, 16, 10.2, 22, 9.8, 22.2, 18.4, 17, 18.4), L(17, 18.4, 7, 18.4)),
        "Rock, indie & folk/Metal & punk" to listOf(B(12.4, 3, 13, 7.6, 18.8, 9.8, 18.8, 14.8, 18.8, 18.6, 15.8, 20.8, 12, 20.8, 8.2, 20.8, 5.2, 18.6, 5.2, 14.8, 5.2, 12, 7, 10.6, 7.8, 8.2, 8.8, 9.8, 9.8, 10.2, 10.6, 10, 11.8, 7.8, 11.4, 5.4, 12.4, 3)),
        "Global & reggae/World & archives" to listOf(R(3.6, 4.6, 16.8, 4.8), L(5.4, 9.4, 5.4, 19.6, 18.6, 19.6, 18.6, 9.4), L(9.6, 13.6, 14.4, 13.6)),
        "Global & reggae/Middle East & Asia" to listOf(R(5.8, 5.8, 12.4, 12.4), L(12, 3.2, 20.8, 12, 12, 20.8, 3.2, 12, 12, 3.2)),
        "Global & reggae/Latin America" to listOf(L(3, 19.5, 3, 15.6, 6.4, 15.6, 6.4, 11.7, 9.6, 11.7, 9.6, 7.8, 14.4, 7.8, 14.4, 11.7, 17.6, 11.7, 17.6, 15.6, 21, 15.6, 21, 19.5, 3, 19.5), D(12, 3.8, 1.5)),
        "Global & reggae/Africa" to listOf(A(12, 5.8, 6.8, 0, 360, 2.2), L(5.2, 5.8, 9.8, 13.6, 8, 20.2, 16, 20.2, 14.2, 13.6, 18.8, 5.8)),
        "Synth & vapor/Dark & cold wave" to listOf(0.0, 60.0, 120.0).flatMap { turned(it, L(12, 3.2, 12, 20.8), L(9.6, 4.6, 12, 7, 14.4, 4.6), L(9.6, 19.4, 12, 17, 14.4, 19.4)) },
        "Synth & vapor/Synth-pop & synthwave" to listOf(L(3, 12, 21, 12), L(5.6, 12, 12, 4.4, 18.4, 12), L(12, 12, 12, 20.4), L(8.4, 12, 4.4, 20.4), L(15.6, 12, 19.6, 20.4), L(4.6, 16, 19.4, 16)),
        "Experimental/Electroacoustic" to listOf(C(12, 12, 8.6), C(12, 7.4, 1.9), C(8, 14.3, 1.9), C(16, 14.3, 1.9)),
        "Experimental/Noise & dark ambient" to listOf(star(12.0, 11, 8.6, 4.6)),
        "Experimental/IDM & braindance" to listOf(L(12, 3.6, 19.4, 7.8, 19.4, 16.2, 12, 20.4, 4.6, 16.2, 4.6, 7.8, 12, 3.6), L(4.6, 7.8, 12, 12, 19.4, 7.8), L(12, 12, 12, 20.4)),
    )
}
