import Foundation
import Testing
import BPModel
@testable import BPLogic

/// KindsTest.kt: spec 034 AC-2, AC-3: the tree of radios and the three to discover.
@Suite struct KindsTests {
    let house = Kinds.all.first { $0.name == "House" }!
    func e(_ id: Int64, _ kind: String, _ sub: String, _ size: Int64, tier: Int = 0, mixed: Bool = false) -> SceneEntry {
        SceneEntry(id: id, name: "R\(id)", sentence: "", aliases: [], tier: tier, size: size, place: Kinds.place(kind, sub), mixed: mixed)
    }
    var index: [SceneEntry] {
        [e(1, "House", "Deep house", 10), e(2, "House", "Deep house", 30), e(3, "House", "Deep house", 20), e(4, "House", "Deep house", 900, tier: 1), e(5, "House", "Lo-fi", 5),
         e(6, "House", "Lo-fi", 50, tier: 1, mixed: true), e(7, "Chill", "Trip-hop", 5), e(8, "Ambient", "Drone", 5), e(9, "Polka", "Zydeco", 5), e(10, "Chill", "Trip-hop", 5, mixed: true)]
    }
    let mine = [MyScene(id: 3, name: "R3", count: 12), MyScene(id: 6, name: "R6", count: 4)]

    @Test func aKindListsYoursThenItsSubgroupsLargestFirstOrdinaryBeforeOneLabel() {
        let v = Kinds.page(index, mine, house, nil)
        #expect(v.count == 5)                                                                // the catch-all is not browsed, nor counted
        #expect(v.subs.map { "\($0.0):\($0.1)" } == ["Deep house:4", "Lo-fi:1"])
        #expect(v.yours.map { [$0.id, Int64($0.count)] } == [[3, 12]])
        #expect(v.sections.map { $0.hits.map(\.id) } == [[2, 1], [5]])
    }

    @Test func aChipNarrowsThePageAndKeepsTheOthersToPress() {
        let v = Kinds.page(index, mine, house, "Deep house")
        #expect(v.subs.map { "\($0.0):\($0.1)" } == ["Deep house:4", "Lo-fi:1"])
        #expect(v.sections.count == 1 && v.sections[0].hits.map(\.id) == [2, 1, 4])
        #expect(Kinds.page(index, mine, house, "Lo-fi").yours.map(\.id) == [])
    }

    @Test func yoursIsCutToTwoUnderAllAndWholeUnderItsOwnChip() {
        let own = [MyScene(id: 2, name: "R2", count: 9), MyScene(id: 1, name: "R1", count: 8), MyScene(id: 5, name: "R5", count: 7)]
        let all = Kinds.page(index, own, house, nil)
        #expect(all.yours.map(\.id) == [2, 1]); #expect(all.own == 3)
        let v = Kinds.page(index, own, house, Kinds.yours)
        #expect(v.yours.map(\.id) == [2, 1, 5]); #expect(v.sections.isEmpty)
        // What the cut leaves out of Yours is not lost from its subgroup's page.
        #expect(Kinds.page(index, own, house, "Deep house").yours.map(\.id) == [2, 1])
    }

    @Test func aRadioTheSortDoesNotKnowIsExperimental() {
        #expect(Kinds.place("Polka", "Zydeco").kind.name == "Experimental")
        #expect(Kinds.rows(index, mine, "Listening").first { $0.kind.name == "Experimental" }?.hits.map(\.id) == [9])
    }

    @Test func aGroupIsItsEightKindsEachWithYoursFirst() {
        let rows = Kinds.rows(index, mine, "Dance")
        #expect(rows.count == 8); #expect(rows[0].kind == house && rows[0].count == 5)
        #expect(rows[0].hits.map(\.id) == [3, 2, 1, 5, 4])
        #expect(Kinds.all.count == 16)
        #expect(Kinds.all.map(\.hue) == [35, 245, 270, 85, 355, 135, 200, 313, 180, 222, 60, 108, 10, 158, 335, 292])
        #expect(Kinds.groups == ["Dance", "Listening"])
    }

    @Test func discoverHoldsNothingOwnedPlayedMixedOrOneLabelsAndAKindOnce() {
        let idx = index
        for seed in 0..<50 {
            var g = SplitMix64(seed: UInt64(seed))
            let got = Kinds.discover(idx, mine, played: [1], random: &g)
            #expect(got.count == 3)
            #expect(got.allSatisfy { ![1, 3, 4, 6, 10].contains($0) }, "\(got)")
            #expect(Set(got.map { id in idx.first { $0.id == id }!.place.kind }).count == 3)
        }
        let draws = Set((0...50).map { s -> [Int64] in var g = SplitMix64(seed: UInt64(s)); return Kinds.discover(idx, [], played: [], random: &g) })
        #expect(draws.count > 1)
    }

    @Test func onlyAPressThatStartsSomethingCounts() {
        #expect([Scenes.starts("a1", nil, false), Scenes.starts("a1", "a2", false), Scenes.starts("a1", "a1", false), Scenes.starts("a1", "a1", true)] == [true, true, false, true])
    }

    /// AC-1: the most started first, then the last started; a radio the atlas no longer has is left out.
    @Test func theUsualAreTheMostStartedThatAreStillThere() {
        let plays = [ScenePlay(sceneId: 1, plays: 2, lastAt: 5), ScenePlay(sceneId: 77, plays: 9, lastAt: 9), ScenePlay(sceneId: 3, plays: 2, lastAt: 8), ScenePlay(sceneId: 8, plays: 4, lastAt: 1)]
        #expect(Scenes.usual(index, mine, plays).map { [$0.0.id, Int64($0.1)] } == [[8, 4], [3, 2], [1, 2]])
        #expect(Scenes.usual(index, mine, plays)[1].0.count == 12)
        #expect(Scenes.usual(index, mine, plays, most: 1).count == 1)
    }
}
