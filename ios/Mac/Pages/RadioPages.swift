import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

// Radio as the Mac draws it (039 AC-40): the phone's tree (spec 034), shelves instead of rows. A radio's own page is the phone's ScenePage.

private func radiosWord(_ n: Int) -> String { n == 1 ? "1 radio" : "\(n.formatted()) radios" }
private func ofYours(_ h: SceneHit) -> String { h.count == 1 ? "1 of your albums" : "\(h.count.formatted()) of your albums" }
private func place(_ h: SceneHit) -> String { "\(h.place.kind.name) · \(h.place.sub)" }
private func kindPage(_ k: Kind, _ sub: String? = nil) -> Page? { Kinds.all.firstIndex(of: k).map { .at(.kind($0, sub: sub)) } }

/// A shelf of radios: its title leads to all of them.
private struct RadioShelf: View {
    let title: String, count: Int, go: Page?, hits: [SceneHit], line: (SceneHit) -> String
    var others: (() -> Void)?
    var body: some View {
        let by = Dictionary(hits.map { (String($0.id), $0) }, uniquingKeysWith: { a, _ in a })
        MacShelf(title: title, count: count.formatted(), go: go, ids: hits.map { String($0.id) }, extra: others.map { (.shuffle, "Show others", $0) }) { id in if let h = by[id] { RadioTile(h: h, line: line(h)) } }
    }
}

/// What a page of the tree draws from: the names, the fan's own radios, and what to say while they are not here.
private struct Tree: Equatable { var index: [SceneEntry]?, mine: [MyScene]? }
private extension AppModel { var tree: Tree { Tree(index: radio.index?.scenes, mine: ownRadios) } }

struct RadioPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared
    @State private var hits: [SceneHit] = []
    @State private var own: [SceneHit] = []
    @State private var discover: [SceneHit] = []
    @State private var groups: [(String, [KindRow])] = []
    @FocusState private var focus: Bool

    private struct Ask: Equatable { var tree: Tree, query: String }
    private struct Draw: Equatable { var tree: Tree, discover: [Int64] }

    var body: some View {
        if !app.served { MacNeedsServer(tab: tab, page: .radio, title: "Radio") } else { page }
    }

    private var page: some View {
        let r = app.radio, mine = app.ownRadios, q = tab.look.query, typed = !Scenes.words(q).isEmpty
        let line = r.refused ? Like.line(.refused, online: app.online) : Scenes.line(atlas: r.atlas, mine: mine, query: q, hits: hits.count)
        let failed = r.failed && !r.refused && (r.index == nil || mine == nil)
        return MacScroll(tab: tab, ready: true) {
            MacHead(title: "Radio") { EmptyView() } trailing: {
                MacField(prompt: "Find a radio", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus).frame(width: 280).disabled(r.atlas != true)
            }
        } tools: {
            EmptyView()
        } content: {
            if failed { MacNote(text: !app.online ? "No connection" : groups.isEmpty ? Scenes.away : Scenes.ownAway, action: "Retry") { Task { await app.loadScenes() } } }
            else if let line { MacNote(text: line, action: nil) {} }
            if typed {
                if r.atlas == true, hits.isEmpty { MacEmpty(title: "No radio matches “\(q.trimmingCharacters(in: .whitespacesAndNewlines))”", action: "Clear the search") { tab.look.query = "" } }
                else if !hits.isEmpty {
                    // The list stops at fifty, so the number does too.
                    Text(hits.count >= Scenes.max ? "\(Scenes.max)+ radios" : radiosWord(hits.count)).mac(.body).foregroundStyle(Tide.textMuted).padding(.bottom, 4)
                    MacGrid { ForEach(hits, id: \.id) { RadioTile(h: $0, line: $0.mine ? ofYours($0) : place($0)) } }
                }
            } else {
                VStack(alignment: .leading, spacing: 28) {
                    if !own.isEmpty { RadioShelf(title: "Your radios", count: own.count, go: .at(.yours), hits: own, line: ofYours) }
                    if !discover.isEmpty {
                        RadioShelf(title: "Radios to try", count: discover.count, go: nil, hits: discover, line: { $0.place.kind.name }, others: { app.otherRadios() })
                    }
                    ForEach(groups, id: \.0) { _, kinds in
                        ForEach(kinds.filter { $0.count > 0 }, id: \.kind.name) { k in RadioShelf(title: k.kind.name, count: k.count, go: kindPage(k.kind), hits: k.hits, line: { $0.mine ? ofYours($0) : "" }) }
                    }
                }
            }
        }
        .names(.radio, "Radio")
        .task { await app.loadScenes() }
        .task(id: Ask(tree: app.tree, query: q)) {
            let index = r.index?.scenes ?? [], own = mine ?? [], words = q
            let found = await offMain { Scenes.search(index, own, words) }
            if !Task.isCancelled { hits = found }
        }
        // Once the index, the own radios (or word that they are not coming) and the counts are here.
        .onChange(of: r.index != nil && (mine != nil || r.failed) && r.plays != nil && r.discover.isEmpty, initial: true) { _, ready in if ready { app.otherRadios() } }
        .task(id: Draw(tree: app.tree, discover: r.discover)) {
            let index = r.index?.scenes ?? [], held = mine ?? [], ids = r.discover
            let made = await offMain { () -> ([SceneHit], [SceneHit], [(String, [KindRow])]) in
                if index.isEmpty { return ([], [], []) }
                let byOwn = Dictionary(held.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), byId = Dictionary(index.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
                return (Scenes.own(index, held), ids.compactMap { byId[$0]?.hit(byOwn[$0]) }, Kinds.groups.map { ($0, Kinds.rows(index, held, $0, each: 40)) })
            }
            if !Task.isCancelled { (own, discover, groups) = made }
        }
    }
}

