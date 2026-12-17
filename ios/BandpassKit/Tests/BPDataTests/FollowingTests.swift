import BPModel
import Foundation
import Testing
@testable import BPData

/// Following (feature spec item 8, AC-14): read on open, Name and follow order need no call, Most recent release is slow.
struct FollowingTests {
    let db = memoryDb()
    let now = Cell<Int64>(1_790_000_000_000)
    let calls = Counter()
    let size = Cell(150)
    var bands: [(Int64, String)] { (1...size.value).map { (Int64($0), "Band \($0)") } }
    let call = Cell<Call?>(nil)

    /// Bandcamp's answer behind a fake `Call`, and the adapter that reads it: each row carries its own token, which is what a page continues from.
    var inner: Call {
        let calls = calls, bands = bands
        return { r in
            calls.next()
            let token = r.json!["older_than_token"]!.string!
            let from = token.contains("::") ? 0 : Int(token.split(separator: ":")[1])!
            let page = Array(bands.dropFirst(from).prefix(100))
            let more = from + page.count < bands.count
            let rows = page.enumerated().map { i, b in "{\"band_id\":\(b.0),\"name\":\"\(b.1)\",\"image_id\":\(b.0),\"token\":\"1:\(from + i + 1)\"}" }
            return ok("{\"rows\":[\(rows.joined(separator: ","))],\"more\":\(more)}")
        }
    }
    var fetchers: Fetchers {
        Fetchers(following: { call, _, cursor, now in
            switch await call(Request("/api/fancollection/1/following_bands", method: "POST", json: ["older_than_token": .string(cursor ?? "\(now / 1000)::")])).body() {
            case .fail(let f): return .fail(f)
            case .ok(let body):
                guard let v = JSONValue(parsing: body), let rows = v["rows"]?.array else { return .fail(.shape) }
                return .ok(FollowingPage(bands: rows.map { FollowedBand(bandId: $0["band_id"]?.int64 ?? 0, name: $0["name"]?.string ?? "", imageId: $0["image_id"]?.int64 ?? 0, followedAt: 100) }, more: v["more"]?.bool ?? false, next: rows.last?["token"]?.string))
            }
        })
    }
    var store: FollowingStore { let now = now; return FollowingStore(db, fetchers: fetchers, clock: { now.value }) }

    @Test func theWholeListIsReadInFollowOrderAndKeptForADay() async throws {
        let s = store
        #expect(try await s.read(inner, fanId: 1) == nil)
        #expect(calls.value == 2)
        let held = await db.following.all()
        #expect(held.count == 150)
        #expect(held.map(\.bandId) == Array(1...150))
        now.value += 3_600_000
        _ = try await s.read(inner, fanId: 1)
        #expect(calls.value == 2)
    }

    @Test func eachPageIsHandedOverAsItLandsAndAKeptListHandsOverNothing() async throws {
        let s = store, landed = Cell<[Int]>([])
        _ = try await s.read(inner, fanId: 1) { landed.value.append($0.count) }
        #expect(landed.value == [100, 150])
        _ = try await s.read(inner, fanId: 1) { landed.value.append($0.count) }
        #expect(landed.value == [100, 150])
    }

    @Test func aBandNoLongerFollowedLeavesTheListAndAStuckPageKeepsIt() async throws {
        let s = store
        _ = try await s.read(inner, fanId: 1)
        now.value += 3_600_000                                   // inside the day: no read at all
        size.value = 120; _ = try await s.read(inner, fanId: 1)
        #expect(calls.value == 2); #expect(await db.following.all().count == 150)
        now.value += 2 * 86_400_000                              // past it: read again, and what is gone is gone
        #expect(try await s.read(inner, fanId: 1) == nil)
        #expect(calls.value == 4)
        #expect(await db.following.all().map(\.bandId) == Array(1...120))
        // A cursor that moves while the page repeats stops as a changed shape and keeps the list.
        now.value += 2 * 86_400_000
        let n = Counter()
        let stuck: Call = { _ in ok("{\"rows\":[{\"band_id\":1,\"name\":\"Band 1\",\"image_id\":1,\"token\":\"1:\(n.next() + 1)\"}],\"more\":true}") }
        let again = try await s.read(inner, fanId: 1)
        #expect(again == nil)                                    // a fresh read of the shorter list still works
        now.value += 2 * 86_400_000
        #expect(try await s.read(stuck, fanId: 1) == .shape)
        #expect(n.value < 5)                                     // it stops at the repeat, not at the page limit
        #expect(await db.following.all().count == 120)
    }

    @Test func nameAndFollowOrderNeedNoCallMostRecentReleaseNeedsTheBandsNotHeld() async throws {
        _ = try await store.read(inner, fanId: 1)
        let held = await db.following.all()
        #expect(FollowingStore.missing(held, .name, bandsHeld: []).isEmpty)
        #expect(FollowingStore.missing(held, .followed, bandsHeld: []).isEmpty)
        #expect(FollowingStore.missing(held, .release, bandsHeld: [1]).count == 149)
    }

    @Test func ordersRunBothWaysWithUnknownReleasesLast() {
        let held = [FollowedBandRow(bandId: 1, name: "beta", imageId: 0, followedAt: 10, position: 0), FollowedBandRow(bandId: 2, name: "Alpha", imageId: 0, followedAt: 20, position: 1),
                    FollowedBandRow(bandId: 3, name: "gamma", imageId: 0, followedAt: 30, position: 2)]
        func ids(_ o: FollowOrder, _ reversed: Bool, _ newest: [Int64: Int64] = [:]) -> [Int64] { FollowingStore.order(held, o, reversed: reversed, newest: newest).map(\.bandId) }
        #expect(ids(.name, false) == [2, 1, 3])
        #expect(ids(.name, true) == [3, 1, 2])
        #expect(ids(.followed, false) == [1, 2, 3])
        let newest: [Int64: Int64] = [1: 100, 3: 300]
        #expect(ids(.release, false, newest) == [3, 1, 2])
        #expect(ids(.release, true, newest) == [1, 3, 2])
    }

    @Test func aStoppedReadKeepsTheListHeldBefore() async throws {
        let s = store
        _ = try await s.read(inner, fanId: 1)
        now.value += 2 * 86_400_000
        let n = Counter(), inner = inner
        let stopping: Call = { r in n.next() == 1 ? { withUnsafeCurrentTask { $0?.cancel() }; return .fail(.network) }() : await inner(r) }
        _ = await Task { try await s.read(stopping, fanId: 1) }.result
        #expect(await db.following.all().count == 150)
    }

    @Test func pagingFollowsTheLastRowsOwnTokenNotLastToken() async throws {
        // last_token points at the twentieth row, as 013 found on the same endpoint family (host-page review): the page's own `last` is not what the next call carries.
        let inner = inner
        let lying: Call = { r in
            guard case .ok(let reply) = await inner(r) else { return .fail(.network) }
            var v = JSONValue(parsing: reply.body)!.object!
            v["last_token"] = "1:20"
            return ok(JSONValue.object(v).jsonString)
        }
        #expect(try await store.read(lying, fanId: 1) == nil)
        #expect(await db.following.all().count == 150)
        #expect(calls.value == 2)
    }
}
