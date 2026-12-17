import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// Search (039 AC-42a): Bandcamp's artists, labels, albums and tracks for the words, and the radios and fans Bandpass knows, a shelf each. It asks on Return, in the sidebar's field or this one.
struct SearchPage: View {
    let tab: TabState
    static let built = true
    private enum Kind: Hashable { case artists, labels, albums, tracks, radios, fans }
    private struct Fan: Equatable, Sendable { var id: Int64, name: String, image: Int64 }
    private struct Ask: Equatable { var index: SceneIndex?, mine: [MyScene]?, text: String, fans: Int }
    private let app = AppModel.shared, p = Playing.shared
    /// What was asked, which is not what is being typed.
    @State private var text = ""
    @State private var hits: [SearchHit] = []
    @State private var status = Status.ready
    @State private var asked = false
    @State private var job: Task<Void, Never>?
    @State private var radios: [SceneHit] = []
    @State private var fans: [Fan] = []
    @State private var link: SeedLink?
    @State private var open: Kind?
    @FocusState private var focus: Bool

    private func ask() {
        let t = tab.look.query.trimmingCharacters(in: .whitespacesAndNewlines), g = app.g
        job?.cancel(); open = nil; link = nil
        text = t
        if t.count < 2 { hits = []; status = .ready; asked = false; return }
        // A pasted link is not searched for: it is offered as what to find music like.
        if app.connectedNow, let l = Search.link(t) { link = l; hits = []; status = .ready; asked = true; return }
        status = .loading
        job = Task {
            let r = await Search.fetch(g.press, text: t, filter: .all, fanId: g.fan)
            if Task.isCancelled { return }
            switch r {
            case .ok(let h): hits = h; status = .ready
            case .fail(let f): status = app.status(f)
            }
            asked = true
        }
    }

    private func item(_ h: SearchHit) -> MacItem {
        var i = MacItem(key: (h.kind == .album ? "a" : "t") + String(h.id), type: h.kind == .album ? "a" : "t", itemId: h.id, bandId: h.bandId, albumId: h.albumId, trackId: h.kind == .track ? h.id : 0, title: h.name, artist: h.bandName, artId: h.artId)
        i.origin = Origins.search
        return i
    }
    private func play(_ i: MacItem) {
        if i.type == "a" { p.playReleases([BandRelease(key: i.key, type: "a", id: i.itemId, title: i.title, artist: i.artist, artId: i.artId, bandId: i.bandId, releasedAt: 0)], "Playing \(i.title)", origin: Origins.search) }
        else { p.play([i.lead], "Playing from search", i.key) }
    }
    private func band(_ h: SearchHit) -> some View { BandTile(id: h.bandId, name: h.name, imageId: h.imageId, line: h.kind == .label ? "Label" : "Artist", label: h.kind == .label) }
    private func fan(_ f: Fan) -> some View { FanTile(id: f.id, name: f.name, imageId: f.image, line: app.followedFans.contains(f.id) ? "Following" : "") }
    private func radio(_ h: SceneHit) -> some View { RadioTile(h: h, line: h.mine ? "\(h.count.formatted()) of yours" : h.sentence) }

