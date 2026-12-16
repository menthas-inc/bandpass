import Foundation
import Testing
import BPModel
@testable import BPLogic

/// SearchTest.kt: search (feature spec item 9, AC-15): 300 ms after the last keystroke, from two characters, one in flight.
@Suite struct SearchTests {
    let hit = SearchHit(kind: .album, id: 1, name: "x", bandId: 2, bandName: "y", albumId: 0, artId: 0, imageId: 0)

    @Test func typingQuicklyMakesOneRequestForTheLastText() async {
        let clock = ManualClock(), asked = Box<[String]>([]), hit = hit
        let q = SearchQuery(sleep: { try await clock.sleep($0) }) { text, filter in asked.update { $0.append("\(text)|\(filter)") }; return .ok([hit]) }
        let text = "four tet"
        for i in 1...text.count {
            await q.type(String(text.prefix(i)))
            if i >= 2 { #expect(await eventually { clock.waiting == 1 }) }                  // one character asks nothing
            if i < text.count { clock.advance(by: 80) }
        }
        clock.advance(by: 299)
        #expect(asked.value.isEmpty)
        clock.advance(by: 1)
        #expect(await eventually { await q.state.asked })
        #expect(asked.value == ["four tet|all"])
        #expect(await q.state.hits == [hit])
    }

    @Test func oneCharacterAsksNothing() async {
        let clock = ManualClock(), asked = Box<[String]>([])
        let q = SearchQuery(sleep: { try await clock.sleep($0) }) { text, _ in asked.update { $0.append(text) }; return .ok([]) }
        await q.type("f")
        for _ in 0..<50 { await Task.yield() }
        clock.advance(by: 1_000)
        for _ in 0..<50 { await Task.yield() }
        #expect(asked.value.isEmpty); #expect(clock.waiting == 0)
        #expect(await q.state.text == "f"); #expect(await q.state.asked == false)
    }

    @Test func aNewerKeystrokeCancelsTheRequestInFlight() async {
        let clock = ManualClock(), finished = Box<[String]>([])
        let q = SearchQuery(sleep: { try await clock.sleep($0) }) { text, _ in
            if text == "bur" { try? await Task.sleep(for: .seconds(3_600)); return .ok([]) }   // in flight, never answering, until cancelled
            finished.update { $0.append(text) }; return .ok([])
        }
        await q.type("bur")
        #expect(await eventually { clock.waiting == 1 })
        clock.advance(by: 300)
        #expect(await eventually { await q.state.busy })                                    // in flight
        await q.type("burial")
        #expect(await eventually { clock.waiting == 1 })
        clock.advance(by: 300)
        #expect(await eventually { finished.value == ["burial"] })
        #expect(await eventually { await !q.state.busy })
        #expect(finished.value == ["burial"])
    }

    @Test func aChipAsksAgainAtOnceWithItsFilter() async {
        let clock = ManualClock(), asked = Box<[Search.Filter]>([])
        let q = SearchQuery(sleep: { try await clock.sleep($0) }) { _, f in asked.update { $0.append(f) }; return .ok([]) }
        await q.type("warp")
        #expect(await eventually { clock.waiting == 1 }); clock.advance(by: 300)
        #expect(await eventually { asked.value == [.all] })
        await q.chip(.labels)
        #expect(await eventually { asked.value == [.all, .labels] })
    }

    @Test func aFailureIsKeptAndANewTypingClearsHits() async {
        let clock = ManualClock(), hit = hit
        let q = SearchQuery(sleep: { try await clock.sleep($0) }) { text, _ in text == "fail" ? .fail(.network) : .ok([hit]) }
        await q.type("fail"); #expect(await eventually { clock.waiting == 1 }); clock.advance(by: 300)
        #expect(await eventually { await q.state.failure == .network })
        #expect(await q.state.asked)
        await q.type("f")
        #expect(await q.state == SearchState(text: "f"))
    }
}
