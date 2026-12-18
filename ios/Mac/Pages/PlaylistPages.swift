import BPData
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI
import UniformTypeIdentifiers

// Playlists (039 AC-17, AC-39): the grid of them, one with its rows in order, and what a drag carries to them. The phone's PlaylistsPage and PlaylistPage press for press.

// MARK: - What a drag carries

extension UTType {
    /// Declared here and carried inside the app only: a cover's ids and words, never a file or an address.
    nonisolated static let bandpassDrag = UTType(exportedAs: "dev.bandpass.mac.drag")
    nonisolated static let bandpassRow = UTType(exportedAs: "dev.bandpass.mac.row")
}

/// Covers or rows of a list that are on their way to a playlist: what is dragged, or all that is picked when the dragged one is picked.
nonisolated struct Dragged: Codable, Transferable {
    struct Item: Codable {
        var key: String, type: String, title: String, artist: String
        var itemId: Int64, bandId: Int64, albumId: Int64, trackId: Int64, artId: Int64
    }
    var items: [Item]
    static var transferRepresentation: some TransferRepresentation { CodableRepresentation(contentType: .bandpassDrag) }
}
extension Dragged {
    @MainActor init(_ i: [MacItem]) { items = i.map { Item(key: $0.key, type: $0.type, title: $0.title, artist: $0.artist, itemId: $0.itemId, bandId: $0.bandId, albumId: $0.albumId, trackId: $0.trackId, artId: $0.artId) } }
    @MainActor var macItems: [MacItem] { items.map { MacItem(key: $0.key, type: $0.type, itemId: $0.itemId, bandId: $0.bandId, albumId: $0.albumId, trackId: $0.trackId, title: $0.title, artist: $0.artist, artId: $0.artId) } }
}
extension View {
    /// The cover or row as it is dragged: itself, or with everything picked when it is one of them.
    func draggable(_ item: MacItem, _ picked: Picked?) -> some View {
        draggable(Dragged(picked?.has(item.key) == true ? picked!.items : [item]))
    }
}

/// A row of a playlist on its way to another place in the same playlist.
nonisolated struct RowDrag: Codable, Transferable {
    var list: String, trackId: Int64
    static var transferRepresentation: some TransferRepresentation { CodableRepresentation(contentType: .bandpassRow) }
}

extension AppModel {
    /// A drop adds what the playlist lacks and never takes out; what the Playlist button offers, a release's every track when it is one, the track each list plays when there are several.
    func drop(_ d: Dragged, on p: PlaylistSummary) {
        let items = d.macItems
        Task {
            var refs: [TrackRef] = []
            if items.count == 1 { refs = await tracks(items[0], "Couldn't open this") ?? [] }
            else {
                for i in items {
                    if i.trackId > 0 { refs.append(i.lead); continue }
                    if let first = await tracks(i, "Couldn't open \(i.title)")?.first { refs.append(first) }
                }
            }
            guard !refs.isEmpty else { return }
            let held = Set(await g.db.playlists.trackList(p.id).map(\.trackId)), missing = refs.filter { !held.contains($0.trackId) }
            if missing.isEmpty { say("Already in \(p.name)") } else { toggle(p, missing.map { var t = $0; t.queued = false; return t }) }
        }
    }

    /// The first covers of each playlist, for its picture.
    func playlistArts() async -> [String: [Int64]] {
        let all = await g.db.playlists.allTracks()
        return await offMain {
            var out: [String: [Int64]] = [:]
            for t in all where t.artId > 0 && (out[t.playlistId]?.count ?? 0) < 4 && !(out[t.playlistId]?.contains(t.artId) ?? false) { out[t.playlistId, default: []].append(t.artId) }
            return out
        }
    }

    /// Play from a playlist's first playable track, or a shuffle of them.
    func playPlaylist(_ id: String, _ name: String, shuffled: Bool = false) {
        Task {
            let all = await g.db.playlists.trackList(id)
            let rows = await g.db.cache.releasesFor(unique(all.map { "\($0.type)\($0.tralbumId)" }))
            let gone = Tracks.unplayable(all, await offMain { Tracks.heldReleases(rows) })
            var refs = all.filter { gone[$0.trackId] == nil }.map(\.playRef)
            if shuffled { refs.shuffle() }
            if let first = refs.first { Playing.shared.play(refs, "Playing \(name)", "t\(first.trackId)") }
        }
    }
}

