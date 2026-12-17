import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// Everything Bandcamp sells for a record, one picked, with an amount (AC-23, AC-24). Inline on the pages of one record, in a sheet from anywhere else.
struct BuyBox: View {
    let item: MacItem
    /// After an add from a sheet.
    var done: () -> Void = {}
    private let app = AppModel.shared, cart = CartStore.shared
    /// The wished track's own record, read for its album; the page's own address for this read alone.
    @State private var track: Offer?
    @State private var record: Release?
    @State private var sale: Sale?
    @State private var status = Status.loading
    @State private var picked: String?
    @State private var amount = ""
    @FocusState private var focus: Bool

    private var offers: [Offer] { CartModel.offers(track: track, record: record, sale: sale, owned: app.owned) }

    var body: some View {
        let all = offers, on = all.first { $0.key == picked } ?? all.first { $0.left != 0 && !$0.choices }
        VStack(alignment: .leading, spacing: 14) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 230), spacing: 10)], spacing: 10) { ForEach(all, id: \.key) { o in card(o, on: o.key == on?.key) } }
                .accessibilityElement(children: .contain).accessibilityLabel("Format")
            if status == .loading { Text("Looking for more…").mac(.small).foregroundStyle(Tide.textMuted) }
            else if status != .ready { MacNote(text: statusText(status, "Couldn't read the rest") ?? "Couldn't read the rest", action: "See on Bandcamp") { app.openOnBandcamp(item) } }
            else if all.isEmpty { MacNote(text: "Nothing here can be put in the cart", action: "See on Bandcamp") { app.openOnBandcamp(item) } }
            if let on { pay(on) }
        }
        .task(id: item.key) { await load() }
        .onChange(of: on?.key, initial: true) { if let on { take(on) } }
    }

    private func take(_ o: Offer) { amount = Self.typed(cart.model.row(o.kind, o.itemId)?.line.price ?? (o.least > 0 ? o.least : nil), o.currency) }
    private static func typed(_ d: Decimal?, _ c: String) -> String { d.map { $0.formatted(.number.precision(.fractionLength(minorDigits(c))).grouping(.never)) } ?? "" }
    static func money(_ d: Decimal, _ c: String) -> String { priceText(NSDecimalNumber(decimal: d).doubleValue, c) ?? "" }

    private func load() async {
        let g = app.g
        status = .loading; record = nil; sale = nil; picked = nil
        track = item.type == "t" ? CartStore.offer(item) : nil
        let album = item.type == "t" && item.albumId > 0
        if item.type == "t", track == nil || !album, case .ok(let r) = await Tracks.read(g.releases, "t", item.itemId, item.bandId) { track = CartModel.offers(track: nil, record: r, sale: nil, owned: []).first }
        // The record's own release call, which has its price and its page's address; then the page, for the rest.
        switch await Releases.fetch(Bandpass.shared.press, type: album ? "a" : item.type, id: album ? item.albumId : item.itemId, bandId: item.bandId) {
        case .fail(let f):
            #if DEBUG
            if Bandpass.demo, case .ok(let s) = await cart.sale(URL(string: "https://demo.bandcamp.com/album/x")!) { if !album { track = CartStore.offer(item) }; sale = s; status = .ready; return }
            #endif
            if !Task.isCancelled { status = app.status(f) }
        case .ok(let body):
            if case .ok(let r) = Releases.parse(body), album || item.type == "a" { record = r }
            guard let url = URL(string: Releases.pages(body).release), PageHost.opens(url) else { status = .changed; return }
            switch await cart.sale(url) {
            case .ok(let s): if !Task.isCancelled { sale = s; status = .ready }
            case .fail(let f): if !Task.isCancelled { status = app.status(f) }
            }
        }
    }

    private func card(_ o: Offer, on: Bool) -> some View {
        let held = cart.model.holds(o.kind, o.itemId), gone = o.left == 0
        let (name, line): (String, String) = switch o.kind {
        case .track: ("Digital track", o.title)
        case .album: ("Digital album", [o.title, record.map { Lists.tracks($0.tracks.count) }].compactMap { $0 }.joined(separator: " · "))
        case .discography: ("Full discography", o.releases.map { "\($0.formatted()) releases" } ?? "")
        case .package: (o.title, gone ? "Sold out" : [o.note, o.choices ? "Pick a size on Bandcamp" : o.left.map { "\($0.formatted()) left" }].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: " · "))
        }
        return Button { if o.choices { app.openOnBandcamp(item) } else { picked = o.key; take(o) } } label: {
            VStack(alignment: .leading, spacing: 3) {
                HStack { Text(name).font(.tide(15, weight: 500)).lineLimit(1); Spacer(minLength: 0); if held { TideIcon(.check, size: 16).foregroundStyle(Tide.accent).accessibilityLabel("In the cart") } }
                Text(line).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
                Group { if o.least > 0 { Text("\(Self.money(o.least, o.currency))\(Text(" or more").font(.tide(12.5)).foregroundStyle(Tide.textMuted))") } else { Text("Name your price") } }.mac(.strong).padding(.top, 5)
            }
            .foregroundStyle(Tide.text).padding(.horizontal, 15).padding(.vertical, 13).frame(maxWidth: .infinity, alignment: .leading)
            .background(on ? Tide.accentTint : Tide.surface1, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(on ? Tide.accent : .clear, lineWidth: 1.5) }.contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(gone ? nil : .link).disabled(gone).opacity(gone ? 0.45 : 1).accessibilityAddTraits(on ? .isSelected : [])
    }

    private func pay(_ o: Offer) -> some View {
        let row = cart.model.row(o.kind, o.itemId), typed = CartModel.amount(amount), why = CartModel.refusal(o, price: typed), same = row?.line.price == typed
        return VStack(alignment: .leading, spacing: 12) {
            MacFlow(gap: 8) {
            HStack(spacing: 3) {
                Text(Self.money(1, o.currency).replacingOccurrences(of: "1", with: "")).foregroundStyle(Tide.textMuted)
                TextField("0", text: $amount).textFieldStyle(.plain).frame(width: 72).focused($focus).onSubmit { add(o) }.accessibilityLabel("Your price")
            }
            .font(.tide(17)).foregroundStyle(Tide.text).padding(.horizontal, 12).frame(height: 44).background(Tide.surface2, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay { if why != nil || focus { RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(why != nil ? Tide.text : Tide.accent, lineWidth: 2) } }
            ForEach(Array(CartModel.amounts(o).enumerated()), id: \.offset) { i, a in MacChip(i == 0 && o.least > 0 ? "Minimum" : Self.money(a, o.currency), on: typed == a) { amount = Self.typed(a, o.currency) } }
            MacChip("Send as a gift") { app.openOnBandcamp(item) }
            }
            HStack(spacing: 8) {
            if let row, same { MacButton("Take out of the cart", big: true) { cart.remove(row.line) }.disabled(row.busy) }
            else { MacButton(row == nil ? "Add to cart" : "Change the price", icon: .cart, main: true, big: true) { add(o) }.disabled(row?.busy == true) }
            MacButton("Check out now", big: true) { if row != nil, same { cart.checkOut(); done() } else { add(o) { cart.checkOut() } } }
            }
        }
    }

    private func add(_ o: Offer, _ then: @escaping () -> Void = {}) {
        let price = CartModel.amount(amount)
        switch CartModel.refusal(o, price: price) {
        case .noAmount: app.say("Name your price"); focus = true
        case .underLeast: app.say("The least it sells for is \(Self.money(o.least, o.currency))"); focus = true
        case nil:
            cart.add(o, price: price ?? o.least, artist: item.artist, artId: item.artId) { ok in if ok { app.say("Added to the cart", "Cart") { app.nav.panel = .cart }; then() } }
            done()
        }
    }
}

