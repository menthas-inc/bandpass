import BPModel
import Foundation
import Synchronization

/// The person's feed kept on the phone and grown (feature spec item 5, AC-6; impl-spec, the refresh's stop rule).
/// A refresh walks from the newest story back until it reaches the stories already held, appends new items, and reads
/// release details and buyers for the new items only. Gaps it leaves are separate runs, filled by `load`.
/// A cancelled task is Stop: what landed stays (and is recorded as a held run), and `CancellationError` is thrown.
public final class FeedStore: Sendable {
    private let db: Database
    private let clock: Millis
    private let fetch: Fetchers

    public init(_ db: Database, fetchers: Fetchers, clock: @escaping Millis = systemMillis) { self.db = db; self.fetch = fetchers; self.clock = clock }

    public static let cap = 150
    /// A person's range walk or Rebuild: bigger than a background run's, still bounded.
    public static let personCap = 1_000
    public static let retain = 20_000
    private static let meet = 10
    private static let mostTries = 3
    private static let firstFill: Int64 = 30 * 86_400
    /// One refresh at a time, whoever starts it (the worker, an open).
    private static let running = Mutex(false)
    /// Stories a refresh or the backfill is reading right now.
    private static let claimed = Mutex<Set<String>>([])
    public static func storyKey(_ s: Story) -> String { "\(s.key):\(s.date):\(s.kind)" }

    /// Every held story's release and buyers, in the background, until none is missing or a refusal stops it (the person,
    /// 2026-11-03: every order and filter without a wait). No lock: a refresh runs beside it, and a claim keeps the two off the same story.
    public func backfill(_ call: @escaping Call) async throws -> Failure? { try await enrich(call) }

    public func refresh(_ call: @escaping Call, fanId: Int64, cap: Int = FeedStore.cap) async throws -> RefreshResult {
        try await locked {
            let budget = Budget(call, cap)
            let now = clock() / 1000
            let newest = await db.feed.runs().first
            var added = 0
            // From the top: stop on meeting the newest held run; with nothing held yet this is the first fill.
            let first = try await walk(budget.call, fanId, olderThan: now, above: nil, below: newest, floor: newest == nil ? now - Self.firstFill : nil)
            added += first.added; if first.failure != nil { return first }
            // The first fill resumes across runs until it holds thirty days.
            if let lowest = await db.feed.runs().last, lowest.oldest > now - Self.firstFill {
                let more = try await walk(budget.call, fanId, olderThan: lowest.oldest, above: lowest, below: nil, floor: now - Self.firstFill)
                added += more.added; if more.failure != nil && more.failure != .spent { return more }
            }
            let failure = try await enrich(budget.call)
            await trim()
            return RefreshResult(failure: failure, added: added)
        }
    }

    /// "Load": walk the gap below `gapBelow` until it meets the next run down.
    public func load(_ call: @escaping Call, fanId: Int64, gapBelow: FeedRun, cap: Int = FeedStore.cap) async throws -> RefreshResult {
        try await locked {
            let budget = Budget(call, cap)
            let below = await db.feed.runs().first { $0.newest < gapBelow.oldest }
            let r = try await walk(budget.call, fanId, olderThan: gapBelow.oldest, above: gapBelow, below: below, floor: nil)
            return try await finished(r, budget)
        }
    }

    /// The range reaching past what is held (AC-10): back from the oldest held run to `until`, at the pace `call` keeps.
    public func reach(_ call: @escaping Call, fanId: Int64, until: Int64, cap: Int = FeedStore.personCap, progress: @escaping @Sendable (_ done: Int64, _ of: Int64) -> Void = { _, _ in }) async throws -> RefreshResult {
        try await locked {
            let budget = Budget(call, cap)
            let lowest = await db.feed.runs().last
            if let lowest, lowest.oldest <= until { return RefreshResult() }
            let r = try await walk(budget.call, fanId, olderThan: lowest?.oldest ?? (clock() / 1000), above: lowest, below: nil, floor: until, progress: progress)
            return try await finished(r, budget)
        }
    }

    /// Rebuild feed (AC-10): read again from the newest page down to `floor`; held stories change nothing, missing ones land.
    public func rebuild(_ call: @escaping Call, fanId: Int64, floor: Int64, cap: Int = FeedStore.personCap, progress: @escaping @Sendable (_ done: Int64, _ of: Int64) -> Void = { _, _ in }) async throws -> RefreshResult {
        try await locked {
            let budget = Budget(call, cap)
            let r = try await walk(budget.call, fanId, olderThan: clock() / 1000, above: nil, below: nil, floor: floor, progress: progress)
            return try await finished(r, budget)
        }
    }

