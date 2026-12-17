import BPData
import BPHost
import BPLogic
import BPModel
import Foundation
import Observation

/// Bandcamp's cart in the app (AC-25 to AC-28): what it says, changes one at a time, and what was bought when the person comes back from paying. Held in memory; nothing of it is kept or sent.
@MainActor @Observable final class CartStore {
    static let shared = CartStore()

    private(set) var model = CartModel()
    private(set) var reading = false
    /// Why the cart could not be read.
    private(set) var unread: String?
    /// Many being added: how far.
    private(set) var many: (done: Int, of: Int)?
    /// The record whose offers stand in a sheet, and what a checkout brought.
    var buying: MacItem?
    var bought: [CollectionRow]?
    /// Bandcamp's checkout is open (AC-27).
    var paying = false { didSet { if oldValue, !paying { cameBack() } } }

    @ObservationIgnored private let app = AppModel.shared
    @ObservationIgnored private lazy var host = PageHost(in: app.g.engine.hostView)
    @ObservationIgnored private var chain: Task<Void, Never>?
    @ObservationIgnored private var manyJob: Task<Void, Never>?
    @ObservationIgnored private var backJob: Task<Void, Never>?
    /// A release page that had the cart, for the next read; the cart as Check out was pressed and the newest purchase then.
    @ObservationIgnored private var page: URL?
    @ObservationIgnored private var pressed: (cart: Cart, newest: Int64)?
    /// A log out: what still comes back belongs to nobody.
    @ObservationIgnored private var turn = 0

    private var call: Call {
        #if DEBUG
        if Bandpass.demo { return DemoShop.call }
        #endif
        return app.g.press
    }
    private var open: @Sendable (URL) async -> Got<Reply> {
        #if DEBUG
        if Bandpass.demo { return { _ in await DemoShop.page() } }
        #endif
        let host = host, pacer = app.g.pacer
        return { url in await pacer.page(pace: .press) { await host.load(url) } }
    }

    func holds(_ i: MacItem) -> Bool { Offer.Kind(rawValue: i.type).map { model.holds($0, i.itemId) } ?? false }

    // MARK: Reading

    /// What a release's page sells; the cart on it is the newest there is.
    func sale(_ url: URL) async -> Got<Sale> {
        let t = turn, r = await ReleasePage.read(url, page: open)
        if t == turn, case .ok(let s) = r, let c = s.cart { page = url; model.read(c); unread = nil }
        return r
    }

    /// The cart as it is now: on any release page, the last one read, else the newest wish's, else the newest purchase's. With neither it is first known at the first Buy.
    func refresh() {
        if reading { return }
        reading = true
        Task { await read(); reading = false }
    }
    @discardableResult private func read() async -> Bool {
        let t = turn
        guard let url = await anyPage() else { return false }
        switch await sale(url) {
        case .ok(let s): if s.cart == nil, t == turn { unread = "Couldn't read the cart" }; return s.cart != nil
        case .fail(let f): if t == turn { unread = app.failed(f, "Couldn't read the cart") }; return false
        }
    }
    private func anyPage() async -> URL? {
        if let page { return page }
        let db = app.g.db
        let wishes = await db.collection.list("wishlist").prefix(3), own = await db.collection.list("owned").prefix(3)
        for r in wishes + own {
            switch await Releases.fetch(call, type: r.type, id: r.itemId, bandId: r.bandId) {
            case .ok(let body): if let u = URL(string: Releases.pages(body).release), PageHost.opens(u) { return u }
            case .fail(let f): unread = app.failed(f, "Couldn't read the cart"); return nil
            }
        }
        return nil
    }

    // MARK: Changing

