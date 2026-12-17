import BPData
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// Back and forward for the front tab, the tabs, New tab, and the two panel switches (AC-1 to AC-3, AC-6).
struct TabBar: View {
    private let app = AppModel.shared
    var body: some View {
        let nav = app.nav, tab = nav.front
        HStack(spacing: 4) {
            MacIcon(.back, "Back") { nav.back() }.disabled(!tab.canGoBack)
            MacIcon(.chevron, "Forward") { tab.forward() }.disabled(!tab.canGoForward)
            HStack(spacing: 4) {
                ForEach(nav.tabs.all) { TabItem(tab: $0) }
                MacIcon(.plus, "New tab") { nav.newTab() }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 4)
            .accessibilityElement(children: .contain).accessibilityLabel("Tabs")
            CartSwitch(); DownloadSwitch()
            MacIcon(.queue, "Queue", on: nav.panel == .queue) { nav.panel = nav.panel == .queue ? nil : .queue }
            MacIcon(.panel, "Playing", on: nav.panel == .playing) { nav.panel = nav.panel == .playing ? nil : .playing }
        }
        .padding(.leading, 8).padding(.trailing, 10).frame(height: Mac.bar).background(Flat.side)
        .background { DragArea() }
        .overlay(alignment: .bottom) { Rectangle().fill(Tide.outline).frame(height: 1) }
    }
}

private struct TabItem: View {
    let tab: TabState
    private let app = AppModel.shared, p = Playing.shared
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hover = false
    @State private var flash: Bool
    @State private var held: String?

    init(tab: TabState) { self.tab = tab; _flash = State(initialValue: AppModel.shared.nav.fresh == tab.id) }