    var body: some View {
        let artists = hits.filter { $0.kind == .artist }, labels = hits.filter { $0.kind == .label }, albums = hits.filter { $0.kind == .album }, tracks = hits.filter { $0.kind == .track }
        let all: [(Kind, String, Int)] = [(.artists, "Artists", artists.count), (.labels, "Labels", labels.count), (.albums, "Albums", albums.count), (.tracks, "Tracks", tracks.count), (.radios, "Radios", radios.count), (.fans, "Fans", fans.count)].filter { $0.2 > 0 }
        let none = asked && link == nil && status == .ready && all.isEmpty
        let index = app.radio.index, mine = app.ownRadios
        MacScroll(tab: tab, ready: true) {
            MacHead(title: text.isEmpty ? "Search" : "Results for “\(text)”") { EmptyView() } trailing: { EmptyView() }
        } tools: {
            MacFlow {
                MacField(prompt: "Search Bandcamp", radius: 15, text: Binding { tab.look.query } set: { tab.look.query = $0 }, focus: $focus).frame(width: 300).onSubmit { ask() }
                if open != nil { MacChip("All results") { open = nil } }
                ForEach(all, id: \.0) { k, name, n in MacChip(name, count: n, on: open == k) { open = open == k ? nil : k } }
            }
            .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
        } content: {
            MacStatus(status: status, failed: "Couldn't search", retry: { ask() })
            if let link { MacNote(text: "", action: "Find music like this link") { app.likeLink(link) } }
            if none { MacEmpty(title: "No results for “\(text)”", action: nil) {} }
            if let k = open { whole(k, artists, labels, albums, tracks) } else {
                VStack(alignment: .leading, spacing: 28) {
                    shelf("Artists", artists.map { String($0.id) }) { id in if let h = artists.first(where: { String($0.id) == id }) { band(h) } }
                    shelf("Labels", labels.map { String($0.id) }) { id in if let h = labels.first(where: { String($0.id) == id }) { band(h) } }
                    shelf("Albums", albums.map { "a\($0.id)" }) { id in if let h = albums.first(where: { "a\($0.id)" == id }) { MacCard(item: item(h), play: play) } }
                    shelf("Tracks", tracks.map { "t\($0.id)" }) { id in if let h = tracks.first(where: { "t\($0.id)" == id }) { MacCard(item: item(h), play: play) } }
                    shelf("Radios", radios.map { String($0.id) }) { id in if let h = radios.first(where: { String($0.id) == id }) { radio(h) } }
                    shelf("Fans", fans.map { String($0.id) }) { id in if let f = fans.first(where: { String($0.id) == id }) { fan(f) } }
                }
            }
        }
        .names(.search, text.isEmpty ? "Search" : text)
        // The sidebar's field puts the words here and asks; a field of this page asks on Return.
        .onChange(of: tab.look.query, initial: true) { if !focus, tab.look.query.trimmingCharacters(in: .whitespacesAndNewlines) != text { ask() } }
        .task { if app.connectedNow, app.radio.index == nil { await app.loadScenes() } }
        .task(id: Ask(index: index, mine: mine, text: text, fans: app.fanNames.count + app.allFans.count)) {
            let t = text, on = app.connectedNow, names = app.fanNames, images = app.fanImages, picks = on ? app.allFans : []
            let (r, f) = await offMain { () -> ([SceneHit], [Fan]) in
                if t.count < 2 { return ([], []) }
                let r = on ? Scenes.search(index?.scenes ?? [], mine ?? [], t) : []
                var known: [Int64: (String, Int64)] = names.mapValues { ($0, 0) }
                for (id, im) in images { if let n = known[id] { known[id] = (n.0, im) } }
                for x in picks { known[x.fanId] = (x.name, x.imageId) }
                let f = known.filter { ListText.keeps($0.value.0, "", t) && !$0.value.0.isEmpty }.map { Fan(id: $0.key, name: $0.value.0, image: $0.value.1) }.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
                return (r, Array(f.prefix(30)))
            }
            if !Task.isCancelled { radios = r; fans = f }
        }
        .onDisappear { job?.cancel() }
    }

    @ViewBuilder private func shelf<C: View>(_ title: String, _ ids: [String], @ViewBuilder _ content: @escaping (String) -> C) -> some View {
        if !ids.isEmpty { MacShelf(title: title, count: nil, go: nil, ids: Array(ids.prefix(30)), content: content) }
    }

    /// One kind in a grid or a table, all of it.
    @ViewBuilder private func whole(_ k: Kind, _ artists: [SearchHit], _ labels: [SearchHit], _ albums: [SearchHit], _ tracks: [SearchHit]) -> some View {
        switch k {
        case .albums: MacItems(items: albums.map(item), table: tab.look.table, group: nil, play: play)
        case .tracks: MacItems(items: tracks.map(item), table: tab.look.table, group: nil, play: play)
        case .artists: MacGrid { ForEach(artists, id: \.id) { band($0) } }.padding(.top, 8)
        case .labels: MacGrid { ForEach(labels, id: \.id) { band($0) } }.padding(.top, 8)
        case .radios: MacGrid { ForEach(radios, id: \.id) { radio($0) } }.padding(.top, 8)
        case .fans: MacGrid { ForEach(fans, id: \.id) { fan($0) } }.padding(.top, 8)
        }
    }
}
