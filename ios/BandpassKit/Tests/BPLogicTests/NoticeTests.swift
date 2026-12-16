import Foundation
import Testing
@testable import BPLogic

/// NoticeTest.kt: the person, 2026-11-03: the error message never went away. (The tap that hides a message is the screen's own: no test here.)
@Suite struct NoticeTests {
    @Test func anErrorHidesItselfAfterFiveSeconds() async {
        let clock = ManualClock(), hidden = Box(0)
        let result = Task { await Notice.brief(dismissed: "dismissed", hide: { hidden.update { $0 += 1 } }, sleep: { try await clock.sleep($0) }) {
            try? await Task.sleep(for: .seconds(3_600)); return "shown"
        } }
        #expect(await eventually { clock.waiting == 1 })
        clock.advance(by: 4_999)
        #expect(hidden.value == 0)
        clock.advance(by: 1)
        #expect(await result.value == "dismissed"); #expect(hidden.value == 1)
        #expect(clock.now == Notice.ms)
    }

    @Test func aPressOnTheActionAnswersItAndLeavesNoTimerBehind() async {
        let clock = ManualClock(), hidden = Box(0)
        let got = await Notice.brief(dismissed: "dismissed", hide: { hidden.update { $0 += 1 } }, sleep: { try await clock.sleep($0) }) { "Retry" }
        #expect(got == "Retry"); #expect(hidden.value == 0); #expect(await eventually { clock.waiting == 0 })
    }
}
