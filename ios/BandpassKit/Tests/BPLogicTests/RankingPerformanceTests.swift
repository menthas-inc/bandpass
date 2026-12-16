import Foundation
import Testing
import BPModel
@testable import BPLogic

/// Ranking runs over up to 20,000 feed items whenever something changes. The time is this thread's own on the processor, not the clock's,
/// so a busy Mac does not fail it and a slow comparator does.
@Suite struct RankingPerformanceTests {
    @Test func twentyThousandItemsRankInAFewTensOfMilliseconds() {
        let now: Int64 = 1_790_000_000
        var items: [FeedItem] = []; items.reserveCapacity(20_000)
        for i in 0..<20_000 {
            var it = feedItem(i % 3 == 0 ? "t\(i)" : "a\(i)", now - Int64(i) * 20, supporters: i % 97, kinds: i % 5 == 0 ? "nr" : "fp,np", storyFans: "\(1_000 + i % 400),\(i % 50)",
                              purchasable: i % 4 != 0, albumId: i % 3 == 0 ? Int64(i + 1) : 0)
            it.fans = it.storyFans
            items.append(it)
        }
        var buyers: [String: [Int64]] = [:], released: [String: Int64] = [:], taste: [String: Int] = [:], heard = Set<String>(), owned = Set<String>()
        for (i, it) in items.enumerated() {
            if i % 2 == 0 { buyers[it.key] = (0..<12).map { Int64($0 + i % 40) } }
            if i % 3 == 0 { released[it.key] = now - Int64(i) * 50 }
            if i % 4 == 0 { taste[Taste.key(it.key, it.type, it.albumId)] = i % 1000 }
            if i % 7 == 0 { heard.insert(it.key) }
            if i % 11 == 0 { owned.insert(it.key) }
        }
        let facts = Facts(nowSeconds: now, owned: owned, heard: heard, followedFans: Set((0..<30).map(Int64.init)), buyers: buyers, releaseDates: released, taste: taste)
        var worst = 0.0
        for order in Order.allCases {
            let sel = Selection(order: order, range: .all, unheardOnly: true, notOwned: true, seed: 3)
            let start = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
            let r = Ranking.rank(items, sel, facts)
            let ms = Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) - start) / 1e6
            print("Ranking.rank 20,000 items, \(order.rawValue): \(String(format: "%.1f", ms)) ms, kept \(r.items.count)")
            worst = max(worst, ms)
            #expect(r.total == 20_000)
        }
        #expect(worst < 600, "a debug build: the target is about 150 ms")
    }
}
