import Foundation
import BPModel

/// The cart as it is drawn: Bandcamp's last answer with what is on its way laid over it (AC-24 to AC-26). Pure: the app says what was pressed and what came back.
public struct CartModel: Sendable, Equatable {
    public enum Refusal: Sendable, Equatable { case noAmount, underLeast }
    public struct Row: Sendable, Equatable { public var line: CartLine, busy: Bool }
    private enum Change: Sendable, Equatable { case add(CartLine), remove }

    public private(set) var cart = Cart()
    /// False until Bandcamp's cart was seen once: an empty list then says nothing.
    public private(set) var known = false
    private var changes: [String: Change] = [:]
    /// The adds in the order pressed.
    private var order: [String] = []
    public init() {}

    public var rows: [Row] {
        let held = cart.lines.map { l -> Row in if case .add(let n)? = changes[l.key] { Row(line: n, busy: true) } else { Row(line: l, busy: changes[l.key] != nil) } }
        let new = order.reversed().compactMap { k -> Row? in if case .add(let n)? = changes[k], !cart.lines.contains(where: { $0.key == k }) { Row(line: n, busy: true) } else { nil } }
        return new + held
    }
    public var groups: [(artist: String, rows: [Row])] {
        var out: [(artist: String, rows: [Row])] = []
        for r in rows { if let i = out.firstIndex(where: { $0.artist == r.line.artist }) { out[i].rows.append(r) } else { out.append((r.line.artist, [r])) } }
        return out
    }
    public func row(_ kind: Offer.Kind, _ id: Int64) -> Row? { rows.first { $0.line.kind == kind && $0.line.itemId == id } }
    public func holds(_ kind: Offer.Kind, _ id: Int64) -> Bool { row(kind, id) != nil }

    public mutating func read(_ c: Cart) { cart = c; known = true }
    /// `line` as it will be, at its price; one of the same thing already there is replaced, as Bandcamp does.
    public mutating func adding(_ line: CartLine, price: Decimal) { var l = line; l.price = price; changes[l.key] = .add(l); order.removeAll { $0 == l.key }; order.append(l.key) }
    public mutating func removing(_ id: Int64) { if let l = cart.lines.first(where: { $0.id == id }) { changes[l.key] = .remove } }
    public mutating func answered(_ key: String, _ a: CartAnswer) {
        let change = take(key)
        known = true
        switch a {
        case .whole(let c): cart = c
        case .done(let id, let sync):
            cart.sync = sync
            // The totals are Bandcamp's words for the lines before this one.
            cart.total = nil; cart.shipping = nil; cart.tax = nil
            switch change {
            case .add(var l): l.id = id; if let i = cart.lines.firstIndex(where: { $0.key == key }) { cart.lines[i] = l } else { cart.lines.insert(l, at: 0) }
            case .remove: cart.lines.removeAll { $0.key == key }
            case nil: break
            }
        }
    }
    public mutating func failed(_ key: String) { _ = take(key) }
    public mutating func clear() { self = CartModel() }
    private mutating func take(_ key: String) -> Change? { order.removeAll { $0 == key }; return changes.removeValue(forKey: key) }

    // MARK: Amounts

    /// Why this amount is not sent, or nil.
    public static func refusal(_ o: Offer, price: Decimal?) -> Refusal? { guard let price, price > 0 else { return .noAmount }; return price < o.least ? .underLeast : nil }
    /// What was typed as an amount, by the person's own decimal mark or a point.
    public static func amount(_ typed: String, _ locale: Locale = .current) -> Decimal? {
        let t = typed.trimmingCharacters(in: .whitespaces), mark = locale.decimalSeparator ?? ".", s = t.contains(mark) ? t.replacingOccurrences(of: mark, with: ".") : t
        guard s.wholeMatch(of: /[0-9]{1,7}(\.[0-9]{0,2})?/) != nil else { return nil }
        return Decimal(string: s, locale: Locale(identifier: "en_US_POSIX"))
    }
    /// The least, a little and more above it, twice it; a few round ones where there is no least.
    public static func amounts(_ o: Offer) -> [Decimal] {
        let unit: Decimal = minorDigits(o.currency) == 0 ? 100 : 1
        if o.least <= 0 { return [1, 3, 5, 10].map { $0 * unit } }
        var quarter = o.least / 4, step = Decimal()
        NSDecimalRound(&step, &quarter, minorDigits(o.currency), .plain)
        step = max(step, unit)
        return [o.least, o.least + step, o.least + step * 2, o.least * 2].reduce(into: []) { if !$0.contains($1) { $0.append($1) } }
    }

    /// Wished tracks that cost half their album or more: the album is worth offering (AC-26).
    public static func offersAlbum(tracks: [Decimal], album: Decimal) -> Bool { album > 0 && tracks.reduce(0, +) * 2 >= album }
    /// The lines that were there when Check out was pressed and are not now (AC-28).
    public static func left(_ before: Cart, now: Cart) -> [CartLine] { let ids = Set(now.lines.map(\.id)); return before.lines.filter { !ids.contains($0.id) } }

    /// What can be bought for a record, in the order drawn: the track, the record, what comes with it, the discography. What the person owns is not offered; a package is, owned or not.
    public static func offers(track: Offer?, record: Release?, sale: Sale?, owned: Set<String>) -> [Offer] {
        var out: [Offer] = []
        if let track, !owned.contains(track.key) { out.append(track) }
        if let r = record, let kind = Offer.Kind(rawValue: r.type), r.purchasable, !r.preorder, !owned.contains(r.key), let c = r.currency, let known = r.price.map({ Decimal(string: "\($0)") ?? 0 }) {
            out.append(Offer(kind: kind, itemId: r.id, bandId: r.bandId, title: r.title, least: sale?.least ?? known, currency: c, releases: nil))
        }
        return out + (sale?.packages ?? []) + (sale?.discography.map { [$0] } ?? [])
    }

    public struct Bought: Sendable { public var key: String, artist: String, added: Int64; public init(key: String, artist: String, added: Int64) { self.key = key; self.artist = artist; self.added = added } }
    /// Of the lines that left the cart, those not in Bandcamp's list of purchases yet. `since`: the newest purchase there was at the press.
    /// shortcut: a package or a discography counts by its artist, since a line does not say which release it belongs to; upgrade if two lines of one artist are told apart wrongly.
    public static func missing(_ left: [CartLine], purchases: [Bought], since: Int64) -> [CartLine] {
        let new = purchases.filter { $0.added > since }
        return left.filter { l in !new.contains { b in l.kind == .track || l.kind == .album ? b.key == l.key : b.artist.caseInsensitiveCompare(l.artist) == .orderedSame } }
    }

    /// A total as Bandcamp words it; a bare number takes the cart's currency, and nothing to pay is not shown.
    public static func shown(_ text: String?, _ currency: String) -> String? { text.flatMap { t in Double(t).map { priceText($0, currency) } ?? t } }
}
