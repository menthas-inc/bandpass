import Foundation
import BPModel

/// What a release's page sells and the cart it carries (research/band/BAND_REFERENCE.md, 2026-12-16 and 17), from the attributes `PageHost` read.
public enum ReleasePage {
    public static func read(_ url: URL, page: @Sendable (URL) async -> Got<Reply>) async -> Got<Sale> { await page(url).body().then(parse) }

    static func parse(_ body: String) -> Got<Sale> {
        guard let o = JSONValue(parsing: body), let current = o["current"], let band = current["band_id"]?.int64, band > 0 else { return .fail(.shape) }
        let currency = o["currency"]?.string.flatMap(CartWire.currency)
        let packages = (o["packages"]?.array ?? []).prefix(60).compactMap { p -> Offer? in
            guard let id = p["id"]?.int64, id > 0, let least = CartWire.money(p["price"]), let c = p["currency"]?.string.flatMap(CartWire.currency) ?? currency else { return nil }
            let type = CartWire.words(p["type_name"]), title = CartWire.words(p["title"])
            return Offer(kind: .package, itemId: id, bandId: band, title: type.isEmpty ? title : type, note: type.isEmpty ? "" : title, least: least, currency: c,
                         left: p["quantity_available"]?.int64.map { Int(clamping: max(0, $0)) }, choices: (p["options"]?.int64 ?? 0) > 1)
        }
        var all: Offer?
        if let b = o["bundle"], b["enabled"]?.bool == true, let id = b["bundle_id"]?.int64, id > 0, let seller = b["selling_band_id"]?.int64, seller > 0, let least = CartWire.money(b["price"]), let currency {
            all = Offer(kind: .discography, itemId: id, bandId: seller, title: CartWire.words(b["title"]), least: least, currency: currency, releases: b["tralbum_count"]?.int64.map { Int(clamping: $0) })
        }
        return .ok(Sale(least: CartWire.money(current["minimum_price"]), packages: Array(packages), discography: all, cart: o["cart"].flatMap(CartWire.read)))
    }
}

/// Bandcamp's cart as its own buy dialog changes it: `POST /cart/cb` (src/host/cart.ts and BAND_REFERENCE.md, "The cart, with lines in it"). No crumb and no client id are needed.
public enum CartWire {
    /// `data-cart`, or `cart_data` of an answer out of step. Its email, state and zip are never looked at. An empty cart has no `items`; what is not an object is no cart.
    static func read(_ o: JSONValue) -> Cart? {
        guard o.object != nil else { return nil }
        let lines = (o["items"]?.array ?? []).prefix(500).compactMap { i -> CartLine? in
            guard let id = i["id"]?.int64, let kind = i["item_type"]?.string.flatMap(Offer.Kind.init(rawValue:)), let item = i["item_id"]?.int64, let price = money(i["unit_price"]), let c = i["currency"]?.string.flatMap(currency) else { return nil }
            let url = i["url"]?.string.flatMap(URL.init(string:)).flatMap { PageHost.opens($0) ? $0 : nil }
            return CartLine(id: id, kind: kind, itemId: item, release: url, title: words(i["item_title"]), artist: words(i["band_name"]), artId: i["art_id"]?.int64 ?? 0, price: price, currency: c,
                            quantity: Int(clamping: i["quantity"]?.int64 ?? 1), unavailable: i["unavailable"]?.bool == true)
        }
        return Cart(sync: Int(clamping: o["sync_num"]?.int64 ?? 1), lines: Array(lines), total: shown(o["disp_subtotal"]), shipping: shown(o["disp_shipping"]), tax: shown(o["disp_tax"]), currency: o["currency"]?.string.flatMap(currency) ?? "")
    }

    /// Never a price under the least, nothing at no price (Bandcamp's checkout refused a $0 line, 2026-10-08), nothing sold out, nothing that needs a choice.
    public static func add(_ o: Offer, price: Decimal, cart: Cart, call: Call) async -> Got<CartAnswer> {
        if o.itemId <= 0 || o.bandId <= 0 || price <= 0 || price < o.least || price > 1_000_000 || o.left == 0 || o.choices { return .fail(.shape) }
        var form = ["req": "add", "local_id": nonce(), "req_id": nonce(), "item_type": o.kind.rawValue, "item_id": String(o.itemId), "unit_price": plainAmount(price, o.currency), "quantity": "1", "band_id": String(o.bandId),
                    "cart_length": String(cart.lines.count), "is_cardable": "false", "sync_num": String(max(1, cart.sync))]
        if let n = o.releases { form["releases"] = String(n) }
        return await post(form, call) { $0["id"]?.int64 }
    }

    public static func remove(_ line: Int64, cart: Cart, call: Call) async -> Got<CartAnswer> {
        if line <= 0 { return .fail(.shape) }
        return await post(["req": "del", "local_id": nonce(), "req_id": nonce(), "id": String(line), "sync_num": String(max(1, cart.sync))], call) { _ in line }
    }

    /// Bandcamp's own checkout of the cart, for the person's browser (AC-27).
    public static let checkout = URL(string: "https://bandcamp.com/cart/checkout_start?return_url=https%3A%2F%2Fbandcamp.com%2F&from=dialog")!

    private static func post(_ form: [String: String], _ call: Call, id: (JSONValue) -> Int64?) async -> Got<CartAnswer> {
        switch await call(Request("/cart/cb", method: "POST", form: form, headers: ["x-requested-with": "XMLHttpRequest"])).body() {
        case .fail(let f): return .fail(f)
        case .ok(let body):
            guard let a = JSONValue(parsing: body), a.object != nil else { return .fail(.shape) }
            if a["resync"]?.bool == true, let c = a["cart_data"].flatMap(read) { return .ok(.whole(c)) }
            if let e = a["error"]?.string { return .fail(.http(status: 403, reason: String(e.prefix(200)))) }
            guard a["req"]?.string == form["req"], let id = id(a), let sync = a["sync_num"]?.int64 else { return .fail(.shape) }
            return .ok(.done(id: id, sync: Int(clamping: sync)))
        }
    }

    private static func nonce() -> String { String(Double.random(in: 0..<1)) }
    /// A price as a number or a string of one; nothing negative.
    static func money(_ v: JSONValue?) -> Decimal? {
        let d = v?.string.flatMap { Decimal(string: $0, locale: Locale(identifier: "en_US_POSIX")) } ?? v?.double.flatMap { Decimal(string: "\($0)", locale: Locale(identifier: "en_US_POSIX")) }
        return d.flatMap { $0 >= 0 && $0 <= 1_000_000 ? $0 : nil }
    }
    static func currency(_ s: String) -> String? { s.utf8.count == 3 && s.utf8.allSatisfy { (65...90).contains($0) } ? s : nil }
    static func words(_ v: JSONValue?) -> String { String((v?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(300)) }
    private static func shown(_ v: JSONValue?) -> String? { let s = words(v); return s.isEmpty || s.count > 40 ? nil : s }
}
