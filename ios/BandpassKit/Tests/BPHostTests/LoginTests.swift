import Foundation
import Testing
import BPModel
@testable import BPHost

// ENG-22: the login check (new in Swift as a function; Android kept it in LoginActivity).
@Suite struct LoginCheckTests {
    @Test func aGoodSummaryLogsThePersonInAfterTheReload() async {
        let session = Session()
        let order = Box<[String]>([])
        let body = Fixtures.text("collection-summary.json")
        let ok = await LoginCheck.run(reload: { order.value.append("reload") }, call: { r in order.value.append(r.path); return reply(body) }, session: session)
        #expect(ok)
        #expect(order.value == ["reload", "/api/fan/2/collection_summary"])
        guard case .in(let id) = session.current, id > 0 else { Issue.record("not logged in"); return }
    }

    @Test func aLoggedOutAnswerLeavesTheScreenOpenAndTheSessionAlone() async {
        let session = Session()
        #expect(await LoginCheck.run(reload: {}, call: { _ in reply(#"{"error":true}"#) }, session: session) == false)
        #expect(session.current == .unknown)
    }
}

@MainActor @Suite struct LoginControllerTests {
    private let bandcamp = URL(string: "https://bandcamp.com/someone/feed")!

    @Test func oneCheckAtATimeAndNoneAfterTheFirstSuccess() async {
        let runs = Counter()
        let gate = Latch()
        let c = LoginController(check: { runs.n += 1; await gate.wait(); return runs.n >= 2 })
        c.pageFinished(URL(string: "https://bandcamp.com/login")!)
        #expect(runs.n == 0, "the login page itself is never checked")
        c.pageFinished(bandcamp); c.pageFinished(bandcamp)
        while runs.n == 0 { await Task.yield() }
        #expect(runs.n == 1, "a check was already running")
        gate.open(); while runs.n < 1 || gate.waiting { await Task.yield() }
        await Task.yield(); await Task.yield()
        #expect(!c.done)
        c.pageFinished(bandcamp) // the first failed: a later page checks again
        while runs.n < 2 { await Task.yield() }
        for _ in 0..<20 { await Task.yield() }
        #expect(c.done)
        c.pageFinished(bandcamp)
        for _ in 0..<20 { await Task.yield() }
        #expect(runs.n == 2)
    }

    @Test func backFollowsTheViewsHistoryOnlyWhenThereIsSome() {
        let c = LoginController(check: { false })
        let went = Counter()
        c.goBackAction = { went.n += 1 }
        c.goBack(); #expect(went.n == 0)
        c.setCanGoBack(true); c.goBack(); #expect(went.n == 1)
    }
}

/// Holds a check until the test lets it through, once.
@MainActor final class Latch {
    private var opened = false
    private var conts: [CheckedContinuation<Void, Never>] = []
    var waiting: Bool { !conts.isEmpty }
    func wait() async { if !opened { await withCheckedContinuation { conts.append($0) } } }
    func open() { opened = true; conts.forEach { $0.resume() }; conts = [] }
}
