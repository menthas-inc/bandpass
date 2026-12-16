import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/session/LoginRulesTest.kt (6) and T/session/WhoTest.kt (3); the Session store and Net are new in Swift and get one case each.
@Suite struct LoginRulesTests {
    private func d(_ url: String) -> LoginRules.Go { LoginRules.decide(URL(string: url)!) }

    @Test func whatTheAppShows() {
        // Spec 037: the impl-spec's table, row by row.
        func shows(_ s: SessionState, _ ever: Bool, _ listening: Bool = false) -> LoginRules.Shows { LoginRules.shows(s, everRefreshed: ever, listening: listening) }
        #expect(shows(.in(fanId: 1), false) == .full && shows(.in(fanId: 1), true) == .full && shows(.in(fanId: 1), true, true) == .full)
        #expect(shows(.unknown, true) == .full)
        #expect(shows(.unknown, false) == .guest && shows(.lapsed, false) == .guest)
        #expect(shows(.lapsed, true) == .logInAgain)
        #expect(shows(.lapsed, true, true) == .guest)
    }

    @Test func bandcampStaysIn() {
        #expect(d("https://bandcamp.com/login") == .stay)
        #expect(d("https://bandcamp.com/someone/feed") == .stay)
    }

    @Test func captchaStaysIn() { #expect(d("https://www.google.com/recaptcha/api2/anchor?k=x") == .stay) }

    @Test func otherSitesOpenInTheBrowser() {
        #expect(d("https://www.google.com/search?q=x") == .browser)
        #expect(d("https://someband.bandcamp.com/album/x") == .browser)
        #expect(d("https://help.bandcamp.com/") == .browser)
        #expect(d("https://bandcamp.com:8443/login") == .browser)
    }

    @Test func intentsAndPlainHttpGoNowhere() {
        #expect(d("intent://scan/#Intent;scheme=zxing;end") == .refuse)
        #expect(d("http://bandcamp.com/login") == .refuse)
        #expect(d("javascript:alert(1)") == .refuse)
    }

    @Test func doneIsAnyBandcampPageThatIsNotLogin() {
        #expect(LoginRules.mayBeDone(URL(string: "https://bandcamp.com/login")!) == false)
        #expect(LoginRules.mayBeDone(URL(string: "https://bandcamp.com/login?from=menubar")!) == false)
        #expect(LoginRules.mayBeDone(URL(string: "https://bandcamp.com/someone/feed")!) == true)
    }
}

/// The person, 2026-11-03: Following stayed empty after a fresh start, because only a feed refresh learned who they are.
@Suite struct WhoTests {
    private let summary = Fixtures.text("collection-summary.json")

    @Test func anUnknownSessionAsksOnceAndRemembers() async {
        let session = Session()
        let asked = Box(0)
        let call: Call = { _ in asked.value += 1; return reply(summary) }
        let id = ok(await Who.fanId(call, session: session))
        #expect(session.current == .in(fanId: id))
        #expect(await Who.fanId(call, session: session) == .ok(id))
        #expect(asked.value == 1)
    }

    @Test func aLapsedAnswerMarksTheSessionLapsed() async {
        let session = Session()
        #expect(await Who.fanId({ _ in reply(#"{"error":true}"#) }, session: session) == .fail(.loggedOut))
        #expect(await Who.fanId({ _ in .fail(.network) }, session: session) == .fail(.loggedOut)) // lapsed stays lapsed, asking nothing
        #expect(session.current == .lapsed)
    }

    @Test func aRefusalLeavesItUnknown() async {
        let session = Session()
        #expect(await Who.fanId({ _ in .fail(.rateLimited) }, session: session) == .fail(.rateLimited))
        #expect(session.current == .unknown)
        // The audit, 2026-12-14: no connection is said as that, where a press used to end with no word at all.
        #expect(await Who.fanId({ _ in .fail(.network) }, session: session) == .fail(.network))
    }
}

@Suite struct SessionAndNetTests {
    @Test func changesYieldsTheStateNowThenEachChange() async {
        let session = Session()
        var seen: [SessionState] = []
        var it = session.changes().makeAsyncIterator()
        seen.append(await it.next()!)
        session.loggedIn(fanId: 4)
        seen.append(await it.next()!)
        session.lapsed()
        seen.append(await it.next()!)
        #expect(seen == [.unknown, .in(fanId: 4), .lapsed])
    }

    @Test func awayIsTheLineOnlyWhileOnline() {
        let net = Net()
        #expect(net.away("Server said no") == "Server said no")
        net.set(online: false)
        #expect(net.away("Server said no") == "No connection")
    }
}