    private func finished(_ r: RefreshResult, _ budget: Budget) async throws -> RefreshResult {
        if r.failure != nil && r.failure != .spent { return r }
        let failure = try await enrich(budget.call)
        await trim()
        return RefreshResult(failure: failure, added: r.added)
    }

    private func walk(_ call: @escaping Call, _ fanId: Int64, olderThan: Int64, above: FeedRun?, below: FeedRun?, floor: Int64?,
                      progress: @Sendable (Int64, Int64) -> Void = { _, _ in }) async throws -> RefreshResult {
        var cursor = olderThan
        var top: Int64?, bottom: Int64?
        var merged = false, cancelled = false
        var added = 0
        var failure: Failure?
        loop: while true {
            let got = await fetch.feedOlder(call, fanId, cursor)
            if Task.isCancelled { cancelled = true; break }
            let page: FeedPage
            switch got { case .fail(let f): failure = f; break loop; case .ok(let p): page = p }
            if page.stories.isEmpty { break }
            let crossing = floor != nil && page.oldest < floor!
            var kept = page
            if crossing { kept.stories = page.stories.filter { $0.date >= floor! } }
            let held = Set(await db.feed.heldStories(kept.stories.map(Self.storyKey)))
            added += await apply(kept, held)
            top = top ?? page.newest
            bottom = crossing ? floor : page.oldest
            if let floor { progress(max(olderThan - bottom!, 0), max(olderThan - floor, 0)) }
            // Met the run below: its stories are what this page ends on.
            if let below, page.oldest <= below.newest, page.stories.suffix(Self.meet).allSatisfy({ held.contains(Self.storyKey($0)) }) { merged = true; break }
            if crossing { break }
            cursor = page.oldest
        }
        // A Stop (cancellation) still records what landed as a held run, so the stop rule and the gap line stay true.
        if let top, let bottom {
            var run = above.map { var a = $0; a.oldest = min(a.oldest, bottom); return a } ?? FeedRun(newest: top, oldest: bottom)
            if merged, let below {
                run.newest = max(run.newest, below.newest); run.oldest = min(run.oldest, below.oldest)
                if run.id != below.id { await db.feed.deleteRun(below.id) }
            }
            if merged, let below, above == nil { run.id = below.id }
            await db.feed.upsertRun(run)
            await mergeRuns()
        }
        if cancelled { throw CancellationError() }
        return RefreshResult(failure: failure, added: added)
    }

    /// Runs that touch or overlap are one run (a Rebuild over held runs, a reach into the first fill).
    private func mergeRuns() async {
        let runs = await db.feed.runs() // newest first
        guard var current = runs.first else { return }
        for next in runs.dropFirst() {
            if next.newest >= current.oldest {
                current.oldest = min(current.oldest, next.oldest); current.newest = max(current.newest, next.newest)
                await db.feed.deleteRun(next.id); await db.feed.upsertRun(current)
            } else { current = next }
        }
    }

