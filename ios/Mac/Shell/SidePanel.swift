import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// The side panel: Playing, Queue, Cart and Downloads (AC-1). Under 1180 it lies over the page with a shadow. All of it reads what the player shows, so a 038 remote shows the player's queue.
struct SidePanel: View {
    let which: Nav.Panel, over: Bool
    private let app = AppModel.shared
    @Environment(\.windowWidth) private var w

    var body: some View {
        let nav = app.nav
        VStack(spacing: 0) {
            HStack(spacing: 2) {
                ForEach([(Nav.Panel.playing, "Playing"), (.queue, "Queue"), (.cart, "Cart"), (.downloads, "Downloads")], id: \.0) { v, name in
                    Button { nav.panel = v } label: { Text(name).mac(.body).foregroundStyle(which == v ? Tide.text : Tide.textMuted).padding(.horizontal, 7).lineLimit(1).fixedSize().frame(height: 30).contentShape(Rectangle()) }
                        .buttonStyle(Tab(on: which == v)).accessibilityAddTraits(which == v ? .isSelected : [])
                }
                Spacer(minLength: 0)
                MacIcon(.close, "Close panel") { nav.panel = nil }
            }
            .padding(.init(top: 10, leading: 10, bottom: 8, trailing: 10))
            .overlay(alignment: .bottom) { Rectangle().fill(Tide.outline).frame(height: 1) }
            switch which {
            case .playing: NowPlaying()
            case .queue: QueuePane()
            case .cart: CartPane()
            case .downloads: DownloadsPane()
            }
        }
        .frame(width: Mac.panel(w)).frame(maxHeight: .infinity).background(Flat.side)
        .overlay(alignment: .leading) { Rectangle().fill(Tide.outline).frame(width: 1) }
        .shadow(color: .black.opacity(over ? 0.5 : 0), radius: 25, x: -10)
        .accessibilityElement(children: .contain).accessibilityLabel("Side panel")
    }

    private struct Tab: ButtonStyle {
        let on: Bool
        @State private var hover = false
        func makeBody(configuration: Configuration) -> some View {
            configuration.label.background(on ? Tide.surfaceSelected : hover ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous)).onHover { hover = $0 }.pointerStyle(.link)
        }
    }
}

struct PanelEmpty: View {
    let words: String
    var body: some View { Text(words).mac(.title).foregroundStyle(Tide.text).frame(maxWidth: .infinity).padding(.vertical, 34).padding(.horizontal, 18) }
}

/// The track that sounds: cover, names, More like this, the playlists it is on.
private struct NowPlaying: View {
    private let app = AppModel.shared, p = Playing.shared
    @Environment(\.windowWidth) private var w
    @State private var holding: [String: Int] = [:]

    var body: some View {
        let ref = p.ref, lists = app.g.playlists
        ScrollView {
            if let ref {
                VStack(alignment: .leading, spacing: 0) {
                    Button { app.nav.show(.at(.album(type: ref.type, id: ref.tralbumId, band: ref.bandId, track: ref.trackId))) } label: {
                        Art(TrackRef.artUrl(ref.artId, size: 16).flatMap(URL.init(string:)), radius: 10, size: Mac.panel(w) - 24)
                    }
                    .buttonStyle(.plain).pressable().accessibilityLabel("Open \(ref.title)").padding(.bottom, 14)
                    Text(ref.title).font(.tide(20, weight: 500)).foregroundStyle(Tide.text).lineLimit(2)
                    if !ref.artist.isEmpty { MacLink(ref.artist, color: Tide.accent, to: .at(.band(ref.bandId))).padding(.top, 4) }
                    if !ref.album.isEmpty, ref.album != ref.title { MacLink(ref.album, color: Tide.textMuted, to: .at(.album(type: ref.type, id: ref.tralbumId, band: ref.bandId))) }
                    // The prototype's Buy, Follow and More like this.
                    MacFlow(gap: 8) {
                        if !app.owned.contains(ref.releaseKey) { MacButton("Buy", icon: .cart, main: true) { CartStore.shared.buying = MacItem(playing: ref) } }
                        FollowButton(bandId: ref.bandId, name: ref.artist)
                        if let ask = app.likeThis {
                            MacButton("More like this", icon: .moreLike) { ask(.release(type: ref.type, id: ref.tralbumId, albumId: ref.albumId, title: ref.title, artist: ref.artist, album: ref.album)) }
                        }
                    }
                    .padding(.vertical, 14)
                    Text("On this album").mac(.small).foregroundStyle(Tide.textMuted).padding(.init(top: 6, leading: 6, bottom: 4, trailing: 6))
                    AlbumTracks(ref: ref)
                    Text("In your playlists").mac(.small).foregroundStyle(Tide.textMuted).padding(.init(top: 16, leading: 6, bottom: 6, trailing: 6))
                    MacFlow(gap: 8) {
                        ForEach((app.playlists ?? []).prefix(6), id: \.id) { l in
                            let on = holding[l.id, default: 0] > 0
                            MacButton(l.name, icon: on ? .check : nil, on: on) { app.toggle(l, [ref]) }
                        }
                        MacIcon(.plus, "New playlist") { app.adding = .init(what: ref.title, refs: [ref]) }
                    }
                    .padding(.horizontal, 6)
                    Parked()
                }
                .padding(12)
                .task(id: ref.trackId) { for await h in await lists.holding([ref.trackId]) { holding = h } }
            } else {
                PanelEmpty(words: "Nothing playing")
                Parked().padding(12)
            }
        }
    }
}

