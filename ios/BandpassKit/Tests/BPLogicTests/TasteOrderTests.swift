import Foundation
import Testing
import BPModel
@testable import BPLogic

/// TasteOrderTest.kt: My collection's two tabs share one screen: Your taste's line and press belong to the tab that pressed (live pass, 2026-12-03).
@Suite struct TasteOrderTests {
    /// An answer a test holds back until it chooses.
    final class Held: @unchecked Sendable {
        private let lock = NSLock()
        private var waiter: CheckedContinuation<Tasted, Never>?
        private var early: Tasted?
        func wait() async -> Tasted {
            await withCheckedContinuation { c in
                lock.lock(); defer { lock.unlock() }
                if let e = early { c.resume(returning: e) } else { waiter = c }
            }
        }
        func complete(_ t: Tasted) { lock.lock(); let w = waiter; waiter = nil; if w == nil { early = t }; lock.unlock(); w?.resume(returning: t) }
    }

    @Test func aTasteLineStaysWithTheListWhosePressMadeIt() async {
        let order = TasteOrder(TasteScores { _ in Tasted.none })
        await order.switchTo(owner: "Wishlist")
        await order.choose(fan: 1, keys: ["a1"], apply: {}).value
        #expect(await order.note.line == Taste.notBuilt)
        await order.switchTo(owner: "Owned")
        #expect(await order.note == TasteNote())
        await order.choose(fan: 1, keys: ["a1"], apply: {}).value
        #expect(await order.note.line == Taste.notBuilt)
    }

    @Test func anAnswerThatLandsAfterTheTabChangedOrdersNeitherList() async {
        let answer = Held(), applied = Box<[String]>([])
        let order = TasteOrder(TasteScores { _ in await answer.wait() })
        await order.switchTo(owner: "Wishlist")
        let press = await order.choose(fan: 1, keys: ["a1"]) { applied.update { $0.append("Wishlist") } }
        #expect(await order.note.line == Taste.asking)
        await order.switchTo(owner: "Owned")
        answer.complete(.ok(TastePage(builtAt: 1_700_000_000, scores: ["a1": 500])))
        await press.value
        #expect(applied.value.isEmpty)
        #expect(await order.note == TasteNote())                                             // neither asking nor the old answer's line
    }

    @Test func aPressThatScoredSomethingAppliesTheOrderAndAnyOtherOrderClearsIt() async {
        let applied = Box(0)
        let order = TasteOrder(TasteScores { keys in .ok(TastePage(builtAt: 5, scores: Dictionary(uniqueKeysWithValues: keys.map { ($0, 100) }))) })
        await order.switchTo(owner: "Owned")
        await order.choose(fan: 1, keys: ["a1", "a2"]) { applied.update { $0 += 1 } }.value
        #expect(applied.value == 1); #expect(await order.note.scored == 2)
        await order.clear()
        #expect(await order.note == TasteNote())
    }
}