    /// New stories become new items or freshen held ones; held stories change nothing. Returns how many items are new.
    private func apply(_ page: FeedPage, _ held: Set<String>) async -> Int {
        let fresh = page.stories.filter { !held.contains(Self.storyKey($0)) }
        if fresh.isEmpty { return 0 }
        var seen = Set<String>()
        let existing = Dictionary(await db.feed.items(fresh.map(\.key).filter { seen.insert($0).inserted }).map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
        var out: [String: FeedItem] = [:], order: [String] = []
        for s in fresh {
            let before = out[s.key] ?? existing[s.key]
            let shown = page.thumbs[s.key] ?? []
            let fans = Self.distinct((s.fanId > 0 ? [s.fanId] : []) + shown.map(\.fanId) + Self.parts(before?.fans).compactMap { Int64($0) })
            let thumbs = Self.distinct(shown.map { "\($0.fanId):\($0.imageId)" } + Self.parts(before?.thumbs)).prefix(6)
            var item = before ?? FeedItem(key: s.key, type: s.itemType, itemId: s.itemId, bandId: s.bandId, albumId: s.albumId, title: s.title, artist: s.artist, artId: s.artId, featuredTrackId: s.featuredTrackId,
                                          price: s.price, currency: s.currency, purchasable: s.purchasable, preorder: s.preorder, supporters: s.supporters, streamableTracks: s.streamableTracks,
                                          newestStoryDate: s.date, kinds: "", fans: "", thumbs: "")
            item.newestStoryDate = max(before?.newestStoryDate ?? 0, s.date)
            item.kinds = Self.distinct(Self.parts(before?.kinds) + [s.kind]).joined(separator: ",")
            item.fans = fans.map(String.init).joined(separator: ","); item.thumbs = thumbs.joined(separator: ",")
            item.storyFans = Self.distinct(Self.parts(before?.storyFans) + (s.fanId > 0 ? [String(s.fanId)] : [])).joined(separator: ",")
            item.supporters = max(before?.supporters ?? 0, s.supporters)
            if out[s.key] == nil { order.append(s.key) }
            out[s.key] = item
        }
        await db.feed.upsert(order.map { out[$0]! })
        var named = Set<Int64>()
        await db.feed.putFans(fresh.compactMap { st in page.fans[st.fanId].flatMap { named.insert(st.fanId).inserted ? Fan(fanId: st.fanId, name: $0.name, imageId: $0.imageId) : nil } })
        await db.feed.addStories(fresh.map { FeedStory(storyKey: Self.storyKey($0), itemKey: $0.key, date: $0.date) })
        return order.filter { existing[$0] == nil }.count
    }
    private static func parts(_ s: String?) -> [String] { (s ?? "").split(separator: ",").map(String.init) }
    private static func distinct<T: Hashable>(_ xs: [T]) -> [T] { var seen = Set<T>(); return xs.filter { seen.insert($0).inserted } }

    /// Release details and buyers for items not read yet, newest first, until the budget or a refusal stops it.
    private func enrich(_ call: @escaping Call) async throws -> Failure? {
        while true {
            var batch: [FeedItem] = []
            for i in await db.feed.unenriched(40) where batch.count < 10 { if Self.claimed.withLock({ $0.insert(i.key).inserted }) { batch.append(i) } }
            if batch.isEmpty { return nil }
            defer { Self.claimed.withLock { c in batch.forEach { c.remove($0.key) } } }
            for it in batch {
                var ok = true
                let release = await fetch.release(call, it.type, it.itemId, it.bandId)
                try Task.checkCancellation()
                switch release {
                case .ok(let r): await db.cache.putRelease(ReleaseRow(key: it.key, projection: Self.json(r), fetchedAt: clock()))
                case .fail(let f):
                    if Self.stops(f) { if case .http = f { await db.feed.failedEnrich(it.key, Self.mostTries) }; return f }
                    ok = f == .http(status: 404)
                }
                let buyers = await fetch.buyers(call, it.type, it.itemId)
                try Task.checkCancellation()
                switch buyers {
                case .ok(let b): await db.cache.putBuyers(BuyersRow(key: it.key, fanIds: b.fanIds.map(String.init).joined(separator: ","), complete: b.complete, fetchedAt: clock()))
                case .fail(let f):
                    if Self.stops(f) { if case .http = f { await db.feed.failedEnrich(it.key, Self.mostTries) }; return f }
                    ok = ok && f == .http(status: 404)
                }
                // A 404 is final; anything else is tried again on later runs, three times in all (the extension's rule).
                if ok { await db.feed.markEnriched(it.key) } else { await db.feed.failedEnrich(it.key, Self.mostTries) }
            }
        }
    }
    private static func json(_ r: Release) -> String { (try? JSONEncoder().encode(r)).flatMap { String(data: $0, encoding: .utf8) } ?? "" }

    /// A refusal or a spent budget stops the run; a 404 or a changed shape is this item's alone.
    private static func stops(_ f: Failure) -> Bool {
        if case .http(let status, _) = f, status < 500 { return false }
        return f != .shape
    }

    private func trim() async {
        let over = await db.feed.count() - Self.retain
        if over > 0 { await db.feed.dropOldest(over); await db.feed.dropOrphanStories() }
        // Other fans' names live only as long as a held item's story names them (security review, slice B).
        let named = Set(await db.feed.storyFanLists().flatMap { Self.parts($0) }.compactMap { Int64($0) })
        await db.feed.dropFans(await db.feed.fanIds().filter { !named.contains($0) })
    }

    private func locked(_ body: () async throws -> RefreshResult) async throws -> RefreshResult {
        guard Self.running.withLock({ if $0 { return false }; $0 = true; return true }) else { return RefreshResult(busy: true) }
        defer { Self.running.withLock { $0 = false } }
        return try await body()
    }

    private final class Budget: Sendable {
        let call: Call
        init(_ inner: @escaping Call, _ cap: Int) {
            let used = Mutex(0)
            call = { r in used.withLock { if $0 >= cap { return false }; $0 += 1; return true } ? await inner(r) : .fail(.spent) }
        }
    }
}