/// The queue, with where it comes from, and what rests in other tabs.
private struct QueuePane: View {
    private let app = AppModel.shared, p = Playing.shared

    var body: some View {
        let nav = app.nav, queue = p.shown.queue, now = p.shown.index
        let editable = p.strip?.quiet != true
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if queue.isEmpty { PanelEmpty(words: "Nothing playing") } else {
                    HStack(spacing: 8) {
                        // The tab that plays; none does while this Mac is a remote.
                        let tab = nav.queues.active.flatMap { id in nav.tabs.all.first { $0.id == id } }
                        HStack(spacing: 4) {
                            Text("Playing from").mac(.small).foregroundStyle(Tide.textMuted)
                            if let tab, !p.remote { Button { nav.tabs.select(tab.id) } label: { Text(Playing.list(p.source)).mac(.small).foregroundStyle(Tide.accent).lineLimit(1) }.buttonStyle(.plain).pressable() }
                            else { Text(Playing.list(p.source)).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1) }
                        }
                        Spacer(minLength: 0)
                        if editable { Button("Clear") { p.shown.clear() }.buttonStyle(.plain).mac(.small).foregroundStyle(Tide.textMuted).pressable() }
                    }
                    .padding(.init(top: 2, leading: 6, bottom: 6, trailing: 6))
                    ForEach(Array(queue.enumerated()), id: \.offset) { i, ref in QueueRow(ref: ref, at: i, now: i == now, editable: editable) }
                }
                Parked()
            }
            .padding(12)
        }
    }
}

private struct QueueRow: View {
    let ref: TrackRef, at: Int, now: Bool, editable: Bool
    private let p = Playing.shared
    @State private var hover = false
    @State private var over = false
    var body: some View {
        HStack(spacing: 10) {
            Button { p.shown.jump(to: at) } label: {
                HStack(spacing: 10) {
                    Art(TrackRef.artUrl(ref.artId, size: 16).flatMap(URL.init(string:)), radius: 7, size: 40)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(ref.title).mac(.body).foregroundStyle(now ? Tide.accent : Tide.text).lineLimit(1)
                        Text(ref.artist).mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel("Play \(ref.title)").disabled(!editable)
            if now { if p.sounding { Wave(playing: true) } }
            else if editable { MacIcon(.close, "Remove \(ref.title)", size: 14) { p.shown.remove(at: at) }.quiet(hover) }
        }
        .padding(.horizontal, 6).padding(.vertical, 5).frame(minHeight: 50)
        .background(now ? Tide.accentTint : hover ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
        .overlay(alignment: .top) { if over { Rectangle().fill(Tide.accent).frame(height: 2) } }
        .onHover { hover = $0 }
        .modifier(Reorder(at: at, editable: editable, over: $over))
    }

    private struct Reorder: ViewModifier {
        let at: Int, editable: Bool
        @Binding var over: Bool
        func body(content: Content) -> some View {
            if editable {
                content.draggable("bandpass-queue:\(at)")
                    .dropDestination(for: String.self) { items, _ in
                        guard let raw = items.first, raw.hasPrefix("bandpass-queue:"), let from = Int(raw.dropFirst(15)) else { return false }
                        Playing.shared.shown.move(from: from, to: at); return true
                    } isTargeted: { over = $0 }
            } else { content }
        }
    }
}

/// Queues resting in other tabs, each with the button that carries it on (AC-4).
private struct Parked: View {
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        let nav = app.nav, rest = nav.tabs.all.compactMap { t in nav.queues.rest(t.id).map { (t.id, $0) } }
        if !rest.isEmpty {
            VStack(alignment: .leading, spacing: 0) {
                Text("Paused in other tabs").mac(.small).foregroundStyle(Tide.textMuted).padding(.init(top: 16, leading: 6, bottom: 6, trailing: 6))
                ForEach(rest, id: \.0) { id, q in
                    let at = min(max(q.index, 0), q.items.count - 1), ref = q.items[at]
                    HStack(spacing: 10) {
                        Art(TrackRef.artUrl(ref.artId, size: 16).flatMap(URL.init(string:)), radius: 7, size: 40)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(Playing.list(q.source)).mac(.body).foregroundStyle(Tide.text).lineLimit(1)
                            Text("\(at + 1) of \(q.items.count) · \(ref.title)").mac(.small).foregroundStyle(Tide.textMuted).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        MacIcon(.play, "Carry on \(Playing.list(q.source))", size: 16) { nav.queues.resume(id) }.disabled(p.remote)
                    }
                    .padding(.horizontal, 6).padding(.vertical, 5).frame(minHeight: 50)
                }
            }
        }
    }
}