extension PlaylistTrack {
    var playRef: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: tralbumId, trackId: trackId, title: title, artist: artist, artId: artId, album: album, origin: Origins.playlist) }
}

// MARK: - Naming, renaming and deleting

/// What the person was asked for: a name for a new playlist, a new name, or whether to delete.
enum PlaylistAsk: Equatable { case new, rename(PlaylistSummary), delete(PlaylistSummary) }

private struct PlaylistAsks: ViewModifier {
    @Binding var ask: PlaylistAsk?
    let deleted: (PlaylistSummary) -> Void
    @State private var draft = ""
    private var naming: Bool { if case .delete = ask { false } else { ask != nil } }
    private var deleting: PlaylistSummary? { if case .delete(let p) = ask { p } else { nil } }
    func body(content: Content) -> some View {
        content
            .alert({ if case .rename = ask { "Rename playlist" } else { "New playlist" } }(), isPresented: Binding { naming } set: { if !$0 { ask = nil } }) {
                TextField("Name", text: $draft).accessibilityLabel("Playlist name")
                    .onChange(of: draft) { if $1.count > Playlists.nameMax { draft = String($1.prefix(Playlists.nameMax)) } }
                Button(ask == .new ? "Create" : "Rename") {
                    guard let n = Lists.cleanName(draft) else { return }
                    switch ask {
                    case .new: AppModel.shared.createPlaylist(n)
                    case .rename(let p): let lists = AppModel.shared.g.playlists; Task { await lists.rename(p.id, n) }
                    default: break
                    }
                }
                .disabled(Lists.cleanName(draft) == nil)
                Button("Cancel", role: .cancel) {}
            }
            .confirmationDialog("Delete \(deleting?.name ?? "")?", isPresented: Binding { deleting != nil } set: { if !$0 { ask = nil } }, titleVisibility: .visible) {
                Button("Delete", role: .destructive) { if let p = deleting { let lists = AppModel.shared.g.playlists; Task { await lists.delete(p.id) }; deleted(p) } }
                Button("Cancel", role: .cancel) {}
            } message: { Text("Its tracks stay on Bandcamp; only this list goes.") }
            .onChange(of: ask) { _, a in if case .rename(let p) = a { draft = p.name } else if a == .new { draft = "" } }
    }
}
extension View {
    /// The name field and the delete question, for the page or the sidebar that sets `ask`.
    func playlistAsks(_ ask: Binding<PlaylistAsk?>, deleted: @escaping (PlaylistSummary) -> Void = { _ in }) -> some View { modifier(PlaylistAsks(ask: ask, deleted: deleted)) }
}

// MARK: - Playlists

struct PlaylistsPage: View {
    let tab: TabState
    static let built = true
    private let app = AppModel.shared
    @State private var asking: PlaylistAsk?
    @State private var arts: [String: [Int64]] = [:]

    var body: some View {
        let all = app.playlists, top = Array((all ?? []).prefix(3)), rest = Array((all ?? []).dropFirst(3))
        MacScroll(tab: tab, ready: all != nil) {
            MacHead(title: "Playlists") { if let all, !all.isEmpty { Text(all.count == 1 ? "1 playlist" : "\(all.count.formatted()) playlists") } } trailing: {
                MacButton("New playlist", icon: .plus, main: true) { asking = .new }
            }
        } tools: {
        } content: {
            if all == nil { MacEmpty(title: "Opening…", action: nil) {} }
            else if all?.isEmpty == true { MacEmpty(title: "No playlists yet", action: "New playlist") { asking = .new } }
            else {
                section("On the player and in the car", top) { p, i in
                    Button("Move earlier") { if let to = PlaylistMove.target(.up, from: i, of: top.count), let b = moved(top, i, to) { pin(b) } }.disabled(i == 0)
                    Button("Move later") { if let to = PlaylistMove.target(.down, from: i, of: top.count), let b = moved(top, i, to) { pin(b) } }.disabled(i == top.count - 1)
                }
                if !rest.isEmpty { section("All playlists", rest) { p, _ in Button("Put on the player") { pin(top.prefix(2) + [p]) } } }
            }
        }
        .names(.playlists, "Playlists")
        .playlistAsks($asking)
        .task(id: all) { arts = await app.playlistArts() }
    }

