import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

private func items(_ n: Int) -> String { n == 1 ? "1 item" : "\(n.formatted()) items" }

/// The cart's button over the page: how many lines, and Bandcamp's own total.
struct CartSwitch: View {
    private let nav = AppModel.shared.nav, cart = CartStore.shared
    var body: some View {
        let n = cart.model.rows.count, on = nav.panel == .cart
        if n == 0 { MacIcon(.cart, "Cart", on: on) { nav.panel = on ? nil : .cart } }
        else { MacButton([n.formatted(), CartModel.shown(cart.model.cart.total, cart.model.cart.currency)].compactMap { $0 }.joined(separator: " · "), icon: .cart, on: on) { nav.panel = on ? nil : .cart }.accessibilityLabel("Cart, \(items(n))") }
    }
}

/// Bandcamp's cart (AC-25, AC-26): by artist, each line in its own currency, the total Bandcamp's own words.
struct CartPane: View {
    private let cart = CartStore.shared, app = AppModel.shared
    var body: some View {
        let m = cart.model, n = m.rows.count
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    if let many = cart.many { MacProgress(text: "Adding \(many.done.formatted()) of \(many.of.formatted())", fraction: Double(many.done) / Double(max(1, many.of)), stop: { cart.stopMany() }).padding(.bottom, 8) }
                    if let why = cart.unread { MacNote(text: why, action: "Refresh") { cart.refresh() } }
                    if n == 0 { if cart.reading { PanelEmpty(words: "Reading your cart…") } else if m.known { PanelEmpty(words: "Your cart is empty") } }
                    ForEach(m.groups, id: \.artist) { g in
                        Text(g.artist).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1).padding(.init(top: 14, leading: 6, bottom: 6, trailing: 6)).accessibilityAddTraits(.isHeader)
                        ForEach(g.rows, id: \.line.key) { CartRow(row: $0) }
                        AlbumTip(rows: g.rows)
                    }
                }
                .padding(12)
            }
            if n > 0 {
                let c = m.cart
                VStack(alignment: .leading, spacing: 10) {
                    VStack(spacing: 4) {
                        HStack(alignment: .firstTextBaseline) { Text(items(n)).mac(.body).foregroundStyle(Tide.textMuted); Spacer(); if let t = CartModel.shown(c.total, c.currency) { Text(t).mac(.title).foregroundStyle(Tide.text) } }
                        if let s = CartModel.shown(c.shipping, c.currency) { line("Shipping", s) }
                        if let t = CartModel.shown(c.tax, c.currency) { line("Tax", t) }
                    }
                    .accessibilityElement(children: .combine)
                    Button { cart.checkOut() } label: { Text("Check out on Bandcamp").font(.tide(15, weight: 500)).foregroundStyle(Tide.onAccent).frame(maxWidth: .infinity, minHeight: 42).background(Tide.accent, in: Capsule()).contentShape(Capsule()) }
                        .buttonStyle(.plain).pointerStyle(.link).accessibilityHint("Opens your browser")
                }
                .padding(16).overlay(alignment: .top) { Rectangle().fill(Tide.outline).frame(height: 1) }
            }
        }
        .task { cart.refresh() }
    }
    private func line(_ name: String, _ v: String) -> some View { HStack { Text(name); Spacer(); Text(v) }.mac(.small).foregroundStyle(Tide.textMuted) }
}

private struct CartRow: View {
    let row: CartModel.Row
    private let cart = CartStore.shared, app = AppModel.shared
    /// The record as a list here knows it: a line says no artist's number, so one added elsewhere leads nowhere.
    @State private var item: MacItem?
    var body: some View {
        let l = row.line, price = BuyBox.money(l.price, l.currency) + (l.quantity > 1 ? " × \(l.quantity)" : "")
        HStack(spacing: 10) {
            Art(TrackRef.artUrl(l.artId, size: 16).flatMap(URL.init(string:)), radius: 7, size: 40)
            VStack(alignment: .leading, spacing: 0) {
                if let item { MacLink(l.title, to: item.page) } else { Text(l.title).mac(.body).foregroundStyle(Tide.text).lineLimit(1) }
                Text(row.busy ? "Changing…" : l.unavailable ? "No longer available" : Self.kind(l.kind)).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
            }
            Spacer(minLength: 0)
            if let item { Button { cart.buying = item } label: { Text(price).mac(.body).foregroundStyle(Tide.text) }.buttonStyle(.plain).pressable().accessibilityLabel("Change the price, \(price)") } else { Text(price).mac(.body).foregroundStyle(Tide.text) }
            MacIcon(.close, "Take \(l.title) out", size: 14) { cart.remove(l) }.disabled(row.busy)
        }
        .padding(.horizontal, 6).padding(.vertical, 5).frame(minHeight: 50).opacity(row.busy ? 0.55 : 1)
        .task(id: l.key) {
            guard l.kind == .track || l.kind == .album else { return }
            if let r = await app.g.db.collection.one("wishlist", l.key) { item = MacItem(r, app, origin: Origins.wishlist) }
        }
    }
    static func kind(_ k: Offer.Kind) -> String { switch k { case .track: "Digital track"; case .album: "Digital album"; case .package: "Shipped to you"; case .discography: "Full discography" } }
}

/// The album, where wished tracks of it in the cart cost half of it or more (AC-26).
private struct AlbumTip: View {
    let rows: [CartModel.Row]
    @State private var tip: (offer: Offer, lines: [CartLine], album: Release)?
    private let app = AppModel.shared, cart = CartStore.shared
    var body: some View {
        // A stack, not a Group: a Group with nothing in it runs no task.
        VStack(alignment: .leading, spacing: 0) {
            if let tip { MacNote(text: "The whole album is \(BuyBox.money(tip.offer.least, tip.offer.currency))", action: "Swap") {
                cart.add(tip.offer, price: tip.offer.least, artist: tip.album.artist, artId: tip.album.artId) { ok in if ok { for l in tip.lines { if let now = cart.model.row(l.kind, l.itemId) { cart.remove(now.line) } } } }
            }.padding(.leading, 56) }
        }
        .task(id: rows.map(\.line)) { tip = await find() }
    }
    private func find() async -> (Offer, [CartLine], Release)? {
        var by: [Int64: [CartLine]] = [:]
        for r in rows where r.line.kind == .track && !r.busy { if let w = await app.g.db.collection.one("wishlist", r.line.key), w.albumId > 0 { by[w.albumId, default: []].append(r.line) } }
        for (album, lines) in by where !cart.model.holds(.album, album) && !app.owned.contains("a\(album)") {
            // Only an album already read: the cart asks Bandcamp for nothing more.
            guard let row = await app.g.db.cache.release("a\(album)"), let rel = try? JSONDecoder().decode(Release.self, from: Data(row.projection.utf8)),
                  let o = CartModel.offers(track: nil, record: rel, sale: nil, owned: []).first, lines.allSatisfy({ $0.currency == o.currency }) else { continue }
            if CartModel.offersAlbum(tracks: lines.map(\.price), album: o.least) { return (o, lines, rel) }
        }
        return nil
    }
}
