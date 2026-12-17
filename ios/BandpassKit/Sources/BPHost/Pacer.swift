import Foundation
import BPModel

/// Every Bandcamp call goes through here (feature spec item 21, AC-32): one at a time, background 2 s apart and presses 1 s,
/// at most 2,000 an hour and 5,000 a day; a 429 stops everything for three hours (or Retry-After).
///
/// An actor alone does not serialise: its methods interleave at every `await`. So the one-at-a-time rule is an explicit FIFO lock
/// held across the whole call. A caller cancelled while it waits for its turn gets `.network` when the turn comes, without a call.
public actor Pacer {
    private let caller: any Caller
    private let store: any PacingStore
    private let clock: @Sendable () -> Int64
    private let sleep: @Sendable (Int64) async -> Void
    private let reload: @Sendable () async -> Void

    private var busy = false
    private var waiters: [CheckedContinuation<Void, Never>] = []
    private var lastStart: Int64 = 0
    private var challenged = false
    private var failures = 0

    public init(caller: any Caller, store: any PacingStore,
                clock: @escaping @Sendable () -> Int64 = { wallClockMs() },
                sleep: @escaping @Sendable (Int64) async -> Void = { ms in try? await Task.sleep(for: .milliseconds(ms)) },
                reload: @escaping @Sendable () async -> Void) {
        self.caller = caller; self.store = store; self.clock = clock; self.sleep = sleep; self.reload = reload
    }

    private func acquire() async {
        if !busy { busy = true; return }
        await withCheckedContinuation { waiters.append($0) }
    }

    /// A turn to call. The background waits out its gap before it takes one, so a press never sits behind it.
    private func turn(_ pace: Pace) async {
        await acquire()
        while pace == .background, lastStart > 0, !Task.isCancelled {
            let wait = lastStart + pace.intervalMs - clock()
            if wait <= 0 { return }
            release(); await sleep(wait); await acquire()
        }
    }

    private func release() {
        if waiters.isEmpty { busy = false } else { waiters.removeFirst().resume() }
    }

    // shortcut: fixed hour and UTC-day windows, not rolling; upgrade if Bandcamp's limit is rolling and we meet it at an edge.
    // shortcut: a press waits behind at most the call in flight; no priority queue, since runs release the lock per call.
    public func call(_ request: Request, pace: Pace) async -> Got<Reply> {
        await turn(pace)
        defer { release() }
        if Task.isCancelled { return .fail(.network) }
        let caller = caller
        return await locked(pace, htmlIsGood: { request.asOwner && $0.status == 404 || request.expects == .html && $0.body.contains(Self.pageMarker) }) { await caller.call(request) }
    }

    /// A page opened rather than a call made (039, a release's own page): the same turn, the same counts and the same pauses.
    public func page(pace: Pace, _ open: @Sendable () async -> Reply) async -> Got<Reply> {
        await turn(pace)
        defer { release() }
        if Task.isCancelled { return .fail(.network) }
        return await locked(pace, htmlIsGood: { _ in false }, open)
    }

    private func locked(_ pace: Pace, htmlIsGood: (Reply) -> Bool, _ call: @Sendable () async -> Reply) async -> Got<Reply> {
        var s = await store.load()
        let now = clock()
        if now < s.pausedUntil { return .fail(.paused(until: s.pausedUntil, why: s.limited ? .limit : .unanswered)) }
        if s.hourKey != now / Self.hour { s.hourKey = now / Self.hour; s.hourCount = 0 }
        if s.dayKey != now / Self.day { s.dayKey = now / Self.day; s.dayCount = 0 }
        // The last slice of each window is the person's, so background work never spends their presses and plays.
        let hourCap = pace == .background ? Self.hourly - Self.hourReserve : Self.hourly
        let dayCap = pace == .background ? Self.daily - Self.dayReserve : Self.daily
        if s.hourCount >= hourCap { return .fail(.paused(until: (s.hourKey + 1) * Self.hour, why: .own)) }
        if s.dayCount >= dayCap { return .fail(.paused(until: (s.dayKey + 1) * Self.day, why: .own)) }

        let wait = lastStart + pace.intervalMs - now
        if lastStart > 0 && wait > 0 { await sleep(wait) }
        lastStart = clock()
        let started = lastStart
        let reply = await call()
        s.hourCount += 1; s.dayCount += 1

        if reply.status == 429 {
            let retry = reply.retryAfter.flatMap { Int64($0) }.map { $0 &* 1_000 } ?? 0
            await store.save({ var t = s; t.pausedUntil = started + max(Self.pauseMs, retry); t.limited = true; return t }())
            return .fail(.rateLimited)
        } else if reply.status >= 500 {
            await store.save(backOff(s, started))
            return .fail(.http(status: reply.status))
        } else if reply.type.hasPrefix("text/html") && !htmlIsGood(reply) { // the owner's stream refused is a 404 page: an answer, and the 128 plays
            await store.save(backOff(s, started))
            // Reload the parked page once; a second challenge before any good answer just fails the call.
            if !challenged { challenged = true; await reload() }
            return .fail(.challenge)
        } else if reply.status == 0 {
            // The phone's connection, not Bandcamp's answer: nothing is paused, so Retry (or the next call) goes out (the subway, 2026-12-13).
            await store.save(s)
            return .fail(.network)
        } else {
            await store.save(s); challenged = false; failures = 0
            return .ok(reply)
        }
    }

    /// 30 s, then doubling to 15 min, on server errors or a challenge; a good answer clears it.
    private func backOff(_ s: PacingState, _ started: Int64) -> PacingState {
        failures += 1
        var t = s
        t.pausedUntil = max(s.pausedUntil, started + min(Self.backoffMs << Int64(min(failures - 1, 5)), Self.backoffMax))
        t.limited = s.limited && s.pausedUntil > started
        return t
    }

    public func reset() async {
        await acquire(); defer { release() }
        failures = 0; await store.save(PacingState())
    }

    /// Usability scenario S3's hook, for debug builds: the pause a 429 would leave.
    public func pretend429() async {
        await acquire(); defer { release() }
        var s = await store.load(); s.pausedUntil = clock() + Self.pauseMs; s.limited = true
        await store.save(s)
    }

    /// A page that is the answer, as against the challenge page (impl-spec, Pacer changes).
    public static let pageMarker = #"id="pagedata""#
    public static let hourly = 2_000
    public static let daily = 5_000
    public static let pauseMs: Int64 = 3 * 3_600_000
    public static let hourReserve = 200
    public static let dayReserve = 500
    private static let backoffMs: Int64 = 30_000
    private static let backoffMax: Int64 = 15 * 60_000
    private static let hour: Int64 = 3_600_000
    private static let day: Int64 = 86_400_000
}