struct YoursPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared
    var body: some View {
        if !app.served { MacNeedsServer(tab: tab, page: .at(.yours), title: "Your radios") } else {
            let own = Scenes.own(app.radio.index?.scenes ?? [], app.ownRadios ?? [])
            MacScroll(tab: tab, ready: true) {
                MacHead(title: "Your radios") { Text("\(own.count.formatted()) from your collection, most of yours first") } trailing: { EmptyView() }
            } tools: {
                EmptyView()
            } content: {
                if own.isEmpty { MacEmpty(title: Scenes.noneOwn, action: nil) {} }
                MacGrid { ForEach(own, id: \.id) { RadioTile(h: $0, line: ofYours($0)) } }
            }
            .names(.at(.yours), "Your radios")
        }
    }
}

/// Dance or Listening: a shelf for each of its kinds.
struct GroupPage: View {
    let tab: TabState, name: String
    static let built = true
    private let app = AppModel.shared
    @State private var rows: [KindRow] = []
    var body: some View {
        if !app.served { MacNeedsServer(tab: tab, page: .at(.group(name)), title: name) } else {
            let shown = rows.filter { $0.count > 0 }, total = shown.reduce(0) { $0 + $1.count }
            MacScroll(tab: tab, ready: true) {
                MacHead(title: name) { Text("\(radiosWord(total)) in \(shown.count) kinds") } trailing: { EmptyView() }
            } tools: {
                EmptyView()
            } content: {
                VStack(alignment: .leading, spacing: 28) {
                    ForEach(shown, id: \.kind.name) { k in RadioShelf(title: k.kind.name, count: k.count, go: kindPage(k.kind), hits: k.hits, line: { $0.mine ? ofYours($0) : "" }) }
                }
            }
            .names(.at(.group(name)), name)
            .task(id: app.tree) {
                let index = app.radio.index?.scenes ?? [], mine = app.ownRadios ?? [], group = name
                let made = await offMain { Kinds.rows(index, mine, group, each: 40) }
                if !Task.isCancelled { rows = made }
            }
        }
    }
}

/// One kind: its subgroups as chips, then a shelf each, or one subgroup's radios whole.
struct KindPage: View {
    let tab: TabState, at: Int, sub: String?
    static let built = true
    private let app = AppModel.shared
    @State private var chosen: String?
    @State private var view: KindView?

    init(tab: TabState, at: Int, sub: String?) { self.tab = tab; self.at = at; self.sub = sub; _chosen = State(initialValue: sub) }

    private struct Ask: Equatable { var tree: Tree, sub: String? }

    var body: some View {
        if !app.served || !Kinds.all.indices.contains(at) { MacNeedsServer(tab: tab, page: .at(.kind(at, sub: sub)), title: Kinds.all.indices.contains(at) ? Kinds.all[at].name : "Radio") } else { page(Kinds.all[at]) }
    }

    private func page(_ kind: Kind) -> some View {
        let v = view, now = chosen
        return MacScroll(tab: tab, ready: v != nil) {
            MacHero(kind: "Radio", title: kind.name) { s in KindCover(kind: kind.name, hue: Double(kind.hue), size: s, corner: 12, large: true) } facts: {
                HStack(spacing: 6) { MacLink(kind.group, .body, color: Tide.accent, to: .at(.group(kind.group))); Text("· \(radiosWord(v?.count ?? 0))") }
            } actions: { EmptyView() }
        } tools: {
            if let v {
                MacFlow {
                    MacChip("All", count: v.count, on: now == nil) { chosen = nil }
                    if v.own > 0 { MacChip(Kinds.yours, count: v.own, on: now == Kinds.yours) { chosen = Kinds.yours } }
                    ForEach(v.subs, id: \.0) { name, n in MacChip(name, count: n, on: now == name) { chosen = name } }
                }
                .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
            }
        } content: {
            if let v {
                if now == nil {
                    VStack(alignment: .leading, spacing: 28) {
                        if !v.yours.isEmpty { RadioShelf(title: Kinds.yours, count: v.own, go: kindPage(kind, Kinds.yours), hits: v.yours, line: ofYours) }
                        ForEach(v.sections, id: \.name) { s in RadioShelf(title: s.name, count: s.count, go: kindPage(kind, s.name), hits: s.hits, line: { $0.mine ? ofYours($0) : "" }) }
                    }
                } else {
                    MacGrid { ForEach(v.yours + v.sections.flatMap(\.hits), id: \.id) { RadioTile(h: $0, line: $0.mine ? ofYours($0) : "") } }
                }
            }
        }
        .names(.at(.kind(at, sub: sub)), kind.name)
        .task(id: Ask(tree: app.tree, sub: now)) {
            let index = app.radio.index?.scenes ?? [], mine = app.ownRadios ?? [], sub = now
            let made = await offMain { Kinds.page(index, mine, kind, sub, each: 40) }
            if !Task.isCancelled { view = made }
        }
    }
}

