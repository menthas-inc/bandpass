import BPModel
import Foundation

/// Owned and Wishlist (feature spec item 10, AC-16): read only when the person opens them, a hundred a call. The first read
/// takes the whole list; while it is complete and under thirty days old, later opens read newest back until a known item.
/// A Stop (cancellation) keeps what landed and where it got to, so the next open reads on from there, not from the top.
public final class CollectionStore: Sendable {
    private let db: Database
    private let clock: Millis
    private let fetch: Fetchers

    public init(_ db: Database, fetchers: Fetchers, clock: @escaping Millis = systemMillis) { self.db = db; self.fetch = fetchers; self.clock = clock }

    public static let keepMs: Int64 = 30 * 86_400_000
    public static let fanKeepMs: Int64 = 7 * 86_400_000
    private static let dayMs: Int64 = 86_400_000
    /// 2026-12-17, 9:50 AM EST: owned rows read since hold the purchase date.
    private static let boughtSince: Int64 = 1_797_519_000_000
    /// A list Bandcamp says is 20,000 long is 200 pages; past that the walk is stuck, not long.
    private static let maxPages = 250
    /// Room above the held list for a catch-up's new items, newest first.
    private static let catchUp: Int64 = 1_000_000
    public static func fanList(_ fanId: Int64) -> String { "fan:\(fanId)" }
    public static func list(of kind: Collections.Kind) -> String { kind == .owned ? "owned" : "wishlist" }

    /// An item as a list holds it.
    public static func row(_ list: String, _ i: CollectionItem, _ position: Int64, _ at: Int64) -> CollectionRow {
        CollectionRow(list: list, key: i.key, type: i.type, itemId: i.id, bandId: i.bandId, albumId: i.albumId, artId: i.artId, featuredTrackId: i.featuredTrackId, title: i.title, artist: i.artist,
                      supporters: i.supporters, purchasable: i.purchasable, preorder: i.preorder, trackCount: i.trackCount ?? -1, price: i.price ?? 0, currency: i.currency ?? "", added: i.added,
                      position: position, fetchedAt: at, kind: i.kind, hidden: i.hidden)
    }

    /// Nil once the list is current; otherwise the failure that stopped the read, with the list kept as it was.
    /// `listed`: how many the summary counts; when the held list differs, it is read whole, at most once a day.
    public func read(_ call: @escaping Call, _ kind: Collections.Kind, fanId: Int64, listed: Int? = nil, list: String? = nil, progress: @escaping @Sendable (Int) -> Void = { _ in }) async throws -> Failure? {
        let list = list ?? Self.list(of: kind)
        let start = clock()
        let state = await db.collection.read(list)
        // Something left the list elsewhere (bought, or taken off on the web): only a whole read drops it (live pass, 2026-12-03).
        let differs: Bool
        if let listed, start - (state?.wholeAt ?? 0) >= Self.dayMs { differs = await db.collection.keys(list).count != listed } else { differs = false }
        // Rows read before then have the day a record was wished for, not bought, and its MP3 V0 is asked by the second it was bought: read whole once more.
        let undated = kind == .owned && (state?.wholeAt ?? 0) < Self.boughtSince
        if let state, state.complete, start - state.readAt < Self.keepMs, !differs, !undated { return try await newest(call, kind, fanId, list, start, state.wholeAt, progress) }
        let resumed = state?.cursor != nil
        // A resumed read missed what arrived above its first pages while it was stopped: one newest-first read catches it.
        if let f = try await whole(call, kind, fanId, list, start, state, progress) { return f }
        return resumed ? try await newest(call, kind, fanId, list, start, await db.collection.read(list)?.wholeAt ?? start, { _ in }) : nil
    }

