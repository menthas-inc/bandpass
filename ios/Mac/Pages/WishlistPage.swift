import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// The wishlist (039 AC-19 to AC-22): the list beside one record to hear and buy, or the same wishes as covers.
struct WishlistPage: View {
    static let built = true
    static let source = "Playing from your wishlist"
    let tab: TabState
    private let app = AppModel.shared, p = Playing.shared, cart = CartStore.shared
    @State private var l = ListHold<CollectionRow>()
    @State private var rows: [CollectionRow]?
    @State private var settle = Settle(ms: 350)
    @State private var notInCart = false
    @FocusState private var focus: Bool
    @State private var width: CGFloat = 1000

    private var grid: Bool { tab.look.part == "grid" }

    var body: some View {
        let hold = CollectionHold.shared, name = CollectionStore.list(of: .wishlist), db = app.g.db
        let origin = l.sel.order == .taste ? Origins.taste(Origins.wishlist) : Origins.wishlist
        let all = rows ?? [], inCart = all.filter { r in Offer.Kind(rawValue: r.type).map { cart.model.holds($0, r.itemId) } ?? false }.count
        var r = MacRanked(tab: tab, l: l, rows: all, position: "Date added", list: .wishlist, filters: grid || l.sel.purchasable ? [.purchasable, .albums] : [.albums], noun: ("wish", "wishes")) { MacItem($0, app, origin: origin) }
        if inCart > 0 || notInCart { r.extra = (MacChipSpec(name: "Not in cart", count: all.count - inCart, on: notInCart) { notInCart.toggle() }, { !cart.holds($0) }) }
        let items = r.items, byKey = Dictionary(all.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a }), shown = items.compactMap { byKey[$0.key] }
        let status = rows == nil ? Status.loading : hold.status
        return Group {
            if grid { covers(r, items, shown, status, origin) } else { audition(r, items, shown, status, origin) }
        }
        .names(.wishlist, "Wishlist")
        .task { hold.load(.wishlist) }
        .reads(name, { await db.collection.flow(name) }) { rows = $0 }
        .ranks(r)
    }

    // MARK: Covers

    private func covers(_ r: MacRanked<CollectionRow>, _ items: [MacItem], _ shown: [CollectionRow], _ status: Status, _ origin: String) -> some View {
        MacScroll(tab: tab, ready: r.ready) {
            MacHead(title: "Wishlist") { Text(Self.total(shown).map { "\($0) in all" } ?? "") } trailing: {
                HStack(spacing: 8) {
                    if let first = items.first(where: \.playable) {
                        MacButton("Play", icon: .play, main: true) { p.play(playable(Array(shown.drop { $0.key != first.key }), origin, .wishlist), Self.source, first.key) }
                        MacButton("Shuffle", icon: .shuffle) { app.shuffle(items, Self.source) }
                    }
                    MacButton("Audition", icon: .play) { tab.look.part = nil }
                }
            }
        } tools: {
            r.tools(shown: items.count, reading: CollectionHold.shared.reading != nil)
        } content: {
            reading
            r.content(items, status: status, failed: "Couldn't refresh your wishlist", none: "Your wishlist is empty", retry: { CollectionHold.shared.load(.wishlist) }) { i in
                p.play(playable(Array(shown.drop { $0.key != i.key }), origin, .wishlist), Self.source, i.key)
            }
        }
    }
    @ViewBuilder private var reading: some View {
        let hold = CollectionHold.shared
        if let n = hold.reading { MacProgress(text: "Reading \(n.done.formatted()) of \(n.of.formatted())", fraction: n.of > 0 ? Double(n.done) / Double(n.of) : 0, stop: { hold.stop() }) }
    }
    /// What they cost together, each currency on its own: the largest three, and that there are others.
    private static func total(_ rows: [CollectionRow]) -> String? {
        var by: [String: Double] = [:]
        for r in rows where r.purchasable && r.price > 0 { by[r.currency, default: 0] += r.price }
        let most = Dictionary(grouping: rows.filter { $0.purchasable && $0.price > 0 }, by: \.currency).sorted { ($0.value.count, $1.key) > ($1.value.count, $0.key) }.map(\.key)
        if most.isEmpty { return nil }
        return most.prefix(3).compactMap { priceText(by[$0] ?? 0, $0) }.joined(separator: " + ") + (most.count > 3 ? " and more" : "")
    }

    // MARK: One record at a time

    private func audition(_ r: MacRanked<CollectionRow>, _ items: [MacItem], _ shown: [CollectionRow], _ status: Status, _ origin: String) -> some View {
        let wishes = shown.map { Audition.Wish(key: $0.key, albumId: $0.albumId) }
        let here = p.ref != nil && p.source == Self.source && !p.elsewhere(), playing = here ? p.ref.flatMap { Audition.wish(of: $0, on: tab.look.on, wishes) } : nil
        let on = tab.look.on.flatMap { k in shown.contains { $0.key == k } ? k : nil } ?? shown.first?.key
        func play(_ k: String) {
            let from = Array(shown.drop { $0.key != k })
            tab.look.on = k
            guard let first = from.first, !first.preorder, first.featuredTrackId > 0 else { app.say("Nothing to play here yet"); return }
            p.play(playable(from, origin, .wishlist), Self.source, k)
        }
        func press(_ k: String) { if playing == k { p.toggle() } else { play(k) } }
        func step(_ by: Int) {
            guard let k = Audition.step(tab.look.on ?? on, by, wishes) else { return }
            tab.look.on = k; settle.then { if tab.look.on == k, !(playing == k && p.sounding) { play(k) } }
        }
        /// Off the wishlist; the music and the place go on with the next (AC-21).
        func remove(_ row: CollectionRow) {
            let next = Audition.after(row.key, wishes), was = playing == row.key
            if was, let next, Audition.step(row.key, 1, wishes) != nil { play(next) } else { tab.look.on = next }
            let item = HeartItem(key: row.key, type: row.type, id: row.itemId, bandId: row.bandId), db = app.g.db, name = CollectionStore.list(of: .wishlist)
            p.press(item, off: {
                Task { await db.collection.remove(name, row.key) }
                app.say("Removed from your wishlist", "Undo", seconds: 6) { p.press(item); Task { await db.collection.upsert([row]) }; tab.look.on = row.key }
            })
        }
        return HStack(spacing: 0) {
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack { Text("Wishlist").font(.tide(34, weight: 500)).tracking(-0.6).foregroundStyle(Tide.text).accessibilityAddTraits(.isHeader); Spacer(minLength: 0); MacIcon(.grid, "Show as a grid") { tab.look.part = "grid" } }
                    MacFlow {
                        MacOrderMenu(order: r.l.sel.orderLabel(r.position), orders: r.orders)
                        ForEach(r.chips) { c in MacChip(c.name, count: c.count, on: c.on, action: c.toggle) }
                        MacFilters(on: r.filtersOn) { r.filterGroups }
                    }
                    MacField(prompt: "Filter the wishlist", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus)
                }
                .padding(.init(top: 18, leading: 14, bottom: 10, trailing: 14)).overlay(alignment: .bottom) { Rectangle().fill(Tide.outline).frame(height: 1) }
                ScrollViewReader { scroll in
                    ScrollView {
                        LazyVStack(spacing: 0) {
                            Group {
                                reading
                                if let s = r.l.slow.reading { MacProgress(text: "Reading \(s.done.formatted()) of \(s.of.formatted())", fraction: s.of > 0 ? Double(s.done) / Double(s.of) : 0, stop: { r.l.slow.stop() }) }
                                else if r.l.slow.more > 0 { MacNote(text: "", action: "Read the next 800") { r.l.readSlow(r.rows) } }
                                MacStatus(status: status, failed: "Couldn't refresh your wishlist", retry: { CollectionHold.shared.load(.wishlist) })
                            }
                            .padding(.horizontal, 8)
                            if items.isEmpty, r.ready, !r.rows.isEmpty { MacEmpty(title: "Nothing left", action: "Clear filters") { r.clear() } }
                            ForEach(items) { i in WishRow(item: i, on: i.key == on, sounding: playing == i.key && p.sounding, starting: p.starting == i.key) { press(i.key) }.id(i.key) }
                        }
                        .padding(6)
                    }
                    .onChange(of: on, initial: true) { if let on { scroll.scrollTo(on) } }
                }
            }
            .frame(width: min(320, max(250, width * 0.3))).background(Tide.mapBase.opacity(0.8)).overlay(alignment: .trailing) { Rectangle().fill(Tide.outline).frame(width: 1) }
            if let row = shown.first(where: { $0.key == on }), let item = items.first(where: { $0.key == on }) {
                WishStage(row: row, item: item, here: playing == row.key, start: { press(row.key) }, remove: { remove(row) }) { release, track in
                    tab.look.on = row.key
                    guard var ref = Tracks.refsOf(release, bandId: row.bandId).first(where: { $0.trackId == track }) else { return }
                    ref.origin = origin; ref.guest = app.guest
                    p.play([ref] + playable(Array(shown.drop { $0.key != row.key }.dropFirst()), origin, .wishlist), Self.source, "track\(track)")
                }
                .id(row.key)
            } else {
                Group { if rows?.isEmpty == true, status == .ready { MacEmpty(title: "Your wishlist is empty", action: nil) {} } else { Color.clear } }.frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        // The next wish starts by itself: the record in view follows the music.
        .onChange(of: playing) { if let playing { tab.look.on = playing } }
        .onChange(of: Steps(wishes: wishes.map(\.key), on: on, playing: playing, origin: origin), initial: true) { app.nav.arrows = { step($0) } }
        .onDisappear { app.nav.arrows = nil; settle.cancel() }
    }
    private struct Steps: Equatable { var wishes: [String], on: String?, playing: String?, origin: String }
}

