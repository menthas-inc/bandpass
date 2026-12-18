import BPData
import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// Home (AC-18): what was playing beside one album found for the person, then their own music, then what is new. Nothing here asks Bandcamp for more than the feed's own refresh; a shelf with nothing in it is not drawn.
struct HomePage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    @State private var owned: [CollectionRow] = []
    @State private var wishes: [CollectionRow] = []
    @State private var history: [HistoryRow] = []
    @State private var home = MacHome()
    @State private var made = false
    @State private var arts: [String: [Int64]] = [:]
    @State private var tries: [SceneHit] = []
    /// The two lists under Home's shelves are read as their own pages read them, one after the other, and not again for ten minutes.
    @MainActor private static var asked: Int64 = 0
    private let hold = CollectionHold.shared

    private struct Ask: Equatable { var owned: [CollectionRow], feed: [FeedItem], heard: Set<String>, history: [HistoryRow], fans: Set<Int64> }
    private struct Tries: Equatable { var index: Int, mine: Int, ids: [Int64] }

    var body: some View {
        let db = app.g.db, has = app.connected != nil
        let mine = Dictionary(owned.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a }), feed = Dictionary(app.items.map { ($0.key, $0) }, uniquingKeysWith: { a, _ in a })
        let radios = has ? Scenes.own(app.radio.index?.scenes ?? [], app.ownRadios ?? []) : [], lists = app.playlists ?? []
        MacScroll(tab: tab, ready: made) {
            bills(mine, has)
        } tools: {
            EmptyView()
        } content: {
            if owned.isEmpty, let n = hold.reading { MacProgress(text: "Reading \(n.done.formatted()) of \(n.of.formatted())", fraction: n.of > 0 ? Double(n.done) / Double(n.of) : 0, stop: { hold.stop() }) }
            VStack(alignment: .leading, spacing: 44) {
                bought("Pick up again", home.again, mine)
                if !lists.isEmpty { MacShelf(title: "Your playlists", count: nil, go: .playlists, ids: lists.map(\.id)) { id in if let l = lists.first(where: { $0.id == id }) { PlaylistTile(p: l, arts: arts[id] ?? []) { EmptyView() } } } }
                radioShelf("Your radios", radios, go: .at(.yours)) { "\($0.count.formatted()) of yours" }
                bought("Bought and never played", home.never, mine)
                bought("Around \(Date(timeIntervalSinceNow: -365 * 86_400).formatted(.dateTime.month(.wide).year()))", home.year, mine)
                if let r = home.seeds.first.flatMap({ mine[$0] }) { because(r) }
                stories("New from artists you follow", home.fresh, feed)
                stories("Fans you follow are buying", home.crowd, feed)
                if !wishes.isEmpty {
                    MacShelf(title: "Waiting on your wishlist", count: nil, go: .wishlist, ids: wishes.map(\.key)) { key in
                        if let w = wishes.first(where: { $0.key == key }) { MacCard(item: MacItem(w, app, origin: Origins.wishlist)) { i in p.play(playable(Array(wishes.drop { $0.key != i.key }), Origins.wishlist, .wishlist), "Playing from your wishlist", i.key) } }
                    }
                }
                if home.seeds.count > 1, let r = mine[home.seeds[1]] { because(r) }
                radioShelf("Radios to try", tries, go: .radio) { $0.place.kind.name }
                if has, !app.fansLeft.isEmpty {
                    let fans = Array(app.fansLeft.prefix(24))
                    MacShelf(title: "Fans to follow", count: nil, go: .fans, ids: fans.map { String($0.fanId) }) { id in if let f = fans.first(where: { String($0.fanId) == id }) { FanTile(id: f.fanId, name: f.name, imageId: f.imageId, line: "\(f.before.formatted()) of yours first") } }
                }
            }
        }
        .names(.home, "Home")
        .reads("owned", { await db.collection.flow("owned") }) { owned = $0 }
        .reads("wishlist", { await db.collection.flow("wishlist") }) { wishes = Array($0.filter { !app.owned.contains($0.key) }.prefix(MacHome.shelf)) }
        .reads(0, { await db.play.history() }) { history = $0 }
        .task(id: Ask(owned: owned, feed: app.items, heard: app.heard, history: history, fans: app.followedFans)) {
            let o = owned, f = app.items, h = app.heard, at = history.map { (key: $0.key, at: $0.at) }, fans = app.followedFans, now = nowMs() / 1000
            let m = await offMain { MacHome.make(owned: o, feed: f, heard: h, heardAt: at, followed: fans, now: now) }
            if !Task.isCancelled { home = m; made = true }
        }
        .task(id: app.playlists) { arts = await app.playlistArts() }
        .task {
            guard nowMs() - Self.asked > 600_000 else { return }
            Self.asked = nowMs()
            hold.load(.owned); await hold.job?.value
            if !Task.isCancelled { hold.load(.wishlist) }
        }
        .task { if app.connectedNow { await app.loadScenes(); await app.g.sync.list() } }
        .onChange(of: app.radio.index != nil && (app.ownRadios != nil || app.radio.failed) && app.radio.plays != nil && app.radio.discover.isEmpty, initial: true) { _, ready in if ready { app.otherRadios() } }
        .task(id: Tries(index: app.radio.index?.scenes.count ?? 0, mine: app.ownRadios?.count ?? 0, ids: app.radio.discover)) {
            let index = app.radio.index?.scenes ?? [], ids = app.radio.discover, own = Dictionary((app.ownRadios ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            let t = await offMain { let by = Dictionary(index.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }); return ids.compactMap { by[$0]?.hit(own[$0]) } }
            if !Task.isCancelled { tries = t }
        }
    }

    // MARK: The two at the top

    @ViewBuilder private func bills(_ mine: [String: CollectionRow], _ has: Bool) -> some View {
        let now = p.ref, last = now == nil ? (home.again.first ?? owned.first?.key).flatMap { mine[$0] } : nil
        let not = now?.releaseKey ?? last?.key
        let find = has ? app.recs.first { $0.key != not && $0.drawable && !app.owned.contains($0.key) && !Ranking.heard($0.key, $0.albumId, app.heard) } : nil
        let two = [now != nil || last != nil, find != nil].filter { $0 }.count
        if two > 0 { BillRow(count: two) {
            if let now {
                let q = p.shown, page = Page.at(.album(type: now.type, id: now.tralbumId, band: now.bandId, track: now.trackId))
                Bill(art: now.artId, over: "Carry on", title: now.title, artist: now.artist, page: page, band: now.bandId, sub: "\(Playing.list(p.source)) · \((q.index + 1).formatted()) of \(q.queue.count.formatted())") {
                    MacButton(p.sounding ? "Pause" : "Play", icon: p.sounding ? .pause : .play, main: true, big: true) { p.toggle() }
                }
            } else if let last {
                let i = MacItem(last, app, origin: Origins.collection)
                Bill(art: last.artId, over: "Carry on with", title: last.title, artist: last.artist, page: i.page, band: last.bandId, sub: "Bought \(bought(last.added))") {
                    MacButton("Play", icon: .play, main: true, big: true) { p.play(playable([last], Origins.collection, .owned), "Playing \(last.title)", last.key) }
                }
            }
            if let find {
                let i = MacItem(find, app, origin: Origins.forYou), on = p.heart(i.key) == .on
                Bill(art: find.artId, over: "Found for you", title: find.title, artist: find.artist, page: i.page, band: find.bandId, sub: find.reason) {
                    MacButton("Play", icon: .play, main: true, big: true) {
                        let rest = app.recs.drop { $0.key != find.key }.filter { $0.key == find.key || !app.owned.contains($0.key) && !Ranking.heard($0.key, $0.albumId, app.heard) }
                        p.play(app.started(Recs.refs(Array(rest), origin: Origins.forYou), .forYou), "Playing from For you", find.key)
                    }
                    MacButton("Wishlist", icon: on ? .heartFilled : .heart, on: on, big: true) { p.press(i.heart) }
                }
            }
        }.padding(.bottom, 64) }
    }

    /// In whole days: "today", "yesterday", "3 weeks ago".
    private func bought(_ at: Int64) -> String {
        let f = RelativeDateTimeFormatter(); f.dateTimeStyle = .named
        let c = Calendar.current, days = c.dateComponents([.day], from: c.startOfDay(for: Date(timeIntervalSince1970: Double(at))), to: c.startOfDay(for: .now)).day ?? 0
        return f.localizedString(from: days < 14 ? DateComponents(day: -days) : days < 60 ? DateComponents(weekOfMonth: -days / 7) : days < 730 ? DateComponents(month: -days / 30) : DateComponents(year: -days / 365))
    }

    // MARK: Shelves

    @ViewBuilder private func bought(_ title: String, _ keys: [String], _ mine: [String: CollectionRow]) -> some View {
        let keys = keys.filter { mine[$0] != nil }
        if !keys.isEmpty {
            MacShelf(title: title, count: nil, go: .collection, ids: keys) { key in
                if let r = mine[key] { MacCard(item: MacItem(r, app, origin: Origins.collection)) { i in p.play(playable(keys.drop { $0 != i.key }.compactMap { mine[$0] }, Origins.collection, .owned), "Playing from your collection", i.key) } }
            }
        }
    }
    @ViewBuilder private func stories(_ title: String, _ keys: [String], _ feed: [String: FeedItem]) -> some View {
        // The feed may have moved on since the shelf was made.
        let keys = keys.filter { feed[$0] != nil }
        if !keys.isEmpty {
            MacShelf(title: title, count: nil, go: .feed, ids: keys) { key in
                if let i = feed[key] { MacCard(item: MacItem(FeedEntry.Row(item: i, line: FeedModel.line(i, app.followedFans), heard: Ranking.heard(key, i.albumId, app.heard)), app)) { c in p.play(feedRefs(keys.drop { $0 != c.key }.compactMap { feed[$0] }, origin: Origins.feed), "Playing from your feed", c.key) } }
            }
        }
    }
    @ViewBuilder private func radioShelf(_ title: String, _ hits: [SceneHit], go: Page, _ line: @escaping (SceneHit) -> String) -> some View {
        if !hits.isEmpty { MacShelf(title: title, count: nil, go: go, ids: hits.prefix(30).map { String($0.id) }) { id in if let h = hits.first(where: { String($0.id) == id }) { RadioTile(h: h, line: line(h)) } } }
    }
    private func because(_ r: CollectionRow) -> some View { LikeShelf(item: MacItem(r, app, origin: Origins.collection), title: "Because you bought \(r.title)") }
}

