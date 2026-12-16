import Testing
import BPModel
@testable import BPSync

/// Spec 033 P1: `POST /scenes/album` on the wire, the web's refusals (W1): each asked key's scene cut, 0 for under none. Ported from SceneAlbumWireTest.kt.
@Suite struct SceneAlbumWireTests {
    let asked: Set<String> = ["a1", "a2", "t3"]
    func answer(_ rows: String, _ builtAt: String = "1796202000") -> String { #"{"built_at":\#(builtAt),"keys":[\#(rows)]}"# }

    @Test func eachKeyIsItsCutOrNone() {
        #expect(Wire.scenePage(answer(#"{"key":"a1","status":"placed","leaf":9,"cut":70},{"key":"a2","status":"unplaced"},{"key":"t3","status":"unknown"}"#), asked: asked)
                == TastePage(builtAt: 1_796_202_000, scores: ["a1": 70, "a2": 0, "t3": 0]))
        #expect(Wire.scenePage(answer(""), asked: asked) == TastePage(builtAt: 1_796_202_000, scores: [:]))
    }

    // The atlas as ml/jobs/scenes2.py writes it: built_at in milliseconds, node ids from 0, so an album can sit on leaf 0.
    @Test func theAtlasShapeIsRead() {
        #expect(Wire.scenePage(answer(#"{"key":"a1","status":"placed","leaf":0,"cut":70},{"key":"a2","status":"placed","leaf":5},{"key":"t3","status":"unknown"}"#, "1796202000123"), asked: asked)
                == TastePage(builtAt: 1_796_202_000_123, scores: ["a1": 70, "a2": 0, "t3": 0]))
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        let bads = [
            answer(#"{"key":"a9","status":"placed","cut":1}"#),           // a key that was not asked
            answer(#"{"key":"a1","status":"maybe"}"#), answer(#"{"key":"a1"}"#),
            answer(#"{"key":"a1","status":"placed","cut":0}"#), answer(#"{"key":"a1","status":"placed","cut":"7"}"#), answer(#"{"key":"a1","status":"placed","cut":1.5}"#), answer(#"{"key":"a1","status":"placed","cut":-3}"#),
            answer(#"["a1",7]"#), answer(#"{"key":"a1","status":"placed"}"#, "0"), answer(#"{"key":"a1","status":"placed"}"#, "4102444800001"), answer(#"{"key":"a1","status":"placed","leaf":-1}"#),
            #"{"keys":[]}"#, #"{"built_at":1796202000}"#, "nonsense",
        ]
        for bad in bads { #expect(Wire.scenePage(bad, asked: asked) == nil, "\(bad)") }
    }
}
