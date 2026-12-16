import BPModel
import Testing
@testable import BPUI

@Test func queueMoveConvertsListDestination() {
    #expect(queueMove(from: [1], to: 4, count: 5)?.to == 3)   // down: List's offset is past the item
    #expect(queueMove(from: [3], to: 1, count: 5)?.to == 1)   // up
    #expect(queueMove(from: [2], to: 3, count: 5) == nil)     // lands where it was
    #expect(queueMove(from: [2], to: 2, count: 5) == nil)
    #expect(queueMove(from: [0, 1], to: 4, count: 5) == nil)  // one item only
    #expect(queueMove(from: [0], to: 5, count: 5)?.to == 4)
}

@Test func misfitReasonIsCleaned() {
    #expect(Misfit.reason("   ") == nil)
    #expect(Misfit.reason("") == nil)
    #expect(Misfit.reason("  too \n\t much   space ") == "too much space")
    #expect(Misfit.reason("a\u{200B}b\u{202E}c") == "abc")          // zero-width and direction marks are not drawn
    #expect(Misfit.reason("a\u{00A0}b\u{2028}c") == "a b c")         // every kind of space is one space
    #expect(Misfit.reason(String(repeating: "x", count: 400))?.utf16.count == 300)
    // never half a surrogate pair at the cut
    let cut = Misfit.reason(String(repeating: "x", count: 299) + "😀")
    #expect(cut == String(repeating: "x", count: 299))
}

@Test func coverLineSaysWhatIsKnown() {
    #expect(coverLine(nil, nil) == nil)
    #expect(coverLine(nil, Buyers(fanIds: [1], complete: true)) == "1 buyer")
    #expect(coverLine(nil, Buyers(fanIds: Array(0..<1200), complete: false)) == "1,200+ buyers")
    #expect(coverLine(nil, Buyers(fanIds: Array(0..<312), complete: true)) == "312 buyers")
}

@Test func smallFormatters() {
    #expect(trackTime(0) == "–")
    #expect(trackTime(61) == "1:01")
    #expect(radios(1) == "1 radio")
    #expect(radios(1204) == "1,204 radios")
}
