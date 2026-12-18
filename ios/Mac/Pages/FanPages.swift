import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// What the app already knows of a fan, for any fan id: the feed's names first, then the nightly list's.
enum MacFans {
    @MainActor static func name(_ id: Int64) -> String {
        let app = AppModel.shared
        return app.fanNames[id].flatMap { $0.isEmpty ? nil : $0 } ?? app.allFans.first { $0.fanId == id }?.name ?? "A fan"
    }
    @MainActor static func image(_ id: Int64) -> Int64 {
        let app = AppModel.shared
        return app.fanImages[id].flatMap { $0 > 0 ? $0 : nil } ?? app.allFans.first { $0.fanId == id }?.imageId ?? 0
    }
}

/// A fan: a round face, a name that leads to their page, a line. `menu`: more entries for its menu.
private func fanTile<More: View>(_ id: Int64, _ line: String, @ViewBuilder menu: () -> More) -> some View {
    let name = MacFans.name(id), image = MacFans.image(id)
    return MacTile(title: name, line: line, to: .at(.fan(id)), cover: { s in Face(name: name, url: imageUrl(image, size: 9), radius: s / 2, size: s) }, menu: menu)
}

/// Fans to follow (the server's, not drawn without it) and the fans the person follows (039 AC-41).
struct FansPage: View {
    let tab: TabState
    static let built = true
    private enum By: Hashable { case active, name }
    private let app = AppModel.shared
    @State private var by = By.active
    @State private var week: [Int64: Int] = [:]
    @FocusState private var focus: Bool

    var body: some View {
        let q = tab.look.query, g = app.g, picks = app.connectedNow ? Array(app.fansLeft.prefix(30)) : []
        let followed = Array(app.followedFans), name = { MacFans.name($0) }
        let ordered = by == .name ? followed.sorted { name($0).localizedCaseInsensitiveCompare(name($1)) == .orderedAscending } : MacPeople.mostActive(followed, week: week, name: name)
        let ids = ordered.filter { ListText.keeps(name($0), "", q) }
        MacScroll(tab: tab, ready: true) {
            VStack(alignment: .leading, spacing: 0) {
                MacHead(title: "Fans") { EmptyView() } trailing: { EmptyView() }
                if !picks.isEmpty {
                    MacShelf(title: "Fans to follow", count: nil, go: nil, ids: picks.map { String($0.fanId) }) { key in
                        if let f = picks.first(where: { String($0.fanId) == key }) {
                            VStack(alignment: .leading, spacing: 8) {
                                MacTile(title: f.name, line: "\(f.before.formatted()) of yours first", to: .at(.fan(f.fanId)), cover: { s in Face(name: f.name, url: imageUrl(f.imageId, size: 9), radius: s / 2, size: s) },
                                        menu: { Button("Remove from this list") { app.hideFan(f) } })
                                FollowButton(fanId: f.fanId, name: f.name)
                            }
                        }
                    }
                    .padding(.bottom, 28)
                }
            }
        } tools: {
            HStack(spacing: 12) {
                Text("You follow").mac(.title).lineLimit(1)
                MacSegments(items: [(value: By.active, title: "Most active", icon: nil), (value: By.name, title: "Name", icon: nil)], selection: by) { by = $0 }
                Spacer(minLength: 8)
                if !followed.isEmpty { Text(ids.count == 1 ? "1 fan" : "\(ids.count.formatted()) fans").mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1).fixedSize() }
                MacField(prompt: "Find a fan", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus).frame(width: 170)
            }
            .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
        } content: {
            // Who they follow comes with the feed's own read: before it has come nothing is said of it.
            if followed.isEmpty { MacStatus(status: app.feedStatus, failed: "Couldn't refresh", retry: { Task { await app.refresh(pressed: true) } }) }
            if ids.isEmpty, !followed.isEmpty || (app.feedStatus == .ready && app.prefs.refreshedAt > 0) { MacEmpty(title: followed.isEmpty ? "You don't follow anyone yet" : "Nothing here matches", action: q.isEmpty ? nil : "Clear the field") { tab.look.query = "" } }
            MacGrid {
                ForEach(ids, id: \.self) { id in
                    fanTile(id, week[id].map { "\($0.formatted()) this week" } ?? "Quiet this week") { Button("Unfollow") { Follows.shared.press(fan: id, name: name(id)) } }
                }
            }.padding(.top, 8)
        }
        .names(.fans, "Fans")
        .task { if app.connectedNow { await g.sync.list() } }
        .task(id: app.items.count) { let items = app.items, now = nowMs() / 1000; week = await offMain { MacPeople.week(items, now: now) } }
    }
}

/// One fan's page, for any fan id (spec 030 AC-8 and 039 AC-41): their collection and their wishlist, each read whole as the person, a hundred a call, and kept a week.
struct FanPage: View {
    let tab: TabState, id: Int64
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    @State private var owned = ListHold<CollectionRow>()
    @State private var wished = ListHold<CollectionRow>()
    @State private var ownedRows: [CollectionRow] = []
    @State private var wishedRows: [CollectionRow] = []
    @State private var wish = false
    /// Which lists were asked for, how far each read is, whether it reached the end, and the job running it.
    @State private var asked = Set<Bool>()
    @State private var reading: [Bool: Int] = [:]
    @State private var complete: [Bool: Bool] = [:]
    @State private var jobs: [Bool: Task<Void, Never>] = [:]
    @State private var most: [(bandId: Int64, name: String, count: Int)] = []

    private var listOwned: String { CollectionStore.fanList(id) }
    private var listWished: String { CollectionStore.fanList(id) + ":wishlist" }

