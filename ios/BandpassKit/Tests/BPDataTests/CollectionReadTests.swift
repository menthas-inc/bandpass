import BPModel
import Foundation
import Testing
@testable import BPData

/// Bandcamp's list behind a fake `Call` and the adapter that reads its answer: the store's own rules are what is under test.
final class ListWorld: @unchecked Sendable {
    let db = memoryDb()
    let now = Cell<Int64>(1_790_000_000_000)
    /// Bandcamp's list, newest first: item ids.
    var server: [Int64] = (1...250).map { 10_000 - $0 }
    let cursors = Log<String>()

    private func item(_ id: Int64, _ added: Int64 = 0) -> String { "{\"id\":\(id),\"token\":\"\(1_700_000_000 + id):\(id):a::\"}" }

    lazy var call: Call = { [unowned self] r in
        let cursor = r.json!["older_than_token"]!.string!
        cursors.add(cursor)
        // A cursor is "<seconds>:<id>:a::"; the first, from the clock, has no id.
        let after = Int64(cursor.split(separator: ":", omittingEmptySubsequences: false)[1])
        var page = Array(server.drop { after != nil && $0 != after })
        if after != nil { page = Array(page.dropFirst()) }
        page = Array(page.prefix(100))
        let more = !page.isEmpty && server.firstIndex(of: page.last!)! < server.count - 1
        return ok("{\"items\":[\(page.map { item($0) }.joined(separator: ","))],\"more\":\(more)}")
    }

    lazy var fetchers = Fetchers(collection: { call, kind, _, cursor, at in
        switch await call(Request(kind.path, method: "POST", json: ["older_than_token": .string(cursor ?? "\(at / 1000)::a::")])).body() {
        case .fail(let f): return .fail(f)
        case .ok(let body):
            guard let v = JSONValue(parsing: body) else { return .fail(.shape) }
            if v["error"]?.bool == true { return .fail(.loggedOut) }
            guard let items = v["items"]?.array else { return .fail(.shape) }
            let list = items.compactMap { i -> CollectionItem? in
                guard let id = i["id"]?.int64 else { return nil }
                return CollectionItem(key: "a\(id)", type: "a", id: id, bandId: 7, albumId: 0, artId: 0, featuredTrackId: 0, title: "x", artist: "y", supporters: Int(id % 5), purchasable: true, preorder: false,
                                      trackCount: nil, price: nil, currency: nil, added: 0, labelId: 0)
            }
            return .ok(CollectionPage(items: list, more: v["more"]?.bool ?? false, next: items.last?["token"]?.string, dropped: 0))
        }
    })

    lazy var store = CollectionStore(db, fetchers: fetchers, clock: { [unowned self] in now.value })
    func keys() async -> [String] { await db.collection.list("wishlist").map(\.key) }
    func stopping(at n: Int) -> Call {
        let pages = Counter(), call = call
        return { r in pages.next() + 1 == n ? { withUnsafeCurrentTask { $0?.cancel() }; return .fail(.network) }() : await call(r) }
    }
    /// A Stop: the read runs in a task of its own, which is cancelled from inside its call.
    func stopped(_ call: @escaping Call, kind: Collections.Kind = .wishlist, progress: @escaping @Sendable (Int) -> Void = { _ in }) async {
        let store = store
        _ = await Task { try await store.read(call, kind, fanId: 1, progress: progress) }.result
    }
}

/// Owned and Wishlist (feature spec item 10, AC-16): read on open, a hundred a call, whole the first time, then newest back.
struct CollectionReadTests {
    let w = ListWorld()

    @Test func theFirstReadTakesTheWholeListWithProgressAndMarksItComplete() async throws {
        let seen = Log<Int>()
        #expect(try await w.store.read(w.call, .wishlist, fanId: 1) { seen.add($0) } == nil)
        #expect(w.cursors.count == 3)
        #expect(seen.all == [100, 200, 250])
        #expect(await w.keys() == w.server.map { "a\($0)" })
        #expect(try #require(await w.db.collection.read("wishlist")).complete)
    }