/// Side by side, or one under the other where the page is narrow.
private struct BillRow<Content: View>: View {
    let count: Int
    @ViewBuilder let content: Content
    @Environment(\.pageWidth) private var w
    var body: some View {
        if w - 2 * Mac.pad >= 980, count > 1 { HStack(alignment: .top, spacing: 20) { content } } else { VStack(spacing: 20) { content } }
    }
}

/// One record in the light of its own cover.
private struct Bill<Actions: View>: View {
    let art: Int64, over: String, title: String, artist: String, page: Page, band: Int64, sub: String
    @ViewBuilder let actions: Actions
    @State private var width: CGFloat = 0
    @Environment(\.windowHeight) private var h
    var body: some View {
        // A short window keeps the cover and the name smaller, so the card leaves room for the page under it.
        let short = h < Mac.short, url = TrackRef.artUrl(art, size: 16).flatMap(URL.init(string:)), side = min(max(width * 0.34, 150), short ? 180 : 260)
        HStack(alignment: .bottom, spacing: 28) {
            Button { AppModel.shared.nav.show(page) } label: { Art(url, radius: 16, size: side).shadow(color: .black.opacity(0.4), radius: 20, y: 14) }.buttonStyle(.plain).pointerStyle(.link).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(over).mac(.body).foregroundStyle(Tide.text)
                Button { AppModel.shared.nav.show(page) } label: { Text(title).font(.tide(width < 560 || short ? 30 : 38, weight: 500)).tracking(-0.6).foregroundStyle(Tide.text).lineLimit(3).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                    .buttonStyle(.plain).pressable().padding(.vertical, 8).accessibilityAddTraits(.isHeader)
                MacLink(artist, .title, color: Tide.accent, to: .at(.band(band)))
                if !sub.isEmpty { Text(sub).mac(.body).foregroundStyle(Tide.text).lineLimit(2).padding(.top, 10) }
                MacFlow(gap: 8) { actions }.padding(.top, 18)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(28).frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .background { Color.clear.overlay { Art(url, radius: 0, size: max(width, 1) * 1.3).blur(radius: 60).saturation(1.3).colorMultiply(Color(white: 0.45)).opacity(0.6) }.accessibilityHidden(true) }
        .background(Flat.player).clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous)).opensInTab(page)
        .accessibilityElement(children: .contain)
    }
}
