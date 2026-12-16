import BPModel
import Foundation
import Synchronization

/// What a refresh tells the session holder (BPHost's `Session`): the person is in as this fan, or their session has lapsed.
public struct SessionHooks: Sendable {
    public var loggedIn: @Sendable (Int64) -> Void
    public var lapsed: @Sendable () -> Void
    public init(loggedIn: @escaping @Sendable (Int64) -> Void, lapsed: @escaping @Sendable () -> Void) { self.loggedIn = loggedIn; self.lapsed = lapsed }
}

/// FEED-01: one refresh: who the person is, then the feed store's walk and enrichment. Shared by the background task and the app's open.
/// The schedule itself (BGTaskScheduler, BG-01) is the app's; BG-02: a Network failure is the only one worth asking to be run again.
public func refreshFeed(_ call: @escaping Call, fetchers: Fetchers, db: Database, settings: Settings, store: FeedStore, session: SessionHooks, clock: Millis = systemMillis) async throws -> RefreshResult {
    let got = await fetchers.summary(call)
    try Task.checkCancellation()
    let me: Me
    switch got {
    case .ok(let m):
        me = m
        session.loggedIn(m.fanId)
        await db.mine.replace(m.owned.map { Mine(key: $0, owned: true, bandId: m.bands[$0] ?? 0) } + m.wished.map { Mine(key: $0, owned: false, bandId: m.bands[$0] ?? 0) })
        await settings.following(m.following)
    case .fail(let f):
        if f == .loggedOut { session.lapsed() }
        return RefreshResult(failure: f)
    }
    let result = try await store.refresh(call, fanId: me.fanId)
    if result.failure == nil || result.failure == .spent { await settings.refreshed(clock()) }
    return result
}

/// BG-03: every held story's details read in the background while Bandpass is open or playing, at the background pace and within
/// the pacer's caps, so no feed order or filter waits on Bandcamp (the person, 2026-11-03). Off with background refresh. One at a time.
/// The app starts it on open and when connectivity returns; Stop is cancelling the task `start` gave.
public final class Backfill: Sendable {
    private let job = Mutex<Task<Void, Never>?>(nil)
    public init() {}

    public var isRunning: Bool { job.withLock { $0 != nil } }

    /// Nil when one is running already. The task ends with the walk; `value` waits for it.
    @discardableResult
    public func start(prefs: @escaping @Sendable () async -> Prefs, store: FeedStore, call: @escaping Call) -> Task<Void, Never>? {
        job.withLock { j in
            if j != nil { return nil }
            let t = Task { [self] in
                if await prefs().background { _ = try? await store.backfill(call) }
                job.withLock { $0 = nil }
            }
            j = t
            return t
        }
    }
}