    @Test func aSecondOpenWithTwoNewItemsMakesOneCallAndPutsThemFirst() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.cursors.clear()
        w.server.insert(contentsOf: [20_002, 20_001], at: 0)
        w.now.value += 60_000
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        #expect(w.cursors.count == 1)
        #expect(Array(await w.keys().prefix(3)) == ["a20002", "a20001", "a9999"])
        #expect(await w.keys().count == 252)
    }

    @Test func stopKeepsWhatLandedAndTheNextOpenReadsOnFromWhereItStopped() async throws {
        await w.stopped(w.stopping(at: 2))
        #expect(await w.keys().count == 100)
        #expect((await w.db.collection.read("wishlist"))?.complete ?? false == false)
        w.cursors.clear()
        w.now.value += 60_000
        let seen = Log<Int>()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1) { seen.add($0) }
        // Pages two and three, then one newest-first call for what arrived meanwhile; page one is not read again (Nima, 2026-12-14).
        #expect(w.cursors.count == 3)
        #expect(w.cursors.all.first == "\(1_700_000_000 + 9_900):9900:a::")
        #expect(seen.all == [200, 250])
        #expect(await w.keys() == w.server.map { "a\($0)" })
        #expect(try #require(await w.db.collection.read("wishlist")).complete)
    }

    @Test func aResumedReadDropsWhatLeftTheListButKeepsThePagesItAlreadyRead() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 31 * 86_400_000
        await w.stopped(w.stopping(at: 2))
        w.server.removeAll { $0 == 9_800 }
        w.server.insert(20_001, at: 0)
        w.now.value += 60_000
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        #expect(await w.keys() == w.server.map { "a\($0)" })
    }

    @Test func aStoppedCatchUpThatLandedNothingLeavesTheListComplete() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 60_000
        await w.stopped(w.stopping(at: 1))
        w.cursors.clear()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        #expect(w.cursors.count == 1)
    }

    @Test func afterThirtyDaysTheWholeListIsReadAgainAndWhatLeftItGoes() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.server.removeAll { $0 == 9_990 }
        w.now.value += 31 * 86_400_000
        w.cursors.clear()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        #expect(w.cursors.count == 3)
        #expect(!(await w.keys()).contains("a9990"))
        #expect(await w.keys().count == 249)
    }

    @Test func aListThatDiffersFromTheSummaryIsReadWholeAtMostOnceADay() async throws {
        // Live pass 2026-12-03: the wishlist held 66 against the summary's 65; something had left it elsewhere.
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.server.removeAll { $0 == 9_990 }
        w.now.value += 86_400_000 + 60_000
        w.cursors.clear()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1, listed: 249)
        #expect(w.cursors.count == 3)
        #expect(!(await w.keys()).contains("a9990"))

        // Still differing the same day: newest first only, and nothing is dropped.
        w.server.removeAll { $0 == 9_991 }
        w.now.value += 60_000
        w.cursors.clear()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1, listed: 248)
        #expect(w.cursors.count == 1)
        #expect((await w.keys()).contains("a9991"))
    }

    /// 2026-12-17: rows read before then hold the day a record was wished for, and its streams are asked by the second it was bought.
    @Test func anOwnedListReadBeforeItHeldPurchaseDatesIsReadWholeOnceMore() async throws {
        w.now.value = 1_797_000_000_000                             // 2026-12-11
        _ = try await w.store.read(w.call, .owned, fanId: 1); _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value = 1_797_600_000_000                             // 2026-12-18
        w.cursors.clear(); _ = try await w.store.read(w.call, .owned, fanId: 1)
        #expect(w.cursors.count == 3)
        w.cursors.clear(); w.now.value += 60_000; _ = try await w.store.read(w.call, .owned, fanId: 1)
        #expect(w.cursors.count == 1)
        w.cursors.clear(); _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        #expect(w.cursors.count == 1)                               // a wishlist row's date was right
    }

    @Test func aListThatAgreesWithTheSummaryIsReadNewestFirstAsBefore() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 2 * 86_400_000
        w.cursors.clear()
        _ = try await w.store.read(w.call, .wishlist, fanId: 1, listed: 250)
        #expect(w.cursors.count == 1)
    }

    @Test func aRefusalStopsTheReadAndKeepsTheList() async throws {
        _ = try await w.store.read(w.call, .owned, fanId: 1)
        w.now.value += 31 * 86_400_000
        #expect(try await w.store.read({ _ in .fail(.rateLimited) }, .owned, fanId: 1) == .rateLimited)
        #expect(await w.db.collection.list("owned").count == 250)
    }

    // ---- Host-page review, slice B ----

    @Test func aLapsedSessionsErrorAnswerKeepsTheList() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 31 * 86_400_000
        let lapsed: Call = { _ in ok("{\"error\":true,\"error_message\":\"fan not found\"}") }
        #expect(try await w.store.read(lapsed, .wishlist, fanId: 1) == .loggedOut)
        #expect(await w.keys().count == 250)
    }

    @Test func aPageThatRepeatsWhatThisReadSawStopsAsShapeAndKeepsTheList() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 31 * 86_400_000
        let n = Counter()
        // The cursor moves but the page never does.
        let stuck: Call = { _ in ok("{\"items\":[{\"id\":9999,\"token\":\"\(1_700_000_000 + n.next()):9999:a::\"}],\"more\":true}") }
        #expect(try await w.store.read(stuck, .wishlist, fanId: 1) == .shape)
        #expect(n.value < 5)
        #expect(await w.keys().count == 250)
        #expect(try #require(await w.db.collection.read("wishlist")).cursor == nil)   // a stuck walk is not resumed: the next read starts over
    }

    @Test func aCatchUpShowsProgressAndAStopKeepsWhatLanded() async throws {
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.server.insert(contentsOf: (1...150).map { 30_000 - Int64($0) }, at: 0)
        w.now.value += 60_000
        let seen = Log<Int>()
        await w.stopped(w.stopping(at: 2)) { seen.add($0) }
        #expect(seen.all == [100])
        #expect(await w.keys().first == "a29999")
        #expect(await w.keys().count == 350)
    }

    // ---- spec 030 AC-8: a fan's purchases, downloaded whole on the first open and kept on the device for a week ----
    @Test func aFansListIsDownloadedWholeOnTheFirstOpenThenReadNewestBack() async throws {
        let list = CollectionStore.fanList(5)
        let seen = Log<Int>()
        #expect(try await w.store.openFan(w.call, 5) { seen.add($0) } == nil)
        #expect(seen.all == [0, 100, 200, 250])   // 0 first: the loading page shows before the first page lands
        #expect(await w.db.collection.list(list).map(\.key) == w.server.map { "a\($0)" })
        #expect(try #require(await w.db.collection.read(list)).complete)
        #expect(await w.keys().isEmpty)                                        // never the person's own lists
        w.cursors.clear(); w.now.value += 6 * 86_400_000
        #expect(try await w.store.openFan(w.call, 5) == nil)                   // within the week: newest back, one call
        #expect(w.cursors.count == 1); #expect(await w.db.collection.list(list).count == 250)
        w.cursors.clear(); w.now.value += 2 * 86_400_000                       // past the week from the download: whole again
        #expect(try await w.store.openFan(w.call, 5) == nil)
        #expect(w.cursors.count == 3)
    }

    @Test func aFansListGoesAWeekAfterItsDownloadWhateverItsLaterReads() async throws {
        _ = try await w.store.openFan(w.call, 5)
        _ = try await w.store.read(w.call, .wishlist, fanId: 1)
        w.now.value += 6 * 86_400_000; _ = try await w.store.openFan(w.call, 5)   // a later open refreshes it, not its download
        w.now.value += 86_400_000 + 1
        await w.store.sweepFans()
        #expect(await w.db.collection.list(CollectionStore.fanList(5)).isEmpty)
        #expect(await w.db.collection.read(CollectionStore.fanList(5)) == nil)
        #expect(await w.keys().count == 250)                                   // the person's own lists stay
        w.cursors.clear(); _ = try await w.store.openFan(w.call, 5); #expect(w.cursors.count == 3)   // the next open downloads it again
    }
}
