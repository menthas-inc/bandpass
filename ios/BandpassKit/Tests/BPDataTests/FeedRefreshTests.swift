import BPModel
import Foundation
import Testing
@testable import BPData

/// Bandcamp's feed as the adapters would give it, behind a fake `Call`: the store's own rules are what is under test.
final class FeedWorld: @unchecked Sendable {
    struct S { var type: String, id: Int64, date: Int64, kind = "nr", fan: Int64 = 0 }
    let db = memoryDb()
    var now: Int64 = 1_790_000_000 // seconds
    /// Bandcamp's feed.
    var server: [S] = []
    let calls = Log<String>()
    var failPage: Int?
    var releaseStatus = 200
    private let pages = Counter()

    func story(_ s: S) -> Story {
        Story(key: "\(s.type)\(s.id)", kind: s.kind, date: s.date, fanId: s.fan, itemType: s.type, itemId: s.id, title: "x", bandId: 7, artist: "y", albumId: 0, featuredTrackId: 0, artId: 0,
              price: 0, currency: "", purchasable: true, preorder: false, supporters: 0, streamableTracks: 1)
    }

    lazy var call: Call = { [unowned self] r in
        calls.add(String(r.path.split(separator: "?", omittingEmptySubsequences: false)[0]))
        switch r.path {
        case "/fan_dash_feed_updates": return pages.next() + 1 == failPage ? .fail(.rateLimited) : ok("{}")
        case "/api/mobile/24/tralbum_details": return .ok(Reply(id: 0, status: releaseStatus, type: "application/json", body: "{}"))
        case "/api/tralbumcollectors/2/initial": return ok("{}")
        default: fatalError("unexpected \(r.path)")
        }
    }

    lazy var fetchers = Fetchers(
        feedOlder: { [unowned self] call, _, before in
            if case .fail(let f) = await call(Request("/fan_dash_feed_updates", method: "POST", form: ["older_than": String(before)])) { return .fail(f) }
            let page = server.sorted { $0.date > $1.date }.filter { $0.date < before }.prefix(20)
            var fans: [Int64: FanInfo] = [:]
            for s in page where s.fan > 0 { fans[s.fan] = FanInfo(name: "Fan \(s.fan)", imageId: s.fan * 10) }
            return .ok(FeedPage(stories: page.map(story), oldest: page.map(\.date).min() ?? 0, newest: page.map(\.date).max() ?? 0, end: false, thumbs: [:], fans: fans))
        },
        release: { call, type, id, band in
            await call(Request("/api/mobile/24/tralbum_details")).body().then { _ in
                .ok(Release(key: "\(type)\(id)", type: type, id: id, albumId: id, bandId: band, title: "t", artist: "a", label: "", artId: 0, bandImageId: 0, releaseDate: 0,
                            tracks: [ReleaseTrack(id: 5, title: "t", duration: 60, num: 1, streamable: true)], featuredTrackId: 5, streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: false))
            }
        },
        buyers: { call, _, _ in await call(Request("/api/tralbumcollectors/2/initial")).body().then { _ in .ok(Buyers(fanIds: [11, 12], complete: true)) } })

    lazy var store = FeedStore(db, fetchers: fetchers, clock: { [unowned self] in now * 1000 })
    func releaseCalls() -> Int { calls.all.filter { $0 == "/api/mobile/24/tralbum_details" }.count }
    func buyerCalls() -> Int { calls.all.filter { $0 == "/api/tralbumcollectors/2/initial" }.count }
    func keys() async -> Set<String> { Set(await first(db.feed.all()).map(\.key)) }
    func fresh(_ count: Int, type: String = "a", from: Int64 = 1, at: (Int64) -> Int64) -> [S] { (0..<Int64(count)).map { S(type: type, id: from + $0, date: at(from + $0)) } }
}

/// The feed kept on the phone (feature spec item 5, AC-6; impl-spec, the refresh's stop rule). One refresh at a time is global, so these run one by one.
@Suite(.serialized) struct FeedRefreshTests {
    let w = FeedWorld()