    private func moved(_ a: [PlaylistSummary], _ i: Int, _ to: Int) -> [PlaylistSummary]? { var b = a; guard b.indices.contains(i), b.indices.contains(to) else { return nil }; b.insert(b.remove(at: i), at: to); return b }
    private func pin(_ l: some Sequence<PlaylistSummary>) { let lists = app.g.playlists, ids = l.map(\.id); Task { await lists.pin(ids) } }

    @ViewBuilder private func section<M: View>(_ title: String, _ rows: [PlaylistSummary], @ViewBuilder menu: @escaping (PlaylistSummary, Int) -> M) -> some View {
        Text(title).mac(.title).foregroundStyle(Tide.text).padding(.top, 18).accessibilityAddTraits(.isHeader)
        MacGrid {
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, p in
                PlaylistTile(p: p, arts: arts[p.id] ?? []) {
                    menu(p, i)
                    Button("Rename") { asking = .rename(p) }
                    Button("Delete", role: .destructive) { asking = .delete(p) }
                }
            }
        }
        .padding(.top, 14).padding(.bottom, 20)
    }
}

// MARK: - One playlist

struct PlaylistPage: View {
    let tab: TabState, id: String
    static let built = true
    private let app = AppModel.shared, p = Playing.shared
    @State private var tracks: [PlaylistTrack]?
    @State private var held: [String: Release] = [:]
    @State private var asking: PlaylistAsk?

    var body: some View {
        let lists = app.g.playlists, db = app.g.db, all = tracks ?? [], pl = app.playlists?.first { $0.id == id }
        let gone = Tracks.unplayable(all, held), ids = all.map(\.trackId), name = pl?.name ?? ""
        let arts = all.map(\.artId).filter { $0 > 0 }.reduce(into: [Int64]()) { if $0.count < 4, !$0.contains($1) { $0.append($1) } }
        let refs = all.filter { gone[$0.trackId] == nil }.map(\.playRef)
        // A track's length is its record's, where the record is held.
        let lengths = all.reduce(into: [Int64: Double]()) { d, t in if let s = held["\(t.type)\(t.tralbumId)"]?.tracks.first(where: { $0.id == t.trackId })?.duration, s > 0 { d[t.trackId] = s } }
        let minutes = Int((lengths.values.reduce(0, +) / 60).rounded())
        MacScroll(tab: tab, ready: tracks != nil) {
            if let pl {
                MacHero(kind: "Playlist", title: pl.name) { s in PlaylistMosaic(arts: arts, size: s) } facts: { Text([Lists.tracks(all.count), minutes > 0 ? "\(minutes) min" : nil].compactMap { $0 }.joined(separator: " · ")) } actions: {
                    MacButton("Play", icon: .play, main: true, big: true) { play(refs, name) }.disabled(refs.isEmpty)
                    MacButton("Shuffle", icon: .shuffle, big: true) { play(refs.shuffled(), name) }.disabled(refs.isEmpty)
                    MacButton("Rename", big: true) { asking = .rename(pl) }
                    MacButton("Delete", big: true) { asking = .delete(pl) }
                }
            }
        } tools: {
        } content: {
            if tracks == nil || app.playlists == nil { MacEmpty(title: "Opening…", action: nil) {} }
            else if pl == nil { MacEmpty(title: "This playlist is gone", action: "Playlists") { tab.go(.playlists) } }
            else if all.isEmpty { MacEmpty(title: "Nothing in here yet", action: nil) {} }
            else {
                LazyVStack(spacing: 0) {
                    ForEach(Array(all.enumerated()), id: \.element.trackId) { i, t in
                        PlaylistRow(t: t, index: i, count: all.count, list: id, name: name, why: gone[t.trackId], length: lengths[t.trackId],
                                    play: { play(Array(all.dropFirst(i).filter { gone[$0.trackId] == nil }.map(\.playRef)), name) },
                                    move: { m in if let to = PlaylistMove.target(m, from: i, of: all.count) { Task { await lists.moveTrack(id, from: i, to: to) } } },
                                    drop: { d in if let from = all.firstIndex(where: { $0.trackId == d.trackId }), d.list == id, let to = PlaylistMove.drop(from: from, onto: i) { Task { await lists.moveTrack(id, from: from, to: to) } } },
                                    remove: { Task { await lists.remove(id, [t.trackId]) } })
                    }
                }
            }
        }
        .names(.at(.playlist(id)), name.isEmpty ? "Playlist" : name)
        .playlistAsks($asking) { _ in tab.go(.playlists) }
        .reads(id, { await lists.tracks(id) }) { tracks = $0 }
        .task(id: ids) {
            let rows = await db.cache.releasesFor(unique(all.map { "\($0.type)\($0.tralbumId)" }))
            let h = await offMain { Tracks.heldReleases(rows) }
            if !Task.isCancelled { held = h }
        }
    }