    func add(_ o: Offer, price: Decimal, artist: String, artId: Int64, then: @escaping (Bool) -> Void = { _ in }) {
        model.adding(CartLine(id: 0, kind: o.kind, itemId: o.itemId, release: nil, title: o.title, artist: artist, artId: artId, price: price, currency: o.currency, quantity: 1, unavailable: false), price: price)
        change(o.key, "Couldn't add \(o.title)", landed: { $0.lines.contains { $0.key == o.key && $0.price == price } }, then: then) { [call] in await CartWire.add(o, price: price, cart: $0, call: call) }
    }
    func remove(_ line: CartLine, quiet: Bool = false) {
        guard line.id > 0 else { return }
        model.removing(line.id)
        change(line.key, "Couldn't take out \(line.title)", landed: { !$0.lines.contains { $0.key == line.key } }) { [call] in await CartWire.remove(line.id, cart: $0, call: call) }
    }

    /// One change after the other, each with the cart the one before it left. After no answer the cart is read before the line is judged.
    private func change(_ key: String, _ words: String, landed: @escaping (Cart) -> Bool, then: @escaping (Bool) -> Void = { _ in }, _ wire: @escaping @Sendable (Cart) async -> Got<CartAnswer>) {
        let before = chain, t = turn
        chain = Task {
            await before?.value
            guard t == turn else { return }
            let r = await wire(model.cart)
            guard t == turn else { return }
            switch r {
            case .ok(let a): model.answered(key, a); then(true)
            case .fail(let f):
                var ok = false
                if f == .network, await read() { ok = landed(model.cart) }
                guard t == turn else { return }
                model.failed(key)
                if !ok { app.say(app.failed(f, words)) }
                then(ok)
            }
        }
    }

    /// A digital price a list already knows, as an offer.
    static func offer(_ i: MacItem) -> Offer? {
        guard let kind = Offer.Kind(rawValue: i.type), i.price > 0, !i.currency.isEmpty, let least = Decimal(string: "\(i.price)") else { return nil }
        return Offer(kind: kind, itemId: i.itemId, bandId: i.bandId, title: i.title, least: least, currency: i.currency)
    }

    /// One press, many lines, one after the other at the pace of presses. Stop leaves what was added (AC-16).
    func addAll(_ items: [MacItem]) {
        if manyJob != nil { return }
        let all = items.filter { !holds($0) }.compactMap { i in Self.offer(i).map { (i, $0) } }, on = Array(all.prefix(Self.atOnce))
        if on.isEmpty { app.say(items.isEmpty ? "None of these can be bought" : "Already in the cart"); return }
        if on.count == 1 { add(on[0].1, price: on[0].1.least, artist: on[0].0.artist, artId: on[0].0.artId); return }
        app.nav.panel = .cart
        if all.count > on.count { app.say("Adding the first \(on.count) of \(all.count.formatted())") }
        many = (0, on.count)
        manyJob = Task {
            defer { many = nil; manyJob = nil }
            var refused = 0
            for (n, (i, o)) in on.enumerated() {
                if Task.isCancelled { return }
                let ok = await withCheckedContinuation { c in add(o, price: o.least, artist: i.artist, artId: i.artId) { c.resume(returning: $0) } }
                if !ok { refused += 1; if !app.online || refused > 3 { return } }
                many = (n + 1, on.count)
            }
        }
    }
    /// A press that picked the whole wishlist does not spend the hour's calls.
    private static let atOnce = 100
    func stopMany() { manyJob?.cancel() }

    func clear() { turn += 1; manyJob?.cancel(); backJob?.cancel(); chain = nil; model.clear(); page = nil; pressed = nil; paying = false; unread = nil; buying = nil; bought = nil }

    // MARK: Paying is Bandcamp's

    /// Bandcamp's own checkout, in a window of the app (AC-27), and only with something in the cart.
    func checkOut() {
        guard !model.rows.isEmpty else { return }
        Task {
            await chain?.value
            let t = turn, at = await newest()
            guard t == turn, !model.cart.lines.isEmpty, !paying else { return }
            pressed = (model.cart, at)
            paying = true
        }
    }
    private func newest() async -> Int64 { await app.g.db.collection.list("owned").map(\.added).max() ?? 0 }

