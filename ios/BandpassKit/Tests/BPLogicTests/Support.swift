import Foundation
import BPModel
@testable import BPLogic

/// A clock for tests: `sleep` waits until `advance` has moved time past its deadline, so nothing waits on real time.
final class ManualClock: @unchecked Sendable {
    private let lock = NSLock()
    private var nowMs: Int64 = 0
    private var next = 0
    private var waiters: [Int: (deadline: Int64, resume: CheckedContinuation<Void, Error>)] = [:]
    var now: Int64 { lock.withLock { nowMs } }
    /// How many sleepers are registered: a test advances time only once the code under test is waiting.
    var waiting: Int { lock.withLock { waiters.count } }

    func sleep(_ ms: Int64) async throws {
        let id = lock.withLock { () -> Int in next += 1; return next - 1 }
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
                lock.lock()
                if Task.isCancelled { lock.unlock(); c.resume(throwing: CancellationError()); return }
                waiters[id] = (nowMs + ms, c); lock.unlock()
            }
        } onCancel: {
            lock.lock(); let w = waiters.removeValue(forKey: id); lock.unlock()
            w?.resume.resume(throwing: CancellationError())
        }
    }

    func advance(by ms: Int64) {
        lock.lock(); nowMs += ms
        let due = waiters.filter { $0.value.deadline <= nowMs }
        due.keys.forEach { waiters.removeValue(forKey: $0) }
        lock.unlock()
        due.values.forEach { $0.resume.resume() }
    }
}

/// Polls what a test can observe, with a bound: never a fixed wait.
func eventually(_ what: @Sendable () async -> Bool) async -> Bool {
    for _ in 0..<2_000 { if await what() { return true }; await Task.yield() }
    return await what()
}

/// A counter shared with closures a test hands to the code.
final class Box<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var v: T
    init(_ v: T) { self.v = v }
    var value: T { get { lock.withLock { v } } set { lock.withLock { v = newValue } } }
    func update(_ f: (inout T) -> Void) { lock.withLock { f(&v) } }
}

func feedItem(_ key: String, _ date: Int64, supporters: Int = 0, kinds: String = "fp", storyFans: String = "", purchasable: Bool = true, albumId: Int64 = 0) -> FeedItem {
    FeedItem(key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: 1, albumId: albumId, title: key, artist: "x", artId: 0, featuredTrackId: 1,
             price: 1.0, currency: "EUR", purchasable: purchasable, preorder: false, supporters: supporters, streamableTracks: 1, newestStoryDate: date, kinds: kinds,
             fans: storyFans, thumbs: "", storyFans: storyFans)
}

func recRow(_ rank: Int, band: Int64? = nil, new: Bool = false, title: String? = nil, track: Int64 = 5) -> RecRow {
    RecRow(rank: rank, albumId: 100 + Int64(rank), bandId: band ?? Int64(rank), title: title ?? "T\(rank)", artist: "A", artId: 55, trackId: track, reason: "a reason", isNew: new)
}