    /// `refs` is what plays, from its first.
    private func play(_ refs: [TrackRef], _ name: String) {
        guard let first = refs.first else { return }
        p.play(refs, "Playing \(name)", "t\(first.trackId)")
    }
}

/// A track of a playlist: its number, cover, title and artist as links, and what a mouse over it brings. Dragged by the row, onto another row of the same playlist.
private struct PlaylistRow: View {
    let t: PlaylistTrack, index: Int, count: Int, list: String, name: String, why: String?, length: Double?
    let play: () -> Void, move: (PlaylistMove) -> Void, drop: (RowDrag) -> Void, remove: () -> Void
    @State private var over = false
    @State private var targeted = false
    var body: some View {
        let pl = Playing.shared, now = pl.ref?.trackId == t.trackId, sounding = now && pl.sounding, starting = pl.starting == "t\(t.trackId)", shown = over || now
        let page = Page.at(.album(type: t.type, id: t.tralbumId, band: t.bandId, track: t.trackId)), app = AppModel.shared
        MacColumns(cols: [.fixed(30), .fixed(44), .share(2.2, min: 140), .share(1.3, min: 100), .fixed(48), .fixed(130)], gap: 12).callAsFunction {
            ZStack { if sounding { Wave(playing: true) } else { Text("\(index + 1)").mac(.number).foregroundStyle(Tide.textMuted) } }.frame(maxWidth: .infinity)
            Button { app.nav.show(page) } label: { Art(TrackRef.artUrl(t.artId, size: 16).flatMap(URL.init(string:)), radius: 8, size: 44) }.buttonStyle(.plain).pointerStyle(.link).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                MacLink(t.title, .body, color: now ? Tide.accent : why != nil ? Tide.textDisabled : Tide.text, to: page).frame(maxWidth: .infinity, alignment: .leading)
                if let why { Text(why).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1) }
            }
            MacLink(t.artist, .body, color: Tide.textMuted, to: .at(.band(t.bandId))).frame(maxWidth: .infinity, alignment: .leading)
            Text(length.map(Tide.clock) ?? "").mac(.number).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .trailing)
            HStack(spacing: 2) {
                Spacer(minLength: 0)
                if why == nil { MacIconFab(icon: sounding ? .pause : .play, label: "\(sounding ? "Pause" : "Play") \(t.title)", shown: shown || starting, action: play) }
                MacIconFab(icon: .close, label: "Remove \(t.title) from \(name)", shown: shown, action: remove)
                Menu {
                    Button("Open") { app.nav.front.go(page) }
                    Button("Open in a new tab") { app.nav.open(page) }
                    if let like = app.likeThis, MacPage.has(.at(.like(""))) { Button("More like this") { like(.release(type: t.type, id: t.tralbumId, albumId: 0, title: t.title, artist: t.artist, album: t.album)) } }
                    Divider()
                    Button("Move up") { move(.up) }.disabled(index == 0)
                    Button("Move down") { move(.down) }.disabled(index == count - 1)
                    Button("Move to top") { move(.top) }.disabled(index == 0)
                    Divider()
                    Button("Remove from playlist", role: .destructive, action: remove)
                } label: { TideIcon(.more, size: 18).foregroundStyle(Tide.textMuted).frame(width: 30, height: 30).contentShape(Rectangle()) }
                    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).quiet(shown).accessibilityLabel("More actions, \(t.title)")
            }
        }
        .padding(.horizontal, 10).frame(minHeight: 56)
        .background(now ? Tide.accentTint : over ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(alignment: .top) { if targeted { Rectangle().fill(Tide.accent).frame(height: 2) } }
        .onHover { over = $0 }.contentShape(Rectangle())
        .draggable(RowDrag(list: list, trackId: t.trackId))
        .dropDestination(for: RowDrag.self) { d, _ in if let d = d.first { drop(d) }; return true } isTargeted: { targeted = $0 }
        .accessibilityElement(children: .contain).accessibilityValue(now ? "Playing" : "")
        .accessibilityAction(named: "Move up") { move(.up) }.accessibilityAction(named: "Move down") { move(.down) }.accessibilityAction(named: "Move to top") { move(.top) }
    }
}
