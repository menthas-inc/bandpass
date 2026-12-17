import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/PacerTest.kt (13): one at a time, 2 s / 1 s, 2,000 an hour, 5,000 a day, 3 h on a 429 (feature spec item 21, AC-32).
// Plus the lock itself: an actor interleaves at every await, so the one-at-a-time rule is tested with a call that suspends.

final class PacerRig: PacingStore, Caller, @unchecked Sendable {
    private let lock = NSLock()
    private var _now: Int64 = 1_000_000_000_000
    private var _starts: [Int64] = []
    private var _reloads = 0
    private var _state = PacingState()
    private var _next: @Sendable (Request) -> Reply = { _ in Reply(id: 0, status: 200, type: "application/json", body: "{}") }
    var now: Int64 { get { lock.withLock { _now } } set { lock.withLock { _now = newValue } } }
    var starts: [Int64] { lock.withLock { _starts } }
    var reloads: Int { lock.withLock { _reloads } }
    var state: PacingState { get { lock.withLock { _state } } set { lock.withLock { _state = newValue } } }
    var next: @Sendable (Request) -> Reply { get { lock.withLock { _next } } set { lock.withLock { _next = newValue } } }
    func load() async -> PacingState { state }
    func save(_ s: PacingState) async { state = s }
    func call(_ request: Request) async -> Reply { lock.withLock { _starts.append(_now) }; return next(request) }
    func bumpReloads() { lock.withLock { _reloads += 1 } }
    lazy var pacer = Pacer(caller: self, store: self, clock: { [unowned self] in self.now }, sleep: { [unowned self] ms in self.now += ms }, reload: { [unowned self] in self.bumpReloads() })
}

@Suite struct PacerTests {
    static let hour: Int64 = 3_600_000, day: Int64 = 86_400_000
    let rig = PacerRig()
    let req = Request("/x")

    @Test func backgroundIsTwoSecondsApartAndAPressOne() async {
        _ = await rig.pacer.call(req, pace: .background); _ = await rig.pacer.call(req, pace: .background); _ = await rig.pacer.call(req, pace: .press)
        #expect(rig.starts.map { $0 - rig.starts[0] } == [0, 2_000, 3_000])
    }

    /// The music waits behind the call in flight, not behind the gap the background keeps (2026-12-17: seven seconds to a first sound while the feed filled in).
    @Test func aPressDoesNotWaitOutTheBackgroundsGap() async {
        let rig = rig, gate = AsyncStream<Void>.makeStream(), sleeping = AsyncStream<Void>.makeStream()
        let pacer = Pacer(caller: rig, store: rig, clock: { rig.now }, sleep: { ms in
            if ms == 2_000 { sleeping.continuation.yield(); for await _ in gate.stream { break } }
            rig.now += ms
        }, reload: {})
        _ = await pacer.call(req, pace: .background)
        rig.next = { r in Reply(id: 0, status: 200, type: "application/json", body: r.path) }
        async let slow = pacer.call(Request("/slow"), pace: .background)
        for await _ in sleeping.stream { break }
        let press = Task { await pacer.call(Request("/press"), pace: .press) }
        for _ in 0..<200 where rig.starts.count < 2 { try? await Task.sleep(for: .milliseconds(5)) }
        #expect(rig.starts.count == 2, "the press went out while the background waited")
        gate.continuation.yield()
        _ = await (slow, press.value)
        #expect(rig.starts.count == 3)
        #expect(rig.starts[2] - rig.starts[1] >= 2_000, "and the background still keeps its gap after it")
    }