    /// `state`: a whole read cut short (its cursor set) goes on from its cursor, keeping its start and positions.
    private func whole(_ call: @escaping Call, _ kind: Collections.Kind, _ fanId: Int64, _ list: String, _ start: Int64, _ state: CollectionRead?, _ progress: @Sendable (Int) -> Void) async throws -> Failure? {
        let from = state?.cursor
        let began = from != nil ? state!.wholeStart : start
        var cursor = from
        var read = from != nil ? state!.done : 0
        if from == nil { await db.collection.putRead(CollectionRead(list: list, complete: false, readAt: start, wholeStart: began)) }
        var seen = Set<String>()
        for n in 0..<Self.maxPages {
            let got = await fetch.collection(call, kind, fanId, cursor, began)
            try Task.checkCancellation()
            let page: CollectionPage
            switch got { case .fail(let f): return f; case .ok(let p): page = p }
            // A page of nothing new this read means the cursor moved but the list did not: stop, keep the list (013's stuck rule),
            // and start over next time rather than resume a walk that is stuck.
            if !page.items.isEmpty && !page.items.contains(where: { seen.insert($0.key).inserted }) {
                await db.collection.putRead(CollectionRead(list: list, complete: false, readAt: start)); return .shape
            }
            await db.collection.upsert(page.items.enumerated().map { Self.row(list, $1, Int64(read + $0), began) })
            read += page.items.count
            progress(read)
            if !page.more || page.next == nil || page.next == cursor { break }
            if n == Self.maxPages - 1 { await db.collection.putRead(CollectionRead(list: list, complete: false, readAt: start)); return .shape }
            cursor = page.next
            await db.collection.putRead(CollectionRead(list: list, complete: false, readAt: start, cursor: cursor, wholeStart: began, done: read))
        }
        // A whole read that reached the end is the list: what was not in it has left it.
        await db.collection.dropOlder(list, began)
        await db.collection.putRead(CollectionRead(list: list, complete: true, readAt: start, wholeAt: began))
        return nil
    }

    private func newest(_ call: @escaping Call, _ kind: Collections.Kind, _ fanId: Int64, _ list: String, _ start: Int64, _ wholeAt: Int64, _ progress: @Sendable (Int) -> Void) async throws -> Failure? {
        let known = Set(await db.collection.keys(list))
        // Each page lands as it is read, above what was held; a Stop after one landed leaves the list incomplete so the next
        // open reads it whole (a gap may sit under it); a Stop before anything landed changes nothing.
        let base = (await db.collection.minPosition(list) ?? 0) - Self.catchUp
        var cursor: String?
        var landed = 0
        for n in 0..<Self.maxPages {
            let got = await fetch.collection(call, kind, fanId, cursor, start)
            try Task.checkCancellation()
            let page: CollectionPage
            switch got { case .fail(let f): return f; case .ok(let p): page = p }
            let unseen = Array(page.items.prefix { !known.contains($0.key) })
            if landed == 0 && !unseen.isEmpty { await db.collection.putRead(CollectionRead(list: list, complete: false, readAt: start, wholeAt: wholeAt)) }
            await db.collection.upsert(unseen.enumerated().map { Self.row(list, $1, base + Int64(landed + $0), start) })
            landed += unseen.count
            if unseen.count < page.items.count || !page.more || page.next == nil || page.next == cursor { break }
            progress(landed)
            if n == Self.maxPages - 1 { return .shape }
            cursor = page.next
        }
        await db.collection.putRead(CollectionRead(list: list, complete: true, readAt: start, wholeAt: wholeAt))
        return nil
    }

    /// Spec 030 AC-8: another fan's purchases, downloaded whole on the first open and kept on the device under `fanList` for a
    /// week from that download, so an album and back, or a later open, starts from them; inside the week an open reads newest
    /// back. A Stop or a failure keeps what landed and leaves the list incomplete; the next open downloads it whole again.
    public func openFan(_ call: @escaping Call, _ fanId: Int64, progress: @escaping @Sendable (Int) -> Void = { _ in }) async throws -> Failure? {
        let list = Self.fanList(fanId)
        let start = clock()
        let state = await db.collection.read(list)
        if let state, state.complete, start - state.wholeAt < Self.fanKeepMs { return try await newest(call, .owned, fanId, list, start, state.wholeAt, { _ in }) }
        progress(0)
        return try await whole(call, .owned, fanId, list, start, state, progress)
    }

    /// Other fans' lists go a week after their download (the person, 2026-12-05), so the ones looked at once do not pile up.
    public func sweepFans() async { let before = clock() - Self.fanKeepMs; await db.collection.dropFans(before); await db.collection.dropFanReads(before) }
}
