package dev.bandpass.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Spec 033 P1: `POST /scenes/album` on the wire, the web's refusals (W1): each asked key's scene cut, 0 for under none. */
class SceneAlbumWireTest {
    private val asked = setOf("a1", "a2", "t3")
    private fun answer(rows: String, builtAt: String = "1796202000") = """{"built_at":$builtAt,"keys":[$rows]}"""

    @Test fun eachKeyIsItsCutOrNone() {
        assertEquals(
            TastePage(1_796_202_000, mapOf("a1" to 70, "a2" to 0, "t3" to 0)),
            Wire.scenePage(answer("""{"key":"a1","status":"placed","leaf":9,"cut":70},{"key":"a2","status":"unplaced"},{"key":"t3","status":"unknown"}"""), asked),
        )
        assertEquals(TastePage(1_796_202_000, emptyMap()), Wire.scenePage(answer(""), asked))
    }

    @Test fun anAnswerOfAnotherShapeIsNoAnswer() {
        for (bad in listOf(
            answer("""{"key":"a9","status":"placed","cut":1}"""),           // a key that was not asked
            answer("""{"key":"a1","status":"maybe"}"""), answer("""{"key":"a1"}"""),
            answer("""{"key":"a1","status":"placed","cut":0}"""), answer("""{"key":"a1","status":"placed","cut":"7"}"""), answer("""{"key":"a1","status":"placed","cut":1.5}"""), answer("""{"key":"a1","status":"placed","cut":-3}"""),
            answer("""["a1",7]"""), answer("""{"key":"a1","status":"placed"}""", "0"), answer("""{"key":"a1","status":"placed"}""", "4102444801"),
            """{"keys":[]}""", """{"built_at":1796202000}""", "nonsense",
        )) assertNull(bad, Wire.scenePage(bad, asked))
    }
}
