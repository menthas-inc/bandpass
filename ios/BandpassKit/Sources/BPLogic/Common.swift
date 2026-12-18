import Foundation
import BPModel

// K/ui/Common.kt, Collection.kt and Band.kt: the words and small rules every screen shares.

/// A Bandcamp failure as what a screen shows. `online`: whether the phone has a connection (a failure with one is a slow answer).
public func statusOf(_ f: Failure?, now: Int64, online: Bool = true) -> Status {
    switch f {
    case nil, .spent?: return .ready
    case .paused(let until, let why)?: return .paused(until: until, why: why)
    case .rateLimited?: return .paused(until: now + 3 * 3_600_000, why: .limit)
    case .network?: return .noConnection(slow: online)
    case .shape?: return .changed
    case .loggedOut?: return .lapsed
    default: return .failed
    }
}

/// A press's failure in one notice: the press's own words, then the connection or the pause when it is that (the audit, 2026-12-14).
public func failedLine(_ f: Failure?, _ failed: String, now: Int64, online: Bool = true, zone: TimeZone = .current, locale: Locale = .current) -> String {
    let s = statusOf(f, now: now, online: online)
    switch s {
    case .noConnection, .paused: return "\(failed). \(statusText(s, failed, zone: zone, locale: locale) ?? "")."
    default: return failed
    }
}

/// A status in the app's words, or nil when there is nothing to say; `failed` is the screen's own line for a failure.
public func statusText(_ status: Status, _ failed: String, zone: TimeZone = .current, locale: Locale = .current) -> String? {
    switch status {
    case .loading: return "Refreshing…"
    case .noConnection(let slow): return slow ? "The connection is too slow" : "No connection"
    case .failed: return failed
    case .paused(let until, let why):
        let f = DateFormatter(); f.locale = locale; f.timeZone = zone; f.dateStyle = .none; f.timeStyle = .short
        let at = f.string(from: Date(timeIntervalSince1970: Double(until) / 1000))
        switch why {
        case .limit: return "Paused by Bandcamp's limit until \(at)"
        case .own: return "Paused by Bandpass's own limit until \(at)"
        case .unanswered: return "Bandcamp isn't answering. Trying again at \(at)"
        }
    case .changed: return "Bandcamp changed something: this can't be read right now"
    case .ready, .lapsed: return nil
    }
}

public enum StatusLine {
    /// How long a load runs before its line says the connection is slow.
    public static let slowMs: Int64 = 5_000
    public static let slow = "Still loading. The connection is slow."
}

/// Bandcamp's image host by id, ten digits, at a size; nil for no image.
public func imageUrl(_ id: Int64, size: Int = 10) -> String? { id > 0 ? "https://f4.bcbits.com/img/\(zeroPadded(id))_\(size).jpg" : nil }

/// What the row is; a row read before kinds were kept falls back on its type.
public func kindOf(_ r: CollectionRow) -> String { r.kind.isEmpty ? (r.type == "a" ? "Album" : "Track") : r.kind }

/// "Album · 9 tracks · $9", "Track · $1", "Album · preorder": the price is information only (frame 08).
public func wishLine(_ r: CollectionRow, locale: Locale = .current) -> String {
    var parts = [kindOf(r)]
    if r.preorder { parts.append("preorder") } else {
        if r.type == "a" && r.trackCount > 0 { parts.append(r.trackCount == 1 ? "1 track" : "\(r.trackCount) tracks") }
        if let p = priceText(r.price, r.currency, locale) { parts.append(p) }
    }
    return parts.joined(separator: " · ")
}

/// "$9", "€12.50"; nothing for a price of nothing.
public func priceText(_ amount: Double, _ currency: String, _ locale: Locale = .current) -> String? {
    if amount <= 0 { return nil }
    var symbol = currency
    if Locale.commonISOCurrencyCodes.contains(currency) {
        let f = NumberFormatter(); f.numberStyle = .currency; f.locale = locale; f.currencyCode = currency
        symbol = f.currencySymbol ?? currency
    }
    let number = amount.truncatingRemainder(dividingBy: 1) == 0 ? String(Int64(amount)) : String(format: "%.2f", amount)
    return symbol + number
}

extension ListSelection {
    public func orderLabel(_ position: String) -> String {
        switch order {
        case .position: return reversed ? "\(position), reversed" : position
        case .supporters: return reversed ? "Supporters, fewest first" : "Supporters, most first"
        case .following: return reversed ? "Fans you follow, fewest first" : "Fans you follow, most first"
        case .taste: return reversed ? Order.taste.backward : Order.taste.forward
        case .released: return reversed ? Order.released.backward : Order.released.forward
        case .random: return "Random"
        }
    }
}

extension Selection {
    public var orderLabel: String { reversed ? order.backward : order.forward }
}
