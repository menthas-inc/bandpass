import BPModel
import Foundation

/// The artists and labels the person follows (feature spec item 8, AC-14): read whole on open, a hundred a call, and kept
/// a day. A Stop keeps the list held before; Most recent release reads a band's page per band, as a slow order.
public final class FollowingStore: Sendable {
    private let db: Database
    private let clock: Millis
    private let fetch: Fetchers
    private static let list = "following"
    private static let maxPages = 100

    public init(_ db: Database, fetchers: Fetchers, clock: @escaping Millis = systemMillis) { self.db = db; self.fetch = fetchers; self.clock = clock }

    /// `landed`: what is read so far, after each page; the list itself changes when the read is whole.
    public func read(_ call: @escaping Call, fanId: Int64, landed: @Sendable ([FollowedBandRow]) -> Void = { _ in }) async throws -> Failure? {
        let now = clock()
        if let state = await db.collection.read(Self.list), state.complete, now - state.readAt < BandStore.dayMs, !(await db.following.all()).isEmpty { return nil }
        var rows: [FollowedBandRow] = []
        var cursor: String?
        var seen = Set<Int64>()
        for n in 0..<Self.maxPages {
            let got = await fetch.following(call, fanId, cursor, now)
            try Task.checkCancellation()
            let page: FollowingPage
            switch got { case .fail(let f): return f; case .ok(let p): page = p }
            // Nothing new on a page: the cursor moved but the list did not. Stop and keep the list held before.
            if !page.bands.isEmpty && !page.bands.contains(where: { seen.insert($0.bandId).inserted }) { return .shape }
            for b in page.bands where !rows.contains(where: { $0.bandId == b.bandId }) {
                rows.append(FollowedBandRow(bandId: b.bandId, name: b.name, imageId: b.imageId, followedAt: b.followedAt, position: rows.count))
            }
            landed(rows)
            if !page.more || page.next == nil || page.next == cursor { break }
            if n == Self.maxPages - 1 { return .shape }
            cursor = page.next
        }
        await db.following.replace(rows)
        await db.collection.putRead(CollectionRead(list: Self.list, complete: true, readAt: now))
        return nil
    }

    public static func missing(_ held: [FollowedBandRow], _ order: FollowOrder, bandsHeld: Set<Int64>) -> [FollowedBandRow] {
        order == .release ? held.filter { !bandsHeld.contains($0.bandId) } : []
    }

    /// Each order both ways; a band whose newest release is not read yet sorts last either way, ties keep follow order.
    public static func order(_ held: [FollowedBandRow], _ order: FollowOrder, reversed: Bool, newest: [Int64: Int64]) -> [FollowedBandRow] {
        switch order {
        case .name:
            // Swift's sort is not stable and Kotlin's is: ties keep their place by index.
            let t = held.enumerated().sorted { a, b in
                let c = a.element.name.caseInsensitiveCompare(b.element.name)
                return c == .orderedSame ? a.offset < b.offset : c == .orderedAscending
            }.map(\.element)
            return reversed ? t.reversed() : t
        case .followed:
            let t = held.enumerated().sorted { a, b in a.element.position == b.element.position ? a.offset < b.offset : a.element.position < b.element.position }.map(\.element)
            return reversed ? t.reversed() : t
        case .release:
            let dir: Int64 = reversed ? -1 : 1
            return held.enumerated().sorted { a, b in
                let na = newest[a.element.bandId], nb = newest[b.element.bandId]
                if (na == nil) != (nb == nil) { return na != nil }
                let c = dir * compare(nb ?? 0, na ?? 0)
                if c != 0 { return c < 0 }
                return a.element.position == b.element.position ? a.offset < b.offset : a.element.position < b.element.position
            }.map(\.element)
        }
    }
    private static func compare(_ a: Int64, _ b: Int64) -> Int64 { a < b ? -1 : a > b ? 1 : 0 }
}
