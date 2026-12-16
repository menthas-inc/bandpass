import Foundation
import Testing
import BPModel
@testable import BPLogic

/// SceneFilterTest.kt: spec 033 P2: the phone's scene filter, the web's rules (W4).
@Suite struct SceneFilterTests {
    let mine = (0..<12).map { MyScene(id: 100 + Int64($0), name: "Scene \($0)", count: 0) }

    @Test func keepsEverythingWithNoneOnAnyOfSeveralAndNotInYourScenes() {
        let cuts = ["a1": 100, "a2": 101, "a3": 102, "a4": 0, "t8": 0, "t9": 101]
        let keys = ["a1", "a2", "a3", "a4", "t8", "t9", "a99"]
        #expect(keys.allSatisfy { SceneFilter.keeps($0, cuts, []) })
        #expect(keys.filter { SceneFilter.keeps($0, cuts, ["s100", "s101"]) } == ["a1", "a2", "t8", "t9", "a99"])
        #expect(keys.filter { SceneFilter.keeps($0, cuts, ["s100", "s101", SceneFilter.none]) } == ["a1", "a2", "a4", "t8", "t9", "a99"])
    }

    @Test func drawsTheLargestEightThenMoreAndNotInYourScenesLast() {
        var cuts: [String: Int] = [:], keys: [String] = []
        var n = 0
        for i in 0..<12 { for _ in 0..<(12 - i) { let k = "a\(n)"; n += 1; cuts[k] = 100 + i; keys.append(k) } }
        keys += ["a900", "a901"]; cuts["a900"] = 0; cuts["a901"] = 0
        let (g, order) = SceneFilter.rows(mine, cuts, keys, [], [], expanded: false)
        #expect(g!.rows.map { "\($0.id):\($0.count)" } == ["s100:12", "s101:11", "s102:10", "s103:9", "s104:8", "s105:7", "s106:6", "s107:5", "none:2"])
        #expect(g!.rows.first?.label == "Scene 0"); #expect(g!.rows.last?.label == "Not in your scenes")
        #expect(g!.more == 4)
        #expect(SceneFilter.rows(mine, cuts, keys, ["s111"], order, expanded: false).0!.rows.contains { $0.id == "s111" && $0.on })
        #expect(SceneFilter.rows(mine, cuts, keys, [], order, expanded: true).0!.rows.count == 13)
    }

    @Test func aDrawnSceneKeepsItsPlaceAsTheListGrows() {
        let cuts = ["a1": 100, "a2": 100, "a3": 101, "a4": 102, "a5": 102, "a6": 102]
        let (_, first) = SceneFilter.rows(mine, cuts, ["a1", "a2", "a3"], [], [], expanded: false)
        #expect(first == ["s100", "s101"])
        let (g, _) = SceneFilter.rows(mine, cuts, ["a3", "a4", "a5", "a6"], [], first, expanded: false)
        #expect(g!.rows.map { "\($0.id):\($0.count)" } == ["s100:0", "s101:1", "s102:3"])
    }

    @Test func nothingDrawnWhenEverythingIsUnderNoneOrTheFanHasNoScenesOrNothingIsAnswered() {
        #expect(SceneFilter.rows(mine, ["a1": 0], ["a1"], [], [], expanded: false).0 == nil)
        #expect(SceneFilter.rows([], ["a1": 100], ["a1"], [], [], expanded: false).0 == nil)
        #expect(SceneFilter.rows(mine, [:], ["a1"], [], [], expanded: false).0 == nil)
    }

    @Test func saysWhatIsKeptInOneClause() {
        #expect(SceneFilter.clause(18, 60, [], mine) == nil)
        #expect(SceneFilter.clause(18, 60, ["s100"], mine) == "18 of 60 in Scene 0")
        #expect(SceneFilter.clause(24, 60, ["s100", "s101"], mine) == "24 of 60 in 2 scenes")
        #expect(SceneFilter.clause(27, 60, ["s100", "s101", SceneFilter.none], mine) == "27 of 60 in 2 scenes, or none of yours")
        #expect(SceneFilter.clause(9, 60, [SceneFilter.none], mine) == "9 of 60 not in your scenes")
        #expect(SceneFilter.clause(1_200, 4_000, ["s100", SceneFilter.none], mine) == "1,200 of 4,000 in Scene 0, or none of yours")
        #expect(!SceneFilter.keeps("a1", ["a1": 100], ["s101"]))
        #expect(SceneOn(cuts: ["a1": 100], on: ["s101"]).keeps("a2")); #expect(!SceneOn(cuts: ["a1": 100], on: ["s101"]).keeps("a1"))
    }
}