private struct WishRow: View {
    let item: MacItem, on: Bool, sounding: Bool, starting: Bool, press: () -> Void
    @State private var over = false
    var body: some View {
        let held = CartStore.shared.holds(item)
        Button(action: press) {
            HStack(spacing: 10) {
                Art(item.art, radius: 8, size: 44)
                VStack(alignment: .leading, spacing: 1) { Text(item.title).mac(.body).foregroundStyle(Tide.text).lineLimit(1); Text(item.artist).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1) }
                Spacer(minLength: 0)
                if sounding { Wave(playing: true) } else if starting { Text("…").foregroundStyle(Tide.accent) } else if held { TideIcon(.cart, size: 15).foregroundStyle(Tide.accent) } else { Text(item.cost).mac(.number).foregroundStyle(Tide.textMuted) }
            }
            .padding(.horizontal, 8).frame(height: 56).background(on ? Tide.surfaceSelected : over ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(.link).onHover { over = $0 }.contextMenu { MacItemMenu(item: item) }.opensInTab(item.page)
        .accessibilityElement(children: .ignore).accessibilityLabel("\(item.title), \(item.artist)").accessibilityValue([sounding ? "Playing" : nil, held ? "In the cart" : item.cost].compactMap { $0 }.joined(separator: ", "))
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton).accessibilityAction(.default, press)
    }
}

