import Foundation
import BPModel

// The small shared pieces: the seeded generators, Java's string hash, an async lock, and the two lines of K/Net and K/sync that the logic needs.

/// Java's `String.hashCode`: 32-bit wrapping over the UTF-16 units. The one stable string hash (Swift's own is seeded per process).
@_optimize(speed)
public func javaHashCode(_ s: String) -> Int32 {
    var h: Int32 = 0
    for u in s.utf16 { h = h &* 31 &+ Int32(u) }
    return h
}

/// SplitMix64: the one small seeded generator, for every order that must come out the same for the same seed.
public struct SplitMix64: RandomNumberGenerator, Sendable {
    public var state: UInt64
    public init(seed: UInt64) { state = seed }
    public mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}

/// `java.util.SplittableRandom(seed).nextInt()`, the first value, as the lists' Random order draws it (checked against the JDK).
func splittableFirstInt(_ seed: Int64) -> Int32 {
    var z = UInt64(bitPattern: seed) &+ 0x9E37_79B9_7F4A_7C15
    z = (z ^ (z >> 33)) &* 0x62A9_D9ED_7997_05F5
    return Int32(truncatingIfNeeded: ((z ^ (z >> 28)) &* 0xCB24_D0A5_C88C_35B3) >> 32)
}

/// The feed's Random order: one SplitMix64 draw per item from the seed and the item's key. Not Kotlin's XorWow (RANK-05 asks for a stable order, not Android's
/// own: matching it costs 66 draws an item, which is 100 ms in a debug build over a feed).
@_optimize(speed)
func feedRandom(seed: Int64, key: String) -> Int64 {
    var g = SplitMix64(seed: UInt64(bitPattern: seed ^ Int64(javaHashCode(key))))
    return Int64(bitPattern: g.next())
}

/// A lock for async code: one holder at a time, the rest wait in order (an actor alone lets calls interleave at every await).
final class AsyncMutex: @unchecked Sendable {
    private let lock = NSLock()
    private var held = false
    private var waiters: [CheckedContinuation<Void, Never>] = []
    func withLock<T: Sendable>(_ body: @Sendable () async throws -> T) async rethrows -> T {
        await acquire()
        defer { release() }
        return try await body()
    }
    private func acquire() async {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            lock.lock()
            if held { waiters.append(c); lock.unlock() } else { held = true; lock.unlock(); c.resume() }
        }
    }
    private func release() {
        lock.lock()
        if waiters.isEmpty { held = false; lock.unlock() } else { let c = waiters.removeFirst(); lock.unlock(); c.resume() }
    }
}

/// The words of K/Net.away, K/sync's HeardSync.statusLine and Wire.listNote, which BPLogic's lines need. BPSync owns the originals; these
/// carry the same sentences so this module stays pure (a change to either is made in both: SYNC-21).
public enum SyncLines {
    /// A server's line while the phone has no connection: the connection is the cause, not the server (the audit, 2026-12-14).
    public static func away(_ line: String, online: Bool = true) -> String { online ? line : "No connection" }

    /// The admin screen's one line, the extension's words. `waiting`: marks made here since the last push.
    public static func statusLine(_ state: SyncState?, waiting: Int, now: Int64, online: Bool = true) -> String {
        guard let state else { return "Not connected" }
        if state.error == SyncState.refused { return "Not connected. That token no longer works." }
        if state.error == SyncState.other { return "This token belongs to another Bandcamp account." }
        if state.error == SyncState.unreachable { return (waiting > 0 ? "\(waiting) change\(waiting == 1 ? "" : "s") waiting. " : "") + away("Cannot reach the server", online: online) + "." }
        if state.negOther { return "This phone's Not for me list belongs to another Bandcamp account." }
        if state.syncedAt == 0 { return "First sync running" }
        let s = max(0, (now - state.syncedAt + 500) / 1000)
        if s < 60 { return "Synced just now" }
        if s < 3_600 { return "Synced \((s + 30) / 60) min ago" }
        return "Synced \((s + 1_800) / 3_600) h ago"
    }

    private static let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    /// The list's age: nothing for a fresh one, "Last built 3 Dec" once it is over three days old, and that the server did not answer when this is a kept copy.
    public static func listNote(_ builtAt: Int64, kept: Bool, now: Int64, zone: TimeZone = .current) -> String? {
        if builtAt <= 0 { return kept ? "The server did not answer" : nil }
        var cal = Calendar(identifier: .gregorian); cal.timeZone = zone
        let d = cal.dateComponents([.day, .month], from: Date(timeIntervalSince1970: Double(builtAt) / 1000))
        let said = "Last built \(d.day!) \(months[d.month! - 1])"
        return kept ? "\(said), the server did not answer" : now - builtAt > 3 * 86_400_000 ? said : nil
    }
}

/// The Wire constants the logic reads.
enum WireLimits {
    static let maxSeeds = 20, maxBuyers = 200, maxTaste = 2_000
}
