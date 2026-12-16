import Foundation
import Testing
import BPModel
@testable import BPPlay

/// What the database would hold for hearts: the `mine` table as a stream, and the outbox.
actor FakeMine {
    private var rows: [String: Mine] = [:]
    private var watchers: [UUID: (String, AsyncStream<Mine?>.Continuation)] = [:]
    var actions: [QueuedAction] = []
    func one(_ key: String) -> AsyncStream<Mine?> {
        let id = UUID()
        let (stream, c) = AsyncStream<Mine?>.makeStream()
        c.yield(rows[key]); watchers[id] = (key, c)
        c.onTermination = { _ in Task { await self.drop(id) } }
        return stream
    }
    private func drop(_ id: UUID) { watchers[id] = nil }
    func put(_ m: Mine) { rows[m.key] = m; tell(m.key) }
    func remove(_ key: String) { rows[key] = nil; tell(key) }
    func queue(_ a: QueuedAction) { actions.append(a) }
    private func tell(_ key: String) { for (k, c) in watchers.values where k == key { c.yield(rows[key]) } }
}

/// HeartsTest.kt: optimistic, pending until Bandcamp answers, reverts on failure; one state everywhere.
@Suite nonisolated struct HeartsTests {
    let item = HeartItem(key: "t5", type: "t", id: 5, bandId: 7)
    let db = FakeMine()
    let sent = Log<Bool>()

    func hearts(fan: @escaping @Sendable (Call) async -> Got<Int64> = { _ in .ok(1) }, answer: @escaping @Sendable (Call) async -> Got<Bool> = { _ in .ok(true) }, sent: Log<Bool>? = nil) -> Hearts {
        let db = db, log = sent ?? self.sent
        return Hearts(.init(mine: { await db.one($0) }, putMine: { await db.put($0) }, removeMine: { await db.remove($0) }, queueAction: { await db.queue($0) }, fanId: fan,
                            set: { call, _, _, _, _, on in log.add(on); return await answer(call) }, now: { 42 }))
    }
    func first(_ h: Hearts, _ key: String = "t5", where p: @Sendable @escaping (HeartState) -> Bool = { _ in true }) async -> HeartState? {
        for await s in h.state(key) where p(s) { return s }
        return nil
    }
    func pending(_ s: HeartState) -> Bool { if case .pending = s { return true } else { return false } }
    let noCall: Call = { _ in .fail(.shape) }

    @Test func pendingThenSettled() async {
        let gate = Gate()
        let h = hearts(answer: { _ in _ = await gate.wait(); return .ok(true) })
        let job = Task { await h.toggle(noCall, item) }
        #expect(await first(h, where: { if case .pending = $0 { true } else { false } }) == .pending(on: true))
        await gate.release(); _ = await job.value
        #expect(await first(h, where: { if case .pending = $0 { false } else { true } }) == .on)
    }

    // The person, 2026-11-03: hearts failed after a fresh start, because only a refresh had learned who they are.
    @Test func aPressLearnsWhoThePersonIsThroughItsOwnCall() async {
        let used = Box(false)
        let call: Call = { _ in used.value = true; return .ok(Reply(id: 0, status: 200)) }
        _ = await hearts(fan: { c in _ = await c(Request("/who")); return .ok(1) }).toggle(call, item)
        #expect(used.value)
    }

    /// The audit, 2026-12-14: a press cancelled mid-call (the screen recreated) left the heart "updating" for good and deaf to presses.
    @Test func aCancelledPressLeavesTheHeartFree() async {
        let never = Gate()
        let h = hearts(answer: { _ in await never.wait() ? .ok(true) : .fail(.network) })
        let job = Task { await h.toggle(noCall, item) }
        _ = await first(h, where: { if case .pending = $0 { true } else { false } })
        job.cancel(); _ = await job.value
        #expect(await first(h) == .off)
        await never.release()
        _ = await h.toggle(noCall, item)
        #expect(sent.count == 2)
    }

    /// Not knowing who the person is says why: no connection, not "logged out".
    @Test func aPressThatCannotLearnWhoSaysWhy() async {
        let r = await hearts(fan: { _ in .fail(.network) }).toggle(noCall, item)
        #expect(r == .fail(.network))
        #expect(sent.count == 0)
    }

    @Test func twoPressesAtOnceMakeOneCall() async {
        let gate = Gate()
        let h = hearts(answer: { _ in _ = await gate.wait(); return .ok(true) })
        async let a = h.toggle(noCall, item)
        async let b = h.toggle(noCall, item)
        // Both presses land while the first is in flight: one returns at once, seeing it pending.
        await settle(); await settle()
        await gate.release()
        _ = await (a, b)
        #expect(sent.count == 1)
    }

    /// The shared contract: an add to the wishlist is queued for the server's action log; a removal and a failure are not.
    @Test func anAddIsQueuedForTheServer() async {
        let ok = Box(true)
        let h = hearts(answer: { _ in ok.value ? .ok(true) : .fail(.network) })
        _ = await h.toggle(noCall, item)
        #expect(await db.actions.map { [$0.key, $0.kind] } == [["t5", "wishlist"]])
        #expect(await db.actions.first?.at == 42)
        _ = await h.toggle(noCall, item)
        #expect(await db.actions.count == 1)
        ok.value = false
        _ = await h.toggle(noCall, HeartItem(key: "a6", type: "a", id: 6, bandId: 7))
        #expect(await db.actions.count == 1)
    }

    @Test func aFailureRevertsAndSaysSo() async {
        let r = await hearts(answer: { _ in .fail(.network) }).toggle(noCall, item)
        #expect(r == .fail(.network))
        #expect(await first(hearts(answer: { _ in .fail(.network) })) == .off)
    }

    @Test func pressingAgainRemoves() async {
        let h = hearts()
        _ = await h.toggle(noCall, item); _ = await h.toggle(noCall, item)
        #expect(sent.all == [true, false])
        #expect(await first(h) == .off)
    }

    // HEART-01: a wished item is On, an owned one is not a heart; it reads Off.
    @Test func anOwnedItemIsNotAHeart() async {
        await db.put(Mine(key: "t5", owned: true, bandId: 7))
        #expect(await first(hearts()) == .off)
        await db.put(Mine(key: "t5", owned: false, bandId: 7))
        #expect(await first(hearts()) == .on)
    }

    // HEART-03: an add puts the `mine` row with the band; a removal takes it out.
    @Test func theMineRowFollowsThePress() async {
        let h = hearts()
        _ = await h.toggle(noCall, item)
        #expect(await first(hearts()) == .on)
        _ = await h.toggle(noCall, item)
        #expect(await first(hearts()) == .off)
    }

    @Test func aSurfaceSeesTheChangeOfAnother() async {
        let h = hearts()
        let seen = Log<HeartState>()
        let t = Task { for await s in h.state("t5") { seen.add(s); if s == .on { return } } }
        await settle()
        _ = await h.toggle(noCall, item)
        _ = await t.value
        #expect(seen.all.first == .off && seen.all.last == .on && seen.all.contains(.pending(on: true)))
    }
}
