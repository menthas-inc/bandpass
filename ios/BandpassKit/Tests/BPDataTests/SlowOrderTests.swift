import BPModel
import Foundation
import Testing
@testable import BPData

/// Slow orders (feature spec item 11, AC-17): read only on choosing the order, 800 a press, kept, known first.
struct SlowOrderTests {
    struct I: Rankable {
        var key: String
        var supporters = -1
        var type: String { String(key.prefix(1)) }
        var albumId: Int64 { 0 }
        var purchasable: Bool { true }
    }
    let db = memoryDb()
    let asked = Log<String>()
    /// The collectors adapter over a fake `Call`: `thumbs` are the buyers, a non-2xx status is the call's failure.
    let fetchers = Fetchers(buyers: { call, _, _ in
        await call(Request("/api/tralbumcollectors/2/initial")).body().then { b in
            .ok(Buyers(fanIds: (JSONValue(parsing: b)?["thumbs"]?.array ?? []).compactMap { $0["fan_id"]?.int64 }, complete: true))
        }
    })
    var call: Call { let asked = asked; return { r in asked.add(r.path); return ok("{\"thumbs\":[{\"fan_id\":11}],\"more_thumbs_available\":false}") } }

    // The person, 2026-11-19: the cover's back counts the buyers; a held list answers, else one read kept for the orders too.
    @Test func oneItemsBuyersAreReadOnceAndKept() async throws {
        await db.cache.putBuyers(BuyersRow(key: "a2", fanIds: "", complete: false, fetchedAt: 0)) // a 404 before: not asked again
        #expect(try await SlowOrder.buyersOf(call, db, fetchers: fetchers, type: "a", id: 1)?.fanIds == [11])
        #expect(try await SlowOrder.buyersOf(call, db, fetchers: fetchers, type: "a", id: 1)?.fanIds == [11])
        #expect(try await SlowOrder.buyersOf(call, db, fetchers: fetchers, type: "a", id: 2) == nil)
        #expect(asked.count == 1)
    }

    @Test func anOrderThatNeedsNoCallMakesNone() {
        let items: [any Rankable] = [I(key: "a1", supporters: 3), I(key: "a2", supporters: 0)]
        #expect(SlowOrder.missing(items, .position, known: []).isEmpty)
        #expect(SlowOrder.missing(items, .supporters, known: []).isEmpty) // the list carries the count
        #expect(SlowOrder.missing(items, .following, known: []).count == 2)
        #expect(SlowOrder.missing(items, .following, known: ["a1"]).map(\.key) == ["a2"])
    }

    @Test func eightHundredAndOneMissingReadsEightHundredAndSaysOneIsLeft() async throws {
        let items: [any Rankable] = (1...801).map { I(key: "a\($0)") }
        let seen = Log<Int>()
        let r = try await SlowOrder.read(call, db, fetchers: fetchers, missing: SlowOrder.missing(items, .following, known: [])) { seen.add($0) }
        #expect(r.failure == nil)
        #expect(r.left == 1)
        #expect(asked.count == 800)
        #expect(seen.all.last == 800)
        #expect(await db.cache.buyers(items.map(\.key)).count == 800)
    }

    @Test func stopKeepsWhatWasRead() async throws {
        let items: [any Rankable] = (1...10).map { I(key: "t\($0)") }
        let n = Counter(), call = call, fetchers = fetchers, db = db
        let stopping: Call = { r in n.next() == 3 ? { withUnsafeCurrentTask { $0?.cancel() }; return .fail(.network) }() : await call(r) }
        _ = await Task { try await SlowOrder.read(stopping, db, fetchers: fetchers, missing: items) { _ in } }.result
        #expect(await db.cache.buyers(items.map(\.key)).count == 3)
    }

    @Test func aRefusalStopsTheRead() async throws {
        let r = try await SlowOrder.read({ _ in .fail(.rateLimited) }, db, fetchers: fetchers, missing: [I(key: "a1"), I(key: "a2")]) { _ in }
        #expect(r.failure == .rateLimited)
    }

    @Test func anItemThatAnswers404IsNotAskedAgainAndIsNoCountOfZero() async throws {
        let gone: Call = { _ in .ok(Reply(id: 0, status: 404, type: "application/json", body: "{}")) }
        _ = try await SlowOrder.read(gone, db, fetchers: fetchers, missing: [I(key: "a1")]) { _ in }
        let rows = await db.cache.buyers(["a1"])
        #expect(rows.count == 1)
        #expect(SlowOrder.missing([I(key: "a1")], .following, known: Set(rows.map(\.key))).isEmpty)
        #expect(SlowOrder.known(rows).isEmpty)
    }

    @Test func aKeyThatIsNotAnItemIsSkippedNotACrash() async throws {
        let r = try await SlowOrder.read(call, db, fetchers: fetchers, missing: [I(key: "x"), I(key: "a2")]) { _ in }
        #expect(r.failure == nil)
        #expect(asked.count == 1)
    }
}
