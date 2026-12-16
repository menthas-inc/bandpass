import BPModel
import Testing
@testable import BPUI

@Suite("Lists helpers") struct ListsKitTests {
    @Test func namesAreCleanedLikeTheSync() {
        #expect(Lists.cleanName("  Late night  ") == "Late night")
        #expect(Lists.cleanName("a\u{0007}b\u{200B}c") == "abc")
        #expect(Lists.cleanName("   ") == nil)
        #expect(Lists.cleanName("\u{0000}") == nil)
        #expect(Lists.cleanName(String(repeating: "x", count: 150))?.count == 100)
    }

    @Test func trackCounts() {
        #expect(Lists.tracks(1) == "1 track")
        #expect(Lists.tracks(0) == "0 tracks")
        #expect(Lists.tracks(1234) == "1,234 tracks")
    }

    @Test func yearIsUTC() {
        // 2024-01-01 00:00:00 UTC is still 2023 in New York.
        #expect(Lists.year(1_704_067_200) == "2024")
        #expect(Lists.year(1_704_067_199) == "2023")
        #expect(Lists.year(0) == nil)
    }

    @Test func dragDestinationsCountTheGapBeforeARow() {
        #expect(Lists.moveTarget(from: 0, to: 2) == 1)
        #expect(Lists.moveTarget(from: 2, to: 0) == 0)
        #expect(Lists.moveTarget(from: 1, to: 1) == 1)
        #expect(Lists.moveTarget(from: 0, to: 3) == 2)
    }

    @Test func movedReordersOrSaysNothingMoves() {
        #expect(Lists.moved(["a", "b", "c"], 0, 2) == ["b", "c", "a"])
        #expect(Lists.moved(["a", "b", "c"], 2, 0) == ["c", "a", "b"])
        #expect(Lists.moved(["a", "b", "c"], 1, 1) == nil)
        #expect(Lists.moved(["a", "b", "c"], 0, 3) == nil)
    }

    @Test func randomTakesANewShuffleEachPress() {
        var picked = [Int64]()
        let sel = ListSelection(order: .random, seed: 5)
        for _ in 0..<2 {
            let item = sel.orderItems(position: "Purchase order") { f in picked.append(f(sel).seed) }.first { $0.name == "Random" }!
            item.run()
        }
        #expect(picked.count == 2 && picked.allSatisfy { $0 != 5 && $0 > 0 })
    }

    @Test func pressingTheChosenOrderReverses() {
        var out: ListSelection?
        let sel = ListSelection(order: .supporters)
        sel.orderItems(position: "Purchase order") { f in out = f(sel) }.first { $0.name == "Supporters" }!.run()
        #expect(out?.reversed == true && out?.order == .supporters)
        sel.orderItems(position: "Purchase order") { f in out = f(sel) }.first { $0.name == "Purchase order" }!.run()
        #expect(out?.order == .position && out?.reversed == false)
    }

    @Test func chipsToggleTheirFilter() {
        var out: ListSelection?
        let sel = ListSelection()
        let chips = sel.chips(names: [("Albums only", 6, \ListSelection.albumsOnly)]) { f in out = f(sel) }
        #expect(chips.first?.on == false)
        chips[0].toggle()
        #expect(out?.albumsOnly == true)
        let on = ListSelection(albumsOnly: true)
        on.chips(names: [("Albums only", 6, \ListSelection.albumsOnly)]) { f in out = f(on) }[0].toggle()
        #expect(out?.albumsOnly == false)
    }
}