/// A radio's own page (spec 032 AC-7): its albums under the phone's three filters, and Play for the whole of it.
struct ScenePage: View {
    let tab: TabState, id: Int64
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    @State private var picks = PicksUi()
    /// The radios beside this one, in its own subgroup.
    @State private var near: [SceneHit] = []

    private struct Near: Equatable { var tree: Tree, id: Int64 }

    var body: some View {
        if !app.served { MacNeedsServer(tab: tab, page: .at(.scene(id)), title: "Radio") } else { page }
    }

    private var page: some View {
        let r = app.radio, list = r.list?.id == id ? r.list : nil
        let named = r.index?.scenes.first { $0.id == id }, own = app.ownRadios?.first { $0.id == id }
        let name = named?.name ?? own?.name ?? (list?.name.isEmpty == false ? list!.name : "Radio")
        let hit = named?.hit(own) ?? SceneHit(id: id, name: name, sentence: "", mine: own != nil, count: own?.count ?? 0)
        let air = p.onAir, playing = p.ref?.releaseKey, on = air.playing == id, starting = air.starting == id
        let rows = list.map { Scenes.order($0.rows, r.order, $0.released, r.seed) } ?? []
        let view = app.recsView(rows, r.selection, mine: [], playing: playing)
        let standing = r.refused ? RecStanding(note: Like.line(.refused, online: app.online), list: false) : Scenes.standing(list, failed: r.listFailed, sentence: "", drawable: view.drawable)
        let recs = MacRecs(tab: tab, view: view, sel: r.selection, standing: standing, origin: Origins.scene, onSelect: { r.selection = $0(r.selection) },
                           orders: SceneOrder.allCases.map { o in .entry(o.label, chosen: r.order == o, reversed: false, shuffle: o == .random) { r.order = o; r.seed = Int(Int32.random(in: .min ... .max)) } },
                           order: r.order.label, reversed: false, retry: { Task { await app.openScene(id) } },
                           play: { i in p.startScene(id, name, Array(view.rows.map(\.row).drop { $0.key != i.key }), i.key) })
        let doesntBelong: (MacItem) -> Void = { i in var t = i.lead; t.scene = id; t.sceneName = name; app.misfit(t, nil) }
        return MacScroll(tab: tab, ready: true) {
            MacHero(kind: "Radio", title: name) { s in RadioCover(id: id, kind: hit.place.kind.name, sub: hit.place.sub, hue: Double(hit.place.kind.hue), size: s, corner: 12, large: true) } facts: {
                VStack(alignment: .leading, spacing: 4) {
                    if let to = kindPage(hit.place.kind, hit.place.sub), named?.mixed != true { MacLink(place(hit), .body, color: Tide.accent, to: to) }
                    if !hit.sentence.isEmpty { Text(hit.sentence) }
                    if hit.mine { Text(ofYours(hit)) }
                }
            } actions: {
                MacButton(on && p.sounding ? "Pause" : starting ? "Starting…" : "Play this radio", icon: on && p.sounding ? .pause : .play, main: true, big: true) {
                    if on { p.pressRadio(hit) } else { p.playScene(hit, shown: list == nil ? nil : view.rows.map(\.row)) }
                }
            }
        } tools: {
            if standing.list { recs.tools() }
        } content: {
            recs.content()
            if !near.isEmpty, let to = kindPage(hit.place.kind, hit.place.sub) {
                RadioShelf(title: "More in \(hit.place.sub)", count: near.count, go: to, hits: near, line: { $0.mine ? ofYours($0) : "" }).padding(.top, 48)
            }
        }
        .environment(\.recMenu, MacRecs.menu(rows, misfit: doesntBelong))
        .names(.at(.scene(id)), name)
        .task(id: id) { if r.list?.id != id { await app.openScene(id) } }
        .radioPicks(picks, id, (list?.rows ?? []).filter { $0.type == "a" }.map(\.key))
        .task(id: Near(tree: app.tree, id: id)) {
            let index = r.index?.scenes ?? [], mine = app.ownRadios ?? [], at = hit.place, sid = id, mixed = named?.mixed ?? true
            if mixed { near = []; return }
            let made = await offMain { () -> [SceneHit] in
                let k = Kinds.page(index, mine, at.kind, at.sub, each: 24)
                return Array((k.yours + k.sections.flatMap(\.hits)).filter { $0.id != sid }.prefix(24))
            }
            if !Task.isCancelled { near = made }
        }
    }
}
