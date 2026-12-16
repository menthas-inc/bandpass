import Foundation
import Testing
@testable import BPLogic

/// ListPositionTest.kt, the pure part: the person, 2026-11-03: a list jumped to the top on every return, because its rows arrive a moment after the screen does.
@Suite struct ListPositionTests {
    @Test func aListComesBackToItsPlaceOnceItsRowsArrive() {
        let store = ListPositions()
        var first = ListPlace(key: "test-a", positions: store)
        #expect(first.update(ready: true) == nil)                                            // nothing held yet
        first.scrolled(ListPosition(40, 3))
        var back = ListPlace(key: "test-a", positions: store)                                // back on the screen, rows not here yet
        #expect(back.update(ready: false) == nil)
        back.scrolled(ListPosition(0, 0))                                                    // the top of an empty list overwrites nothing
        #expect(back.update(ready: true) == ListPosition(40, 3))
        #expect(back.update(ready: true) == nil)                                             // put back once
    }

    @Test func eachListKeepsItsOwnPlace() {
        let store = ListPositions()
        var b = ListPlace(key: "test-b", positions: store)
        _ = b.update(ready: true); b.scrolled(ListPosition(30))
        var c = ListPlace(key: "test-c", positions: store)
        #expect(c.update(ready: true) == nil)
        #expect(store.place("test-b") == ListPosition(30))
    }
}
