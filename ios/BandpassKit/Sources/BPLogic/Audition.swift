import BPModel

/// Going through the wishlist by ear (039 AC-19 to AC-21).
public enum Audition {
    public struct Wish: Sendable { public var key: String, albumId: Int64; public init(key: String, albumId: Int64) { self.key = key; self.albumId = albumId } }

    /// The wish `by` places on; nil at the ends. With none in view, the first.
    public static func step(_ on: String?, _ by: Int, _ rows: [Wish]) -> String? {
        guard let i = rows.firstIndex(where: { $0.key == on }) else { return rows.first?.key }
        return rows.indices.contains(i + by) ? rows[i + by].key : nil
    }

    /// Whose wish is playing: the track's own, else the one in view where the track is of its record, else the first of that record.
    public static func wish(of ref: TrackRef, on: String?, _ rows: [Wish]) -> String? {
        if let own = rows.first(where: { $0.key == "t\(ref.trackId)" }) { return own.key }
        let same = rows.filter { $0.key == ref.releaseKey || $0.albumId > 0 && ref.releaseKey == "a\($0.albumId)" }
        return (same.first { $0.key == on } ?? same.first)?.key
    }

    /// What stands in a removed wish's place: the next, or the one before where it was the last.
    public static func after(_ key: String, _ rows: [Wish]) -> String? { step(key, 1, rows) ?? step(key, -1, rows) }
}

/// Runs the last of many quick asks, once they stop.
@MainActor public final class Settle {
    private let ms: Int
    private var job: Task<Void, Never>?
    public init(ms: Int) { self.ms = ms }
    public func then(_ run: @escaping @MainActor () -> Void) {
        job?.cancel()
        job = Task { [ms] in try? await Task.sleep(for: .milliseconds(ms)); if !Task.isCancelled { run() } }
    }
    public func cancel() { job?.cancel() }
}
