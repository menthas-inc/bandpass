import BPModel
import Foundation

/// Supporters and Bought by fans you follow need a buyer list per item where the list itself has no count (feature spec
/// item 11, AC-17). Read only when the person chooses the order, at most 800 a press, each list kept as it lands.
public enum SlowOrder {
    public static let perPress = 800

    /// The items this order cannot place yet; none for an order that needs no call.
    public static func missing(_ items: [any Rankable], _ order: ListOrder, known: Set<String>) -> [any Rankable] {
        switch order {
        case .position, .random, .released: return []
        case .supporters: return items.filter { $0.supporters < 0 && !known.contains($0.key) }
        case .following: return items.filter { !known.contains($0.key) }
        // Spec 026: the scores are the Bandpass server's; nothing of Bandcamp's is read for them.
        case .taste: return []
        }
    }

    /// Buyer lists to rank by: a row left by a 404 or a changed answer is not asked again, and is not a count of zero.
    public static func known(_ rows: [BuyersRow]) -> [String: [Int64]] {
        Dictionary(rows.filter { $0.complete || !$0.fanIds.isEmpty }.map { ($0.key, $0.fanIds.split(separator: ",").compactMap { Int64($0) }) }, uniquingKeysWith: { _, b in b })
    }

    /// One item's buyers for the cover's back: the held list, else one read kept as `read` keeps them; nil where none can be had.
    public static func buyersOf(_ call: @escaping Call, _ db: Database, fetchers: Fetchers, type: String, id: Int64, clock: Millis = systemMillis) async throws -> Buyers? {
        let key = "\(type)\(id)"
        if let b = await db.cache.buyers([key]).first {
            return b.complete || !b.fanIds.isEmpty ? Buyers(fanIds: b.fanIds.split(separator: ",").compactMap { Int64($0) }, complete: b.complete) : nil
        }
        let got = await fetchers.buyers(call, type, id)
        try Task.checkCancellation()
        guard case .ok(let b) = got else { return nil }
        await db.cache.putBuyers(BuyersRow(key: key, fanIds: b.fanIds.map(String.init).joined(separator: ","), complete: b.complete, fetchedAt: clock()))
        return b
    }

    public static func read(_ call: @escaping Call, _ db: Database, fetchers: Fetchers, missing: [any Rankable], clock: Millis = systemMillis, progress: @Sendable (_ read: Int) -> Void) async throws -> SlowRead {
        let batch = missing.prefix(perPress)
        for (i, item) in batch.enumerated() {
            if let id = Int64(item.key.dropFirst()) {
                let got = await fetchers.buyers(call, item.type, id)
                try Task.checkCancellation()
                switch got {
                case .ok(let b): await db.cache.putBuyers(BuyersRow(key: item.key, fanIds: b.fanIds.map(String.init).joined(separator: ","), complete: b.complete, fetchedAt: clock()))
                case .fail(let f):
                    // A 404 or a changed answer is this item's alone: kept as a row so no press asks again. Anything else stops the press.
                    if case .http(let status, _) = f, status < 500 {} else if f != .shape { return SlowRead(failure: f, left: missing.count - i) }
                    await db.cache.putBuyers(BuyersRow(key: item.key, fanIds: "", complete: false, fetchedAt: clock()))
                }
            }
            progress(i + 1)
        }
        return SlowRead(failure: nil, left: missing.count - batch.count)
    }
}