    @Test func theHourlyCapRefusesUntilTheNextHour() async {
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 2_000, dayKey: rig.now / Self.day, dayCount: 2_000)
        guard case .fail(.paused) = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Paused"); return }
        #expect(rig.starts.isEmpty)
        rig.now = (rig.now / Self.hour + 1) * Self.hour
        guard case .ok = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Ok"); return }
    }

    @Test func theDailyCapHolds() async {
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 0, dayKey: rig.now / Self.day, dayCount: 5_000)
        guard case .fail(.paused) = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Paused"); return }
    }

    @Test func a429PausesEverythingForThreeHours() async {
        rig.next = { _ in Reply(id: 0, status: 429) }
        #expect(await rig.pacer.call(req, pace: .background) == .fail(.rateLimited))
        rig.next = { _ in Reply(id: 0, status: 200, body: "{}") }
        guard case .fail(.paused(let until, _)) = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Paused"); return }
        #expect(until - rig.starts[0] == 3 * Self.hour)
        #expect(rig.starts.count == 1)
    }

    @Test func theDebugHookPausesLikeA429() async {
        await rig.pacer.pretend429() // S3's test hook, debug builds only
        guard case .fail(.paused(let until, _)) = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Paused"); return }
        #expect(until == rig.now + 3 * Self.hour)
        #expect(rig.starts.isEmpty)
    }

    @Test func retryAfterLongerThanThreeHoursWins() async {
        rig.next = { _ in Reply(id: 0, status: 429, retryAfter: "14400") }
        _ = await rig.pacer.call(req, pace: .background)
        #expect(rig.state.pausedUntil - rig.starts[0] == 4 * Self.hour)
    }

    @Test func aChallengeReloadsOnceAndFailsTheCall() async {
        rig.next = { _ in Reply(id: 0, status: 200, type: "text/html; charset=utf-8", body: "<html>Client Challenge</html>") }
        #expect(await rig.pacer.call(req, pace: .background) == .fail(.challenge))
        rig.now = rig.state.pausedUntil
        #expect(await rig.pacer.call(req, pace: .background) == .fail(.challenge))
        #expect(rig.reloads == 1)
    }

    /// Spec 039, 4.1: a page that is the answer is good only with the marker; any other HTML is the challenge, and a call that did not ask for a page never takes one.
    @Test func anHtmlAnswerIsGoodOnlyWhenAskedForAndOnlyWithItsMarker() async {
        let page = Reply(id: 0, status: 200, type: "text/html; charset=utf-8", body: #"<html><div id="pagedata" data-blob="{}"></div></html>"#)
        rig.next = { _ in page }
        guard case .ok = await rig.pacer.call(Request("/download?x=1", expects: .html), pace: .press) else { Issue.record("a page with its marker should pass"); return }
        #expect(await rig.pacer.call(Request("/download?x=1"), pace: .press) == .fail(.challenge), "the default is as it was")
        await rig.pacer.reset() // the challenge above paused the pacer
        rig.next = { _ in Reply(id: 0, status: 200, type: "text/html", body: "<html>Client Challenge</html>") }
        #expect(await rig.pacer.call(Request("/download?x=1", expects: .html), pace: .press) == .fail(.challenge))
    }

    /// Spec 039: the owner's stream refused is a 404 page. It is an answer, so the 128 stream plays at once; any other call's page is still a challenge.
    @Test func theOwnersRefusedRedirectIsNotAChallenge() async {
        rig.next = { _ in Reply(id: 0, status: 404, type: "text/html; charset=utf-8") }
        guard case .ok(let r) = await rig.pacer.call(Request("/x", resolve: true, asOwner: true), pace: .press) else { Issue.record("the 404 was not handed back"); return }
        #expect(r.status == 404)
        #expect(rig.reloads == 0 && rig.state.pausedUntil == 0)
        #expect(await rig.pacer.call(req, pace: .press) == .fail(.challenge))
    }

    /// The audit, 2026-12-14: Bandcamp's own error page is a server error, not a bot check, and reloads nothing.
    @Test func aServerErrorPageIsAServerErrorNotAChallenge() async {
        rig.next = { _ in Reply(id: 0, status: 502, type: "text/html; charset=utf-8", body: "<html>Bad gateway</html>") }
        #expect(await rig.pacer.call(req, pace: .background) == .fail(.http(status: 502)))
        #expect(rig.reloads == 0)
    }

    private func why(_ g: Got<Reply>) -> Pause? { if case .fail(.paused(_, let w)) = g { return w } else { return nil } }

    /// The audit, 2026-12-14: a pause says who set it: Bandcamp's 429, Bandpass's own caps, or Bandcamp not answering.
    @Test func aPauseSaysWhoSetIt() async {
        rig.next = { _ in Reply(id: 0, status: 503) }
        _ = await rig.pacer.call(req, pace: .background)
        #expect(why(await rig.pacer.call(req, pace: .press)) == .unanswered)
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 2_000, dayKey: rig.now / Self.day, dayCount: 2_000)
        #expect(why(await rig.pacer.call(req, pace: .press)) == .own)
        rig.state = PacingState()
        rig.next = { _ in Reply(id: 0, status: 429) }
        _ = await rig.pacer.call(req, pace: .press)
        #expect(why(await rig.pacer.call(req, pace: .press)) == .limit)
        await rig.pacer.reset(); await rig.pacer.pretend429()
        #expect(why(await rig.pacer.call(req, pace: .press)) == .limit)
    }

    @Test func resetClearsThePauseAndTheCounters() async {
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 2_000, dayKey: rig.now / Self.day, dayCount: 5_000, pausedUntil: rig.now + Self.hour)
        await rig.pacer.reset()
        guard case .ok = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Ok"); return }
        #expect(rig.state.dayCount == 1)
    }

    @Test func theLastSliceOfEachWindowIsThePersons() async {
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 1_800, dayKey: rig.now / Self.day, dayCount: 1_800)
        guard case .fail(.paused) = await rig.pacer.call(req, pace: .background) else { Issue.record("expected Paused"); return }
        guard case .ok = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Ok"); return }
        rig.state = PacingState(hourKey: rig.now / Self.hour, hourCount: 0, dayKey: rig.now / Self.day, dayCount: 4_500)
        guard case .fail(.paused) = await rig.pacer.call(req, pace: .background) else { Issue.record("expected Paused"); return }
        guard case .ok = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Ok"); return }
    }

    @Test func serverErrorsBackOffAndASuccessClearsIt() async {
        rig.next = { _ in Reply(id: 0, status: 503) }
        _ = await rig.pacer.call(req, pace: .background)
        guard case .fail(.paused) = await rig.pacer.call(req, pace: .background) else { Issue.record("expected Paused"); return }
        rig.now += 30_000
        _ = await rig.pacer.call(req, pace: .background)
        guard case .fail(.paused(let until, _)) = await rig.pacer.call(req, pace: .background) else { Issue.record("expected Paused"); return }
        #expect(until - rig.starts.last! == 60_000)
        rig.now = until
        rig.next = { _ in Reply(id: 0, status: 200, body: "{}") }
        guard case .ok = await rig.pacer.call(req, pace: .press) else { Issue.record("expected Ok"); return }
        rig.next = { _ in Reply(id: 0, status: 503) }
        _ = await rig.pacer.call(req, pace: .background)
        #expect(rig.state.pausedUntil - rig.starts.last! == 30_000)
    }

    /// The subway, 2026-12-13: a lost connection is the phone's, not Bandcamp's; it pauses nothing, so the next call (or Retry) goes out.
    @Test func aLostNetworkPausesNothing() async {
        rig.next = { _ in Reply(id: 0, status: 0) }
        #expect(await rig.pacer.call(req, pace: .press) == .fail(.network))
        #expect(await rig.pacer.call(req, pace: .press) == .fail(.network))
        #expect(rig.state.pausedUntil == 0)
        #expect(rig.starts.count == 2)
    }

    /// PACE-01: a call that suspends mid-flight still blocks the next one, and turns come in the order they were asked.
    /// On the main actor so the second and third are asked in that order: two free tasks may start either way on a busy machine, and the test then waited for ever.
    @Test @MainActor func callsRunOneAtATimeInTheOrderAsked() async {
        let gate = SlowCaller()
        let pacer = Pacer(caller: gate, store: PacerRig(), clock: { 5_000_000_000 }, sleep: { _ in }, reload: {})
        let order = Box<[Int]>([])
        let first = Task { _ = await pacer.call(Request("/1"), pace: .press); order.value.append(1) }
        await gate.waitUntilInFlight(1)
        let second = Task { _ = await pacer.call(Request("/2"), pace: .press); order.value.append(2) }
        let third = Task { _ = await pacer.call(Request("/3"), pace: .press); order.value.append(3) }
        for _ in 0..<50 { await Task.yield() }
        #expect(gate.started == ["/1"], "a second call began while the first was in flight")
        gate.release()
        await first.value
        await gate.waitUntilInFlight(2)
        #expect(gate.started == ["/1", "/2"])
        gate.release(); await second.value
        await gate.waitUntilInFlight(3)
        gate.release(); await third.value
        #expect(gate.started == ["/1", "/2", "/3"] && order.value == [1, 2, 3] && gate.maxInFlight == 1)
    }
}

/// A caller that holds each call until the test lets it go.
final class SlowCaller: Caller, @unchecked Sendable {
    private let lock = NSLock()
    private var conts: [CheckedContinuation<Void, Never>] = []
    private var _started: [String] = []
    private var inFlight = 0, _max = 0
    var started: [String] { lock.withLock { _started } }
    var maxInFlight: Int { lock.withLock { _max } }
    func call(_ request: Request) async -> Reply {
        lock.withLock { _started.append(request.path); inFlight += 1; _max = max(_max, inFlight) }
        await withCheckedContinuation { c in lock.withLock { conts.append(c) } }
        lock.withLock { inFlight -= 1 }
        return Reply(id: 0, status: 200, type: "application/json", body: "{}")
    }
    func release() { let c = lock.withLock { conts.isEmpty ? nil : conts.removeFirst() }; c?.resume() }
    func waitUntilInFlight(_ n: Int) async { while lock.withLock({ conts.count < 1 || _started.count < n }) { await Task.yield() } }
}
