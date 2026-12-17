import Foundation

/// One thing Bandcamp sells for a record (039 AC-23).
public struct Offer: Sendable, Equatable, Hashable {
    /// The raw values are Bandcamp's `item_type` in the cart.
    public enum Kind: String, Sendable, Hashable, Codable { case track = "t", album = "a", package = "p", discography = "b" }
    public var kind: Kind
    public var itemId: Int64, bandId: Int64
    /// What it is: the track's or the album's name, "Vinyl LP".
    public var title: String
    /// The name under it: the edition's.
    public var note: String
    public var least: Decimal, currency: String
    /// How many are left, where Bandcamp counts them.
    public var left: Int?
    /// It comes in sizes or colours, and how the cart takes one has not been seen: bought on Bandcamp's page.
    public var choices: Bool
    /// A discography's count.
    public var releases: Int?
    public init(kind: Kind, itemId: Int64, bandId: Int64, title: String, note: String = "", least: Decimal, currency: String, left: Int? = nil, choices: Bool = false, releases: Int? = nil) {
        self.kind = kind; self.itemId = itemId; self.bandId = bandId; self.title = title; self.note = note; self.least = least; self.currency = currency; self.left = left; self.choices = choices; self.releases = releases
    }
    public var key: String { kind.rawValue + String(itemId) }
}

public struct CartLine: Sendable, Equatable, Hashable {
    /// The line's own, 0 until Bandcamp gives one.
    public var id: Int64
    public var kind: Offer.Kind
    public var itemId: Int64
    public var release: URL?
    public var title: String, artist: String
    public var artId: Int64
    public var price: Decimal, currency: String, quantity: Int, unavailable: Bool
    public init(id: Int64, kind: Offer.Kind, itemId: Int64, release: URL?, title: String, artist: String, artId: Int64, price: Decimal, currency: String, quantity: Int, unavailable: Bool) {
        self.id = id; self.kind = kind; self.itemId = itemId; self.release = release; self.title = title; self.artist = artist; self.artId = artId; self.price = price; self.currency = currency
        self.quantity = quantity; self.unavailable = unavailable
    }
    public var key: String { kind.rawValue + String(itemId) }
}

/// Bandcamp's cart as of its last answer. The totals are its own words, in the person's currency; held in memory only.
public struct Cart: Sendable, Equatable {
    public var sync: Int
    public var lines: [CartLine]
    public var total: String?, shipping: String?, tax: String?
    public var currency: String
    public init(sync: Int = 1, lines: [CartLine] = [], total: String? = nil, shipping: String? = nil, tax: String? = nil, currency: String = "") {
        self.sync = sync; self.lines = lines; self.total = total; self.shipping = shipping; self.tax = tax; self.currency = currency
    }
}

/// What a change answers: in step the line it made or took, out of step the whole cart, the change made all the same.
public enum CartAnswer: Sendable, Equatable { case done(id: Int64, sync: Int), whole(Cart) }

/// What a release's own page says that its release call does not: its least price, what comes with it, the artist's discography, and the cart where the page carries it.
public struct Sale: Sendable, Equatable {
    public var least: Decimal?
    public var packages: [Offer]
    public var discography: Offer?
    public var cart: Cart?
    public init(least: Decimal? = nil, packages: [Offer] = [], discography: Offer? = nil, cart: Cart? = nil) { self.least = least; self.packages = packages; self.discography = discography; self.cart = cart }
}

/// How many decimals a currency carries: none for yen.
public func minorDigits(_ currency: String) -> Int {
    guard Locale.commonISOCurrencyCodes.contains(currency) else { return 2 }
    let f = NumberFormatter(); f.numberStyle = .currency; f.locale = Locale(identifier: "en_US"); f.currencyCode = currency
    return f.maximumFractionDigits
}
/// An amount as Bandcamp's cart takes it: a point, and the currency's own decimals.
public func plainAmount(_ d: Decimal, _ currency: String) -> String {
    let f = NumberFormatter(); f.numberStyle = .decimal; f.locale = Locale(identifier: "en_US_POSIX"); f.usesGroupingSeparator = false
    f.minimumFractionDigits = minorDigits(currency); f.maximumFractionDigits = minorDigits(currency)
    return f.string(from: d as NSDecimalNumber) ?? "0"
}
