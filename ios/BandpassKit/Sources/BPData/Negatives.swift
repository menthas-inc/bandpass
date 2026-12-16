import BPModel
import Foundation

/// What became of a hide is `Hid` (BPModel). Not for me on the phone (spec 021 item 8, AC-9 to AC-14): one set with the extension's, through the server. Local first: a
/// hide is a row written here and shows at once. Each row says whether the entry is in this phone's set (mine) and whether
/// the server's set held it at its last answer (seen), so what waits to go up is read off the rows and nothing else: a hide
/// not yet sent is mine and unseen, and a removal is seen and not mine, which only `restore` and `clear` make. A wiped or
/// rebuilt table therefore holds no removal, and can never be a Clear for the other devices.
public final class Negatives: NegativePort, Sendable {
    private let db: Database
    private let owner: FanBox

    public init(_ db: Database, owner: FanBox = MemoryFanBox()) { self.db = db; self.owner = owner }

    public static let item = "item"
    public static let fan = "fan"
    public static let cap = 10_000

    /// The hidden releases' item keys; hidden fans are kept and synced and never among them.
    public func items() async -> AsyncStream<Set<String>> { await Self.map(db.negatives.items()) { Set($0) } }
    /// Everything in the set, releases and fans: the Hidden line's number.
    public func count() async -> AsyncStream<Int> { await db.negatives.count() }
    /// Spec 030: the fans taken off Fans to follow, here or on another device.
    // shortcut: re-reads the table whenever it changes; a query of its own in NegativeDao is the upgrade if the set grows large.
    public func fans() async -> AsyncStream<Set<Int64>> {
        await db.observe(["negative"]) { Set($0.list(Negative.self).filter { $0.kind == Self.fan && $0.mine }.compactMap { Int64($0.id) }) }
    }

    private static func map<A: Sendable, B: Sendable>(_ s: AsyncStream<A>, _ f: @escaping @Sendable (A) -> B) -> AsyncStream<B> {
        AsyncStream(bufferingPolicy: .bufferingNewest(1)) { out in
            let t = Task { for await a in s { out.yield(f(a)) }; out.finish() }
            out.onTermination = { _ in t.cancel() }
        }
    }

    /// `fan`: the connected fan. The set is theirs from the first hide on, and nobody else's to add to (AC-15). Full at the extension's cap, 10,000 of a kind.
    public func hide(_ itemKey: String, fan: Int64) async -> Hid { await hideAs(Self.item, itemKey, fan) }

    private func hideAs(_ kind: String, _ id: String, _ fan: Int64) async -> Hid {
        if !(await belongsTo(fan)) { return .notYours }
        return await db.transaction { d in
            let row = await d.negatives.one(kind, id)
            if row?.mine == true { return .done }
            if await d.negatives.held(kind) >= Self.cap { return .full }
            await d.negatives.put([Negative(kind: kind, id: id, mine: true, seen: row?.seen ?? false)])
            return .done
        }
    }

    /// Spec 030 AC-7: a fan taken off Fans to follow, sent as Not for me of kind fan.
    public func hideFan(_ fanId: Int64, fan: Int64) async -> Hid { await hideAs(Self.fan, String(fanId), fan) }
    public func restoreFan(_ fanId: Int64) async { await db.negatives.restore(Self.fan, String(fanId)) }

    /// Undo. The row stays: if the hide already went up, the next answer makes this a removal to send.
    public func restore(_ itemKey: String) async { await db.negatives.restore(Self.item, itemKey) }

    /// Clear: everything the server has seen becomes a removal, fans included; what was never sent is simply gone.
    /// `connected`: the fan the phone is connected as, or nil. Connected as someone other than the set's fan, the rows just
    /// go: they were never this account's to remove, and an emptied set passes to whoever connects next.
    public func clear(connected: Int64?) async {
        let others = connected != nil ? await owner.get() != connected : false
        await db.transaction { d in if others { await d.negatives.deleteAll() } else { await d.negatives.clear() } }
    }

    public func pending() async -> Int { await db.negatives.waiting() }

    /// A set that holds nothing becomes this fan's; one that holds anything stays its fan's. Rows with no fan on record (the
    /// settings lost and the table kept) are nobody's: they are never sent, and a Clear is the way out.
    public func belongsTo(_ fan: Int64) async -> Bool {
        if await owner.get() == fan { return true }
        if !(await db.negatives.all()).isEmpty { return false }
        await owner.set(fan); return true
    }

    public func waiting() async -> (hidden: [Hidden], restored: [Hidden]) {
        let all = await db.negatives.all()
        return (all.filter { $0.mine && !$0.seen }.map { Hidden(kind: $0.kind, id: $0.id) }, all.filter { !$0.mine && $0.seen }.map { Hidden(kind: $0.kind, id: $0.id) })
    }

    /// The server's whole set, after a request. What the person did while it was out is read from the rows as they are now:
    /// an entry restored here stays a removal, one hidden here and not in the answer stays an add.
    public func merge(_ set: [Hidden]) async {
        await db.transaction { d in
            let have = Dictionary((await d.negatives.all()).map { (Pair(kind: $0.kind, id: $0.id), $0) }, uniquingKeysWith: { _, b in b })
            await d.negatives.put(set.map { e in Negative(kind: e.kind, id: e.id, mine: have[Pair(kind: e.kind, id: e.id)]?.mine ?? true, seen: true) })
            let there = Set(set.map { Pair(kind: $0.kind, id: $0.id) })
            // Not in the server's set: seen there before means removed elsewhere, or our removal landed; neither flag means an undo of something never sent.
            for r in have.values where !there.contains(Pair(kind: r.kind, id: r.id)) && (r.seen || !r.mine) { await d.negatives.drop(r.kind, r.id) }
        }
    }
    private struct Pair: Hashable { let kind: String, id: String }
}