    var body: some View {
        let nav = app.nav, q = nav.queues, selected = nav.tabs.frontId == tab.id, title = label(nav)
        let active = q.active == tab.id, has = active ? !p.player.queue.isEmpty : q.rest(tab.id) != nil
        let live = active && !p.remote && p.player.wantsToPlay, source = Playing.list((active ? p.player.source : q.rest(tab.id)?.source) ?? "")
        HStack(spacing: 0) {
            Button { nav.tabs.select(tab.id) } label: {
                HStack(spacing: 8) {
                    icon(nav)
                    Text(title).mac(.body).lineLimit(1)
                    Spacer(minLength: 0)
                }
                .padding(.leading, 8).frame(maxHeight: .infinity).contentShape(Rectangle())
            }
            .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel(title).accessibilityAddTraits(selected ? .isSelected : [])
            if has {
                Sound(live: live, label: "\(live ? "Pause" : "Carry on") \(source)", help: live ? "Playing. Click to pause" : "Paused. Click to carry on") { q.resume(tab.id) }.disabled(p.remote)
            }
            if nav.tabs.all.count > 1 {
                CloseX { nav.close(tab.id) }.opacity(hover || selected ? 1 : 0)
            }
        }
        .foregroundStyle(selected ? Tide.text : Tide.textMuted)
        .frame(minWidth: 32, maxWidth: 196).frame(height: 32)
        .background(flash ? Tide.playingRow : selected ? Tide.surfaceSelected : hover ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
        .onHover { hover = $0 }
        .onAppear { if flash { nav.fresh = nil; if reduceMotion { flash = false } else { withAnimation(.easeOut(duration: 0.45)) { flash = false } } } }
        .task(id: tab.page) { held = await Titles.of(tab.page) }
        .help(title)
        .contextMenu {
            Button("New tab") { nav.newTab() }
            Button("Close tab") { nav.close(tab.id) }
            Button("Close other tabs") { for t in nav.tabs.all where t.id != tab.id { nav.close(t.id) } }.disabled(nav.tabs.all.count < 2)
        }
        .draggable("bandpass-tab:\(tab.id)")
        .dropDestination(for: String.self) { items, _ in
            guard let raw = items.first, raw.hasPrefix("bandpass-tab:"), let id = Int(raw.dropFirst(13)), let at = nav.tabs.all.firstIndex(where: { $0.id == tab.id }) else { return false }
            nav.tabs.move(id, to: at); return true
        }
    }

    @ViewBuilder private func icon(_ nav: Nav) -> some View {
        if let art = nav.names[tab.page]?.art { Art(art, radius: 5, size: 20) } else { TideIcon(Titles.icon(tab.page), size: 16) }
    }
    private func label(_ nav: Nav) -> String { nav.names[tab.page]?.title ?? Titles.fixed(tab.page) ?? held ?? Titles.fallback(tab.page) }

    private struct Sound: View {
        let live: Bool, label: String, help: String, action: () -> Void
        @State private var hover = false
        var body: some View {
            Button(action: action) {
                Group { if live { Wave(playing: true) } else { TideIcon(.pause, size: 14) } }.foregroundStyle(live ? Tide.accent : Tide.textMuted).frame(width: 24, height: 24)
            }
            .buttonStyle(.plain).onHover { hover = $0 }.pointerStyle(.link)
            .background(hover ? Tide.surfaceSelected : .clear, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .accessibilityLabel(label).help(help)
        }
    }
    private struct CloseX: View {
        let action: () -> Void
        @State private var hover = false
        var body: some View {
            Button(action: action) { TideIcon(.close, size: 12).foregroundStyle(Tide.textMuted).frame(width: 20, height: 20) }
                .buttonStyle(.plain).onHover { hover = $0 }.pointerStyle(.link).padding(.trailing, 6)
                .background(hover ? Tide.surfaceSelected : .clear, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                .accessibilityLabel("Close tab")
        }
    }
}

/// What a tab is called: the page's own words once it has them, else its fixed name, else what the database holds (AC-3, task 3).
@MainActor enum Titles {
    static func fixed(_ p: Page) -> String? {
        switch p {
        case .home: MacPage.has(.home) ? "Home" : "Feed"; case .feed: "Feed"; case .forYou: "For you"; case .radio: "Radio"; case .collection: "Collection"; case .wishlist: "Wishlist"
        case .playlists: "Playlists"; case .following: "Artists and labels"; case .fans: "Fans"; case .search: "Search"
        case .at(let r):
            switch r {
            case .history: "History"; case .fans: "Fans"; case .settings: "Settings"; case .recent: "Recent"; case .yours: "Your radios"; case .like: "More like this"
            case .group(let n): n
            case .scene, .kind: "Radio"
            case .album, .band, .fan, .playlist: nil
            }
        }
    }
    static func fallback(_ p: Page) -> String {
        if case .at(let r) = p { switch r { case .album: return "Album"; case .band: return "Artist"; case .fan: return "Fan"; case .playlist: return "Playlist"; default: break } }
        return "Bandpass"
    }
    static func icon(_ p: Page) -> TideIcon.Name {
        switch p {
        case .home: MacPage.has(.home) ? .home : .feed; case .feed: .feed; case .forYou: .spark; case .radio: .radio; case .collection: .collection; case .wishlist: .heart
        case .playlists: .shelfPlaylists; case .following: .person; case .fans: .fans; case .search: .search
        case .at(let r):
            switch r {
            case .history, .recent: .history; case .fans, .fan: .fans; case .settings: .gear; case .album: .cover; case .band: .person
            case .playlist: .shelfPlaylists; case .like: .moreLike; case .scene, .yours, .group, .kind: .radio
            }
        }
    }
    /// An album's or an artist's name as the cache holds it, a fan's or a playlist's as the model does; nil when it is not held yet.
    static func of(_ p: Page) async -> String? {
        guard case .at(let r) = p else { return nil }
        let app = AppModel.shared, db = app.g.db
        switch r {
        case .album(let type, let id, _, _):
            return await db.cache.release("\(type)\(id)").flatMap { $0.projection.data(using: .utf8) }.flatMap { try? JSONDecoder().decode(Release.self, from: $0) }?.title
        case .band(let id):
            return await db.following.band(id).flatMap { $0.projection.data(using: .utf8) }.flatMap { try? JSONDecoder().decode(Band.self, from: $0) }?.name
        case .fan(let id): return app.fanNames[id]
        case .playlist(let id): return app.playlists?.first { $0.id == id }?.name
        default: return nil
        }
    }
}