    /// The checkout is closed (AC-28): the cart once, and where something left it, the purchases now and at 5, 15 and 45 seconds until it is listed.
    private func cameBack() {
        guard let was = pressed else { return }
        pressed = nil
        let before = backJob
        backJob = Task {
            await before?.value
            guard !Task.isCancelled, await read(), !Task.isCancelled else { return }
            let left = CartModel.left(was.cart, now: model.cart)
            if left.isEmpty { return }
            guard case .ok(let fan) = await Who.fanId(call) else { return }
            var new: [CollectionRow] = []
            for wait in [0, 5, 10, 30] {
                try? await Task.sleep(for: .seconds(wait))
                if Task.isCancelled { return }
                _ = try? await app.g.collection.read(call, .owned, fanId: fan)
                new = await app.g.db.collection.list("owned").filter { $0.added > was.newest }
                for r in new { await app.g.db.collection.remove("wishlist", r.key) }
                if CartModel.missing(left, purchases: new.map { .init(key: $0.key, artist: $0.artist, added: $0.added) }, since: was.newest).isEmpty { break }
            }
            if !new.isEmpty, !Task.isCancelled { bought = new }
        }
    }
}

#if DEBUG
/// The made-up session's shop: a page that sells four things and a cart that keeps what is put in it, all inside the process.
private actor DemoShop {
    static let shop = DemoShop()
    static let call: Call = { r in
        try? await Task.sleep(for: .milliseconds(700))
        guard r.path == "/cart/cb", let f = r.form else { return .fail(.network) }
        return .ok(await shop.post(f))
    }
    static func page() async -> Got<Reply> {
        try? await Task.sleep(for: .milliseconds(900))
        return .ok(Reply(id: 0, status: 200, type: "application/json", body: await shop.body()))
    }
    private var lines: [String] = [], sync = 1, next = 100
    private func post(_ f: [String: String]) -> Reply {
        sync += 1
        if f["req"] == "del" { lines.removeAll { $0.contains("\"id\":\(f["id"] ?? "")," ) }; return answer("{\"req\":\"del\",\"sync_num\":\(sync)}") }
        next += 1
        lines.removeAll { $0.contains("\"item_id\":\(f["item_id"] ?? ""),") }
        lines.insert("{\"id\":\(next),\"item_type\":\"\(f["item_type"] ?? "")\",\"item_id\":\(f["item_id"] ?? ""),\"item_title\":\"Line \(next)\",\"band_name\":\"Somebody\",\"unit_price\":\(f["unit_price"] ?? "0"),\"currency\":\"EUR\",\"quantity\":1}", at: 0)
        return answer("{\"req\":\"add\",\"id\":\(next),\"sync_num\":\(sync)}")
    }
    private func answer(_ s: String) -> Reply { Reply(id: 0, status: 200, type: "application/json", body: s) }
    private func body() -> String {
        "{\"current\":{\"id\":1,\"band_id\":2},\"currency\":\"EUR\",\"packages\":[{\"id\":501,\"type_name\":\"Vinyl LP\",\"title\":\"Black 12 inch\",\"price\":22.5,\"currency\":\"EUR\",\"quantity_available\":3,\"options\":0},{\"id\":502,\"type_name\":\"Cassette\",\"title\":\"Red shell\",\"price\":9,\"currency\":\"EUR\",\"quantity_available\":0,\"options\":0},{\"id\":503,\"type_name\":\"T-shirt\",\"title\":\"Five sizes\",\"price\":25,\"currency\":\"EUR\",\"quantity_available\":20,\"options\":5}],\"bundle\":{\"bundle_id\":9,\"enabled\":true,\"price\":70.6,\"tralbum_count\":19,\"selling_band_id\":2,\"title\":\"Full digital discography\"},\"cart\":{\"sync_num\":\(sync),\"disp_subtotal\":\"$\(lines.count * 7)\",\"currency\":\"USD\",\"items\":[\(lines.joined(separator: ","))]}}"
    }
}
#endif