/// The record in view: its cover and what it is, the tracks of its album, what it sells for, then more of the kind.
private struct WishStage: View {
    let row: CollectionRow, item: MacItem, here: Bool, start: () -> Void, remove: () -> Void, play: (Release, Int64) -> Void
    private let app = AppModel.shared, p = Playing.shared
    @State private var record: Release?
    @State private var why: Failure?
    @State private var tries = 0
    @State private var buy = false

    var body: some View { GeometryReader { g in page(g.size.width) }.task(id: tries) { await read() } }

    private func page(_ width: CGFloat) -> some View {
        let wide = width >= 760 + 68, layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 28)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 28))
        let artist = record?.artist.isEmpty == false ? record!.artist : row.artist
        return ScrollViewReader { scroll in ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                layout {
                    facts(width).frame(maxWidth: .infinity, alignment: .leading)
                    tracks.frame(width: wide ? max(320, (width - 96) * 0.45) : nil).frame(height: min(wide ? 420 : 340, 60 + 44 * CGFloat(max(record?.tracks.count ?? 4, 1))))
                }
                if buy { BuySection(item: item).padding(.top, 16).id("buy").task { try? await Task.sleep(for: .milliseconds(80)); withAnimation(.smooth(duration: 0.3)) { scroll.scrollTo("buy", anchor: .bottom) } } }
                VStack(alignment: .leading, spacing: 44) {
                    LikeShelf(item: item)
                    ArtistShelf(bandId: row.bandId, name: artist, but: [row.key, "a\(row.albumId)"])
                }
                .padding(.top, 48)
            }
            .padding(.horizontal, 34).padding(.top, 30).padding(.bottom, 40)
        } }
    }

    private func read() async {
        why = nil
        // The arrows pass over many; the one they stop on is read.
        try? await Task.sleep(for: .milliseconds(350))
        if Task.isCancelled { return }
        switch await Tracks.read(app.g.releases, row.albumId > 0 ? "a" : row.type, row.albumId > 0 ? row.albumId : row.itemId, row.bandId) {
        case .ok(let r): if !Task.isCancelled { record = r }
        case .fail(let f): if !Task.isCancelled { why = f }
        }
    }

    private func facts(_ width: CGFloat) -> some View {
        let released = record.flatMap { $0.releaseDate > 0 ? Date(timeIntervalSince1970: Double($0.releaseDate)).formatted(.dateTime.month(.abbreviated).year()) : nil }
        let by = (app.buyers[Taste.key(row.key, row.type, row.albumId)] ?? app.buyers[row.key] ?? []).filter { app.followedFans.contains($0) }.prefix(6)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom, spacing: 20) {
                Button { app.nav.show(item.page) } label: { Art(item.art, radius: 16, size: width < 640 ? 130 : 180) }.buttonStyle(.plain).pressable().accessibilityLabel("Open \(row.title)")
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 4) {
                        Text(row.type == "a" ? "Album" : "Track")
                        if row.albumId > 0 { Text("from"); MacLink(record?.title ?? "its album", color: Tide.accent, to: item.page) }
                    }
                    .mac(.body).foregroundStyle(Tide.textMuted)
                    Text(row.title).font(.tide(30, weight: 500)).tracking(-0.5).foregroundStyle(Tide.text).lineLimit(3).fixedSize(horizontal: false, vertical: true).padding(.vertical, 5).accessibilityAddTraits(.isHeader)
                    MacLink(row.artist, .title, color: Tide.accent, to: item.bandPage)
                    Text([released, row.supporters > 0 ? "\(row.supporters.formatted()) \(row.supporters == 1 ? "buyer" : "buyers")" : nil, row.added > 0 ? "wishlisted \(Date(timeIntervalSince1970: Double(row.added)).formatted(.dateTime.month(.abbreviated).year()))" : nil].compactMap { $0 }.joined(separator: " · "))
                        .mac(.body).foregroundStyle(Tide.textMuted).padding(.top, 8)
                }
            }
            Group { if here { Position() } else { MacButton(p.starting == row.key ? "Starting…" : "Start auditioning", icon: .play, main: true, big: true, action: start).disabled(!item.playable) } }.frame(minHeight: 44).padding(.top, 20)
            MacFlow(gap: 8) { BuyButton(item: item, open: $buy); FollowButton(bandId: row.bandId, name: row.artist, big: true) }.padding(.top, 14)
            MacFlow(gap: 8) {
                if let like = app.likeThis { MacButton("More like this", icon: .moreLike) { like(item.seed) } }
                MacButton("Playlist", icon: .playlistAdd) { app.addToPlaylist(item) }.disabled(!item.playable)
                MacButton("Remove from wishlist", icon: .close, action: remove)
            }
            .padding(.top, 10)
            if !by.isEmpty { HStack(spacing: 6) { Text("Bought by").mac(.body).foregroundStyle(Tide.textMuted); ForEach(Array(by), id: \.self) { f in MacLink(app.fanNames[f] ?? "a fan you follow", color: Tide.accent, to: .at(.fan(f))) } }.padding(.top, 18) }
        }
    }

    private var tracks: some View {
        let whole = row.type == "a"
        return VStack(spacing: 0) {
            HStack(spacing: 10) {
                Text(record?.title ?? row.title).mac(.strong).foregroundStyle(Tide.text).lineLimit(1); Spacer(minLength: 0)
                if whole { wished("Album wishlisted") } else if let r = record { Text(Lists.tracks(r.tracks.count)).mac(.number).foregroundStyle(Tide.textMuted) }
            }
            .padding(.horizontal, 18).frame(height: 48)
            ScrollViewReader { scroll in
                ScrollView {
                    LazyVStack(spacing: 0) {
                        if let r = record { ForEach(r.tracks, id: \.id) { line(r, $0).id($0.id) } }
                        else if let why { MacNote(text: app.failed(why, "Couldn't open this"), action: "Try again") { tries += 1 }.padding(.horizontal, 10) }
                        else { Text("Opening…").mac(.body).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, minHeight: 44) }
                    }
                    .padding(.horizontal, 8).padding(.bottom, 8)
                }
                .onChange(of: record?.key, initial: true) { if record != nil, row.type == "t" { scroll.scrollTo(row.itemId, anchor: .center) } }
            }
        }
        .background(Tide.sheetFlat.opacity(0.82), in: RoundedRectangle(cornerRadius: 20, style: .continuous)).accessibilityElement(children: .contain).accessibilityLabel("Tracks")
    }
    private func wished(_ words: String) -> some View { HStack(spacing: 5) { TideIcon(.heartFilled, size: 13); Text(words).mac(.tiny) }.foregroundStyle(Tide.accent).fixedSize() }

    private func line(_ r: Release, _ t: ReleaseTrack) -> some View {
        let now = here && p.ref?.trackId == t.id, mine = row.type == "t" && t.id == row.itemId
        return HStack(spacing: 2) { Button { if now { p.toggle() } else { play(r, t.id) } } label: {
            HStack(spacing: 12) {
                Group { if now, p.sounding { Wave(playing: true) } else { Text("\(max(t.num, 1))").mac(.number).foregroundStyle(Tide.textMuted) } }.frame(width: 20)
                Text(t.title).mac(.body).foregroundStyle(now ? Tide.accent : t.streamable ? Tide.text : Tide.textDisabled).lineLimit(1)
                if mine { wished("Wishlisted") }
                Spacer(minLength: 0)
                if t.duration > 0 { Text(Tide.clock(t.duration)).mac(.number).foregroundStyle(Tide.textMuted) }
            }
            .padding(.horizontal, 10).frame(minHeight: 44).background(mine ? Tide.surfaceSelected : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(!t.streamable).pointerStyle(t.streamable ? .link : nil).accessibilityValue(now ? "Playing" : "")
            // The prototype's price per track: the track's own offers in the sheet.
            if !app.owned.contains(r.key), !app.owned.contains("t\(t.id)"), r.purchasable { MacIcon(.cart, "Buy \(t.title)") { CartStore.shared.buying = MacItem(track: t, of: r, bandId: r.bandId > 0 ? r.bandId : row.bandId) } }
        }
    }
}