    /// Whole on the first open, a hundred a call; Stop keeps what landed and Read the rest runs it again.
    private func read(_ wish: Bool) {
        if jobs[wish] != nil { return }
        let g = app.g, hold = wish ? wished : owned, list = wish ? listWished : listOwned, fan = id
        hold.status = .loading; reading[wish] = 0
        jobs[wish] = Task {
            let progress: @Sendable (Int) -> Void = { n in Task { @MainActor in reading[wish] = n } }
            let f: Failure??
            if wish { f = try? await g.collection.read(g.press, .wishlist, fanId: fan, list: list, progress: progress) } else { f = try? await g.collection.openFan(g.press, fan, progress: progress) }
            reading[wish] = nil; jobs[wish] = nil
            if let f { if f == .loggedOut { Session.shared.lapsed() }; hold.status = app.status(f) } else { hold.status = .ready }
        }
    }

    private func play(_ items: [MacItem], _ name: String, from key: String? = nil) {
        let rest = key.map { k in Array(items.drop { $0.key != k }) } ?? items
        p.play(app.started(rest.filter(\.playable).map(\.lead), .fan), "Playing from \(name)", key ?? items.first?.key ?? "fan")
    }

    var body: some View {
        let g = app.g, db = g.db, name = MacFans.name(id), pick = app.allFans.first { $0.fanId == id }, lo = listOwned, lw = listWished
        let hold = wish ? wished : owned, rows = wish ? wishedRows : ownedRows
        let origin = hold.sel.order == .taste ? Origins.taste(Origins.fan) : Origins.fan
        let r = MacRanked(tab: tab, l: hold, rows: rows, position: wish ? "Date added" : "Newest first", list: .fan, filters: [.unheard, .notOwned, .purchasable, .albums, .byFollowed] + (wish ? [] : [.bothHave])) { MacItem($0, app, origin: origin) }
        let items = r.items, image = imageUrl(MacFans.image(id), size: 9)
        MacScroll(tab: tab, ready: r.ready) {
            VStack(alignment: .leading, spacing: 0) {
                MacHero(kind: "Fan", title: name) { s in Face(name: name, url: image, radius: s / 2, size: s) } facts: {
                    Text(facts(pick))
                } actions: {
                    MacButton("Play", icon: .play, main: true, big: true) { play(items, name) }.disabled(items.isEmpty)
                    MacButton("Shuffle", icon: .shuffle, big: true) { app.shuffle(items, "Playing from \(name)") }.disabled(items.isEmpty)
                    FollowButton(fanId: id, name: name, big: true)
                }
                if !wish, !most.isEmpty {
                    MacShelf(title: "Buys most from", count: nil, go: nil, ids: most.map { String($0.bandId) }) { key in
                        if let b = most.first(where: { String($0.bandId) == key }) { BandTile(id: b.bandId, name: b.name, imageId: app.followed.first { $0.bandId == b.bandId }?.imageId ?? 0, line: "\(b.count.formatted()) bought") }
                    }
                    .padding(.bottom, 28)
                }
                MacSegments(items: [(value: false, title: "Collection", icon: nil), (value: true, title: "Wishlist", icon: nil)], selection: wish) { wish = $0 }.padding(.bottom, 6)
            }
        } tools: {
            r.tools(shown: items.count, reading: hold.status == .loading || reading[wish] != nil)
        } content: {
            if let n = reading[wish] {
                let total = wish ? 0 : pick?.bought ?? 0
                if total > 0 { MacProgress(text: "Reading \(n.formatted()) of \(total.formatted())", fraction: Double(n) / Double(total), stop: { jobs[wish]?.cancel() }) }
                else { MacNote(text: "Reading \(n.formatted())", action: "Stop") { jobs[wish]?.cancel() } }
            } else if complete[wish] == false, jobs[wish] == nil { MacNote(text: "Only part of this list is read", action: "Read the rest") { read(wish) } }
            r.content(items, status: reading[wish] != nil && !items.isEmpty && hold.status == .loading ? .ready : hold.status, failed: "Couldn't refresh", none: wish ? "Nothing on their wishlist" : "Nothing in their collection", retry: { read(wish) }) { i in play(items, name, from: i.key) }
        }
        .names(.at(.fan(id)), name, art: image.flatMap(URL.init(string:)))
        .ranks(r)
        .task { await g.collection.sweepFans() }
        .task(id: wish) { if asked.insert(wish).inserted { read(wish) } }
        .task(id: ownedRows.count) { let rows = ownedRows; most = await offMain { MacPeople.buysMost(rows.map { ($0.bandId, $0.artist) }, limit: 16) } }
        .reads(lo, { await db.collection.flow(lo) }) { ownedRows = $0 }
        .reads(lw, { await db.collection.flow(lw) }) { wishedRows = $0 }
        .reads(lo, { await db.collection.readFlow(lo) }) { complete[false] = $0?.complete }
        .reads(lw, { await db.collection.readFlow(lw) }) { complete[true] = $0?.complete }
        .onDisappear { for j in jobs.values { j.cancel() } }
    }

    private func facts(_ pick: FanPick?) -> String {
        let bought = max(pick?.bought ?? 0, ownedRows.count), both = ownedRows.filter { app.owned.contains($0.key) }.count
        return [bought > 0 ? (bought == 1 ? "1 purchase" : "\(bought.formatted()) purchases") : nil, both > 0 ? "you both have \(both.formatted())" : nil].compactMap { $0 }.joined(separator: " · ")
    }
}