/// The same in a sheet, for a price pressed on a cover, a row or a menu.
struct BuySheet: View {
    let item: MacItem
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(spacing: 14) {
                Art(item.art, radius: 10, size: 56)
                VStack(alignment: .leading, spacing: 2) { Text(item.title).mac(.title).foregroundStyle(Tide.text).lineLimit(1).accessibilityAddTraits(.isHeader); Text(item.artist).mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1) }
                Spacer(minLength: 0)
                MacIcon(.close, "Close") { dismiss() }.keyboardShortcut(.cancelAction)
            }
            ScrollView { BuyBox(item: item, done: { dismiss() }) }.scrollBounceBehavior(.basedOnSize)
        }
        .padding(24).frame(width: 620).frame(minHeight: 300, maxHeight: 640).background(Flat.side)
    }
}

/// What a checkout brought, with its files at hand (AC-29).
struct BoughtSheet: View {
    let rows: [CollectionRow]
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        let items = rows.map { MacItem($0, AppModel.shared, origin: Origins.collection) }
        VStack(alignment: .leading, spacing: 18) {
            Text(rows.count == 1 ? "\(rows[0].title) is yours" : "\(rows.count.formatted()) purchases in your collection").font(.tide(24, weight: 500)).foregroundStyle(Tide.text).lineLimit(2).accessibilityAddTraits(.isHeader)
            ScrollView { LazyVGrid(columns: [GridItem(.adaptive(minimum: 84), spacing: 10)], spacing: 10) { ForEach(items) { Art($0.art, radius: 10, size: 84).accessibilityLabel("\($0.title), \($0.artist)") } } }.frame(maxHeight: 290).scrollBounceBehavior(.basedOnSize)
            HStack(spacing: 8) { DownloadMany(items: items, big: true) { dismiss() }; MacButton("Not now", big: true) { dismiss() }.keyboardShortcut(.cancelAction) }
        }
        .padding(24).frame(width: 520).background(Flat.side)
    }
}