    @Test func nHeldAndMNewCostsExactlyMEnrichments() async throws {
        w.server = w.fresh(30) { w.now - $0 * 600 }
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.keys().count == 30)
        #expect(w.releaseCalls() == 30)
        w.calls.clear()
        w.server += [.init(type: "a", id: 101, date: w.now + 10), .init(type: "t", id: 102, date: w.now + 20), .init(type: "a", id: 103, date: w.now + 30)]
        w.now += 60
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.keys().count == 33)
        #expect(w.releaseCalls() == 3)
        #expect(w.buyerCalls() == 3)
    }

    @Test func aNewStoryAboutAHeldReleaseNeitherStopsTheWalkNorCosts() async throws {
        w.server = w.fresh(30) { w.now - $0 * 600 }
        _ = try await w.store.refresh(w.call, fanId: 1)
        w.calls.clear()
        // Newest first: a new item, a new story about held a5, another new item below it.
        w.server += [.init(type: "a", id: 201, date: w.now + 30), .init(type: "a", id: 5, date: w.now + 20, kind: "fp", fan: 99), .init(type: "a", id: 202, date: w.now + 10)]
        w.now += 60
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.keys().isSuperset(of: ["a201", "a202"]))
        #expect(w.releaseCalls() == 2)
        let a5 = try #require(await w.db.feed.items(["a5"]).first)
        #expect(a5.newestStoryDate == w.now - 40)
        #expect(a5.kinds.contains("fp") && a5.fans.contains("99"))
    }

    @Test func storyFansAreKeptApartFromSupportersAndNamedForWhoBought() async throws {
        w.server = [.init(type: "a", id: 1, date: w.now - 10, kind: "fp", fan: 3), .init(type: "a", id: 1, date: w.now - 20, kind: "fp", fan: 4), .init(type: "t", id: 2, date: w.now - 30)]
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(try #require(await w.db.feed.items(["a1"]).first).storyFans == "3,4")
        #expect(try #require(await w.db.feed.items(["t2"]).first).storyFans == "")
        #expect(await w.db.feed.fans([3, 4]).sorted { $0.fanId < $1.fanId }.map(\.name) == ["Fan 3", "Fan 4"])
        // A name no held story uses any more goes with the refresh's trim (security review, slice B).
        await w.db.feed.putFans([Fan(fanId: 99, name: "Gone", imageId: 0)])
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.db.feed.fans([99]).isEmpty)
    }

    @Test func theSameItemInTwoStoriesIsOneEntry() async throws {
        w.server = [.init(type: "a", id: 1, date: w.now - 10, kind: "fp", fan: 3), .init(type: "a", id: 1, date: w.now - 20, kind: "nr"), .init(type: "t", id: 2, date: w.now - 30)]
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.keys() == ["a1", "t2"])
        #expect(w.releaseCalls() == 2)
    }

    @Test func noOverlapWithinTheCapLeavesTwoRunsAndLoadFillsTheGap() async throws {
        w.server = w.fresh(20) { w.now - 100_000 - $0 * 600 }
        _ = try await w.store.refresh(w.call, fanId: 1)
        w.server += w.fresh(100, type: "t", from: 1001) { w.now - ($0 - 1000) * 60 }
        _ = try await w.store.refresh(w.call, fanId: 1, cap: 3)
        let runs = await w.db.feed.runs()
        #expect(runs.count == 2)
        _ = try await w.store.load(w.call, fanId: 1, gapBelow: runs[0])
        #expect(await w.db.feed.runs().count == 1)
        #expect(await w.keys().count == 120)
    }

    @Test func a429MidRunKeepsWhatLanded() async throws {
        w.server = w.fresh(60) { w.now - $0 * 600 }
        w.failPage = 2
        let r = try await w.store.refresh(w.call, fanId: 1)
        #expect(r.failure == .rateLimited)
        #expect(await w.keys().count == 20)
        #expect(await w.db.feed.runs().count == 1)
    }

    // FEED-09: one refresh at a time, whoever starts it.
    @Test func aSecondRefreshWhileOneRunsSaysBusyAndMakesNoCall() async throws {
        w.server = w.fresh(5) { w.now - $0 * 600 }
        let started = Cell(false), release = Cell(false), call = w.call
        let slow: Call = { r in started.value = true; while !release.value { try? await Task.sleep(for: .milliseconds(2)) }; return await call(r) }
        let world = w
        let one = Task { try await world.store.refresh(slow, fanId: 1) }
        for _ in 0..<1000 where !started.value { try await Task.sleep(for: .milliseconds(2)) }
        #expect(started.value)
        let calls = w.calls.count
        let two = try await w.store.refresh(w.call, fanId: 1)
        #expect(two.busy)
        #expect(w.calls.count == calls)
        release.value = true
        let done = try await one.value
        #expect(!done.busy)
        #expect(await w.keys().count == 5)
    }

    // The newest stories are kept: past the retained count the oldest items go, a story at a time never.
    @Test func pastTwentyThousandItemsTheOldestGo() async throws {
        let rows = (0..<20_005).map { i in
            FeedItem(key: "a\(i)", type: "a", itemId: Int64(i), bandId: 7, albumId: Int64(i), title: "T", artist: "A", artId: 0, featuredTrackId: 0, price: 0, currency: "", purchasable: true, preorder: false,
                     supporters: 0, streamableTracks: 1, newestStoryDate: Int64(1_000 + i), kinds: "nr", fans: "", thumbs: "", enriched: true)
        }
        await w.db.feed.upsert(rows)
        _ = try await w.store.refresh(w.call, fanId: 1)
        let held = await w.keys()
        #expect(held.count == FeedStore.retain)
        #expect(!held.contains("a0") && !held.contains("a4") && held.contains("a5") && held.contains("a20004"))
    }

    // The walk stops only on a page whose last ten stories are all held: a story backdated into held ground is read past.
    @Test func aPageThatMeetsTheHeldRunButHoldsAnUnknownStoryIsNotTheEnd() async throws {
        w.server = w.fresh(30) { w.now - $0 * 600 }          // a1 newest ... a30
        _ = try await w.store.refresh(w.call, fanId: 1)
        w.calls.clear()
        w.server += [.init(type: "a", id: 101, date: w.now + 30), .init(type: "a", id: 102, date: w.now + 20), .init(type: "a", id: 103, date: w.now + 10),
                     .init(type: "a", id: 777, date: w.now - 12 * 600 + 5)]   // lands among the page's last ten
        w.now += 60
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(await w.keys().isSuperset(of: ["a101", "a102", "a103", "a777"]))
        #expect(w.calls.all.filter { $0 == "/fan_dash_feed_updates" }.count == 3)   // two pages down to the held ground, then the first-fill check below it
    }

    // ---- Backfill: every held story's details in the background (the person, 2026-11-03) ----

    @Test func aBackfillReadsEveryMissingDetailPastARunsCap() async throws {
        w.server = w.fresh(120) { w.now - $0 }
        _ = try await w.store.refresh(w.call, fanId: 1) // 120 new items, 150 calls: the run's cap leaves most unread
        #expect(!(await w.db.feed.unenriched(500)).isEmpty)
        w.calls.clear()
        #expect(try await w.store.backfill(w.call) == nil)
        #expect((await w.db.feed.unenriched(500)).isEmpty)
        #expect(w.releaseCalls() == w.buyerCalls())
    }

    @Test func aBackfillStopsAtARefusalAndKeepsWhatLanded() async throws {
        w.server = w.fresh(20) { w.now - $0 }
        _ = try await w.store.refresh(w.call, fanId: 1, cap: 4)
        let before = await w.db.feed.unenriched(500).count
        let n = Counter()
        let call = w.call
        let refusing: Call = { r in n.next() + 1 > 6 ? .fail(.rateLimited) : await call(r) }
        #expect(try await w.store.backfill(refusing) == .rateLimited)
        #expect(await w.db.feed.unenriched(500).count == before - 3) // six calls: three stories, release and buyers each
    }

    @Test func twoReadersNeverReadTheSameStoryTwice() async throws {
        w.server = w.fresh(30) { w.now - $0 }
        _ = try await w.store.refresh(w.call, fanId: 1, cap: 1)
        w.calls.clear()
        let call = w.call
        let slow: Call = { r in try? await Task.sleep(for: .milliseconds(1)); return await call(r) }
        let one = FeedStore(w.db, fetchers: w.fetchers), two = FeedStore(w.db, fetchers: w.fetchers)
        async let a = one.backfill(slow)
        async let b = two.backfill(slow)
        _ = try await (a, b)
        #expect((await w.db.feed.unenriched(500)).isEmpty)
        #expect(w.releaseCalls() == (await w.db.feed.count())) // each held story read once, by one reader or the other
    }

    @Test func aFailedEnrichmentIsTriedAgainAndGivenUpAfterThree() async throws {
        w.server = [.init(type: "a", id: 1, date: w.now - 10)]
        w.releaseStatus = 500
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(try #require(await w.db.feed.items(["a1"]).first).enriched == false)
        _ = try await w.store.refresh(w.call, fanId: 1); _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(try #require(await w.db.feed.items(["a1"]).first).enriched == true)
        w.calls.clear()
        _ = try await w.store.refresh(w.call, fanId: 1)
        #expect(w.releaseCalls() == 0)
    }

    @Test func theFirstCursorIsNowNotTomorrow() async throws {
        w.server = [.init(type: "a", id: 1, date: w.now - 10)]
        let seen = Log<String>()
        let call = w.call
        _ = try await w.store.refresh({ r in if let o = r.form?["older_than"] { seen.add(o) }; return await call(r) }, fanId: 1)
        #expect(seen.all.first == String(w.now))
    }

    @Test func theFirstFillStopsAtThirtyDays() async throws {
        w.server = w.fresh(100) { w.now - $0 * 86_400 / 2 } // every 12 h, 50 days back
        _ = try await w.store.refresh(w.call, fanId: 1)
        let oldest = try #require(await w.db.feed.runs().map(\.oldest).min())
        #expect(oldest >= w.now - 31 * 86_400)
        #expect((59...62).contains(await w.keys().count))
    }

    // ---- Slice B: the range, Rebuild and Stop (AC-10) ----

    @Test func aRangePastWhatIsHeldWalksBackToItsStartWithProgress() async throws {
        w.server = w.fresh(100) { w.now - $0 * 86_400 / 2 } // every 12 h, 50 days back
        _ = try await w.store.refresh(w.call, fanId: 1) // the first fill: thirty days
        let seen = Log<[Int64]>()
        _ = try await w.store.reach(w.call, fanId: 1, until: w.now - 45 * 86_400) { done, of in seen.add([done, of]) }
        let runs = await w.db.feed.runs()
        #expect(runs.count == 1)
        #expect(try #require(runs.first).oldest <= w.now - 44 * 86_400)
        #expect((88...91).contains(await w.keys().count))
        #expect(!seen.all.isEmpty && seen.all.allSatisfy { (0...$0[1]).contains($0[0]) })
        w.calls.clear()
        _ = try await w.store.reach(w.call, fanId: 1, until: w.now - 10 * 86_400) // already held: no call
        #expect(w.calls.count == 0)
    }

    @Test func rebuildReadsFromTheNewestPageAndClosesAGap() async throws {
        w.server = w.fresh(20) { w.now - 100_000 - $0 * 600 }
        _ = try await w.store.refresh(w.call, fanId: 1)
        w.server += w.fresh(100, type: "t", from: 1001) { w.now - ($0 - 1000) * 60 }
        _ = try await w.store.refresh(w.call, fanId: 1, cap: 3)
        #expect(await w.db.feed.runs().count == 2)
        _ = try await w.store.rebuild(w.call, fanId: 1, floor: w.now - 200_000)
        #expect(await w.db.feed.runs().count == 1)
        #expect(await w.keys().count == 120)
    }

    /// Stop is cancelling the task: the call that is running when it happens returns, and the store sees it before it reads the answer.
    @Test func aStoppedWalkKeepsWhatLandedAsAHeldRun() async throws {
        w.server = w.fresh(100) { w.now - $0 * 600 }
        let feedCalls = Counter()
        let call = w.call
        let stopping: Call = { r in
            if r.path == "/fan_dash_feed_updates", feedCalls.next() == 2 { withUnsafeCurrentTask { $0?.cancel() }; return .fail(.network) }
            return await call(r)
        }
        let world = w
        let walk = Task { try await world.store.rebuild(stopping, fanId: 1, floor: world.now - 100 * 600) }
        if case .success = await walk.result { Issue.record("a Stop did not stop the walk") }
        #expect(await w.keys().count == 40)
        let run = try #require(await w.db.feed.runs().first)
        #expect(run.newest == w.now - 600)
        #expect(run.oldest == w.now - 40 * 600)
    }
}
