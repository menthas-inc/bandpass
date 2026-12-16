package dev.bandpass.ui

import androidx.compose.ui.graphics.toArgb
import dev.bandpass.feed.Kinds
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

/** Spec 034: the covers, against numbers the approved design's own generator gave. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CoversTest {
    private val bass = Kinds.place("Bass & garage", "UK bass")

    @Test fun aSeedGivesTheDesignsOwnNumbers() {
        val c = Chance(11746 * 7919)
        assertEquals(listOf(0.085815, 0.548197, 0.938105), List(3) { Math.round(c.next() * 1e6) / 1e6 })
        assertEquals(4.8461, Cover.of(11746, bass).jitter, 1e-4)
    }

    @Test fun aRadioKeepsItsCoverAndAnotherHasItsOwn() {
        val a = Cover.of(11746, bass).draw(60)
        assertTrue(a.sameAs(Cover.of(11746, bass).draw(60)))
        assertFalse(a.sameAs(Cover.of(11747, bass).draw(60)))
        // The mark's ink stands on it: the speaker's frame, left of centre, is far lighter than the ground.
        val frame = a.getPixel(19, 30); val ground = Cover.of(11746, bass).ground.toArgb()
        assertTrue(android.graphics.Color.luminance(frame) > 10 * android.graphics.Color.luminance(ground))
    }

    /** Spec 037: near graphite. The kind's hue is a breath in the greys, never a colour that pops out of the page. */
    @Test fun aCoverIsNearGraphite() {
        for (hue in Kinds.ALL) {
            val a = Cover.of(11746, Kinds.place(hue.name, "")).draw(60)
            val most = (0 until 3600).maxOf { i -> a.getPixel(i % 60, i / 60).let { p -> maxOf(p shr 16 and 255, p shr 8 and 255, p and 255) - minOf(p shr 16 and 255, p shr 8 and 255, p and 255) } }
            assertTrue("${hue.name}: $most", most <= 16)
        }
    }

    /** The server's sort and the phone's tree name the same sixteen kinds, and no mark is for a subgroup that is not there. */
    @Test fun everyKindOfTheServersSortIsDrawn() {
        val sorted = Json.parseToJsonElement(File(System.getProperty("user.dir"), "../../server/scene-kinds.json").readText()).jsonObject.keys
        assertEquals(Kinds.ALL.map { it.name }.toSet(), sorted.map { it.substringBefore('/') }.toSet())
        assertEquals(emptySet<String>(), Marks.all.keys.filter { '/' in it }.toSet() - sorted)
        assertEquals(emptyList<String>(), Kinds.ALL.map { it.name }.filter { it !in Marks.all })
        assertEquals(16, Kinds.ALL.map { it.hue }.distinct().size)
    }
}
