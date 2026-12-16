import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// The map once at the root, the tabs over it, the player over those.
struct RootView: View {
    @Bindable private var app = AppModel.shared
    private let p = Playing.shared
    @State private var frames = TideFrames()
    @State private var lines = Tide.mapLines
    @Namespace private var zoom
    @Environment(\.scenePhase) private var phase
    @State private var typing = false
    @State private var mini: CGFloat = 0
    @State private var width: CGFloat = 402

    var body: some View {
        ZStack {
            // Bandcamp's page, the app's only client of it: in the window so it stays awake, under everything and out of reach.
            EngineHost().allowsHitTesting(false).accessibilityHidden(true)
            TideBackground(lines: lines, running: !app.playerOpen, into: frames)
            switch app.shows {
            case nil: Color.clear
            case .full?: tabs
            // Spec 037: Radio and the player alone, with no tab bar.
            case .guest?: stack(.radio) { RadioRoot() }
            case .logInAgain?: LapsedScreen(onLogIn: { app.loginOpen = true }, onListen: { app.listen() })
            }
        }
        .environment(\.tideFrames, frames).environment(\.hearts, hearts).environment(\.sounding, p.sounding).environment(\.guest, app.guest).environment(\.pageWidth, width)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { if onMac { width = $0 } }
        .tideTheme()
        .tideNote(app.playerOpen || (app.adding != nil) ? .constant(nil) : $app.note, inset: p.ref == nil ? 60 : 176)
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in typing = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in typing = false }
        .fullScreenCover(isPresented: $app.playerOpen) {
            PlayerPage(zoom: zoom, lines: lines).environment(\.guest, app.guest).environment(\.hearts, hearts).environment(\.sounding, p.sounding).tideTheme()
        }
        .sheet(item: Binding(get: { app.playerOpen ? nil : app.adding }, set: { app.adding = $0 })) { AddSheet(adding: $0) }
        .fullScreenCover(isPresented: $app.loginOpen) { LoginPage() }
        .onAppear { fullSizeTextOnMac(); app.opened() }
        .onChange(of: phase, initial: true) { _, now in
            if now == .active { app.cameToFront(); p.player.appMoved(toBackground: false) } else if now == .background { p.player.appMoved(toBackground: true) }
        }
        .onOpenURL { _ in app.takeHandoff() }
        // The queue ran out or was cleared: there is nothing to show.
        .onChange(of: p.ref == nil) { _, gone in if gone { app.playerOpen = false; app.queueOpen = false } }
        // The map's lines take the loaded track's cover; graphite with nothing loaded, the last cover's while the next loads.
        .task(id: p.ref?.artId) {
            guard let url = p.ref.flatMap({ TrackRef.artUrl($0.artId, size: 16) }).flatMap(URL.init(string:)) else { lines = Tide.mapLines; return }
            guard let d = try? await URLSession.shared.data(from: url).0 else { return }
            let found = await offMain { UIImage(data: d)?.cgImage.map { CoverLines.lines(image: $0) } }
            if let found, !Task.isCancelled { lines = found }
        }
    }

    /// The Mac's own sizes hang on this alone: on an iPhone the width stays the phone's and the text the person's.
    private let onMac = ProcessInfo.processInfo.isiOSAppOnMac

    /// macOS draws an iPhone app at 77 %, so there the text is two sizes up. On the scene, which the sheets and the player take it from too.
    private func fullSizeTextOnMac() {
        guard onMac else { return }
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes { scene.traitOverrides.preferredContentSizeCategory = .extraExtraLarge }
    }

    private var hearts: HeartUi { HeartUi(state: { p.heart($0) }, press: { item, _ in p.press(item) }) }

    private var tabs: some View {
        TabView(selection: $app.tab) {
            Tab(value: AppTab.home) { stack(.home) { HomePage() } } label: { label("Home", .home) }
            Tab(value: AppTab.feed) { stack(.feed) { FeedRoot() } } label: { label("Feed", .feed) }
            Tab(value: AppTab.radio) { stack(.radio) { RadioRoot() } } label: { label("Radio", .radio) }
            Tab(value: AppTab.collection) { stack(.collection) { CollectionRoot() } } label: { label("Collection", .collection) }
            Tab(value: AppTab.search, role: .search) { stack(.search) { SearchPage() } }
        }
        // Home is one screen long: a bar folded on the way here could not be scrolled open again.
        .tabBarMinimizeBehavior(.never)
    }

    private func label(_ name: String, _ icon: TideIcon.Name) -> some View { Label { Text(name) } icon: { TideIcon.image(icon) } }

    private func stack(_ tab: AppTab, @ViewBuilder _ root: () -> some View) -> some View {
        NavigationStack(path: Binding(get: { app.paths[tab] ?? [] }, set: { app.paths[tab] = $0 })) {
            root().safeAreaPadding(.bottom, room).navigationDestination(for: Route.self) { page($0).safeAreaPadding(.bottom, room) }
        }
        // Over the tab bar on every page; the keyboard takes its place while one types. The cover grows from the tab on screen only.
        // An inset on the stack does not reach the lists inside it, so each page is given the card's own height to end above.
        .overlay(alignment: .bottom) {
            if showsMini { MiniPage(zoom: app.tab == tab ? zoom : nil).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { mini = $0 } }
        }
    }
    private var showsMini: Bool { p.ref != nil && !typing }
    private var room: CGFloat { showsMini ? mini + 8 : 0 }

    @ViewBuilder private func page(_ r: Route) -> some View {
        switch r {
        case .album(let type, let id, let band, let track): AlbumPage(type: type, id: id, band: band, track: track)
        case .band(let id): BandPage(id: id)
        case .fan(let id): FanPage(id: id)
        case .playlist(let id): PlaylistPage(id: id)
        case .like(let id): LikePage(id: id)
        case .recent: RecentPage()
        case .history: HistoryPage()
        case .fans: FansPage()
        case .settings: SettingsPage()
        case .scene(let id): ScenePage(id: id)
        case .yours: YoursPage()
        case .group(let name): GroupPage(name: name)
        case .kind(let i, let sub): KindPage(at: i, sub: sub)
        }
    }
}

/// Alone in reading the position, so a tick draws nothing else.
private struct MiniPage: View {
    let zoom: Namespace.ID?
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        MiniPlayer(s: p.state, onExpand: { app.playerOpen = true }, onPlayPause: { p.player.toggle() }, onPrevious: { p.player.previous() }, onNext: { p.player.next() },
                   onSeek: { p.player.seek(to: Double($0) / 1000) }, onShare: { if let r = p.ref { app.share(r) } }, namespace: zoom)
    }
}

struct PlayerPage: View {
    let zoom: Namespace.ID, lines: [TideRGB]
    @Bindable private var app = AppModel.shared
    private let p = Playing.shared
    @State private var frames = TideFrames()
    @State private var holding: [String: Int] = [:]
    @State private var misfitOf: TrackRef?
    /// The album behind the cover, read on each turn only; each answer carries the track it was read for.
    @State private var turned: Turn?
    @State private var back: (TrackRef, CoverBack)?
    private struct Turn: Equatable { var ref: TrackRef, n: Int }

    init(zoom: Namespace.ID, lines: [TideRGB]) { self.zoom = zoom; self.lines = lines }

    var body: some View {
        let lists = app.g.playlists, top = Array((app.playlists ?? []).prefix(3)), track = p.ref?.trackId
        ZStack {
            TideBackground(layout: .player, lines: lines, running: !app.queueOpen, into: frames)
            if let ref = p.ref {
                let mine = back.flatMap { $0.0 == turned?.ref ? $0.1 : nil }
                PlayerScreen(
                    s: p.state, onCollapse: { app.playerOpen = false }, onQueue: { app.queueOpen = true }, onPrevious: { p.player.previous() }, onPlayPause: { p.player.toggle() }, onNext: { p.player.next() },
                    onSeek: { p.player.seek(to: Double($0) / 1000) }, onRetry: { p.player.retry() }, slots: top.map { PlayerSlot(name: $0.name, holds: holding[$0.id, default: 0] > 0) },
                    onSlot: { i in if top.indices.contains(i) { app.toggle(top[i], [ref]) } }, onMorePlaylists: { app.adding = .init(what: ref.title, refs: [ref]) },
                    onArtist: { app.leavePlayer(to: .band(ref.bandId)) }, onAlbum: { app.leavePlayer(to: .album(type: ref.type, id: ref.tralbumId, band: ref.bandId, track: ref.trackId)) },
                    onShare: { app.share(ref) }, onLike: app.likeThis.map { ask in { ask(.release(type: ref.type, id: ref.tralbumId, albumId: ref.albumId, title: ref.title, artist: ref.artist, album: ref.album)) } },
                    onMisfit: ref.radio == nil || app.guest ? nil : { misfitOf = ref }, back: mine, onTracks: { turned = Turn(ref: ref, n: mine?.release == nil ? (turned?.n ?? 0) + 1 : turned?.n ?? 0) },
                    onPlayTrack: { tid in if let rel = mine?.release { p.playInQueue(Array(Tracks.refsOf(rel, bandId: ref.bandId).drop { $0.trackId != tid }), "Playing \(rel.title)", "track\(tid)") } },
                    onPreviousAlbum: { p.player.albumStep(-1) }, onNextAlbum: { p.player.albumStep(1) }, namespace: zoom)
            }
            if let ref = misfitOf { MisfitDialog(ref: ref, onSend: { misfitOf = nil; app.misfit(ref, $0) }, onDismiss: { misfitOf = nil }) }
        }
        .environment(\.tideFrames, frames)
        .tideNote(app.queueOpen || app.adding != nil ? .constant(nil) : $app.note, edge: .top, inset: 60)
        .sheet(isPresented: $app.queueOpen) {
            QueueScreen(source: p.player.source, items: p.player.queue, index: p.player.index, onMove: { p.player.move(from: $0, to: $1) }, onRemove: { p.player.remove(at: $0) },
                        // The playing track stays; what is after and before it goes.
                        onClear: { let q = p.player; for i in stride(from: q.queue.count - 1, through: 0, by: -1) where i != q.index { q.remove(at: i) } })
        }
        .sheet(item: $app.adding) { AddSheet(adding: $0) }
        .task(id: track) { for await h in await lists.holding(track.map { [$0] } ?? []) { holding = h } }
        .task(id: turned) {
            guard let t = turned?.ref else { return }
            let g = app.g, src = g.releases
            var rel = await Tracks.releaseOf(src, t.type, t.tralbumId, t.bandId)
            if let r = rel { rel = await Tracks.wholeOf(src, r, bandId: t.bandId) }
            if Task.isCancelled { return }
            back = (t, CoverBack(release: rel))
            if let r = rel, let b = try? await SlowOrder.buyersOf(g.press, g.db, fetchers: g.fetchers, type: r.type, id: r.id), !Task.isCancelled { back = (t, CoverBack(release: r, buyers: b)) }
        }
    }
}

private struct AddSheet: View {
    let adding: AppModel.Adding
    @Bindable private var app = AppModel.shared
    @State private var holding: [String: Int] = [:]
    init(adding: AppModel.Adding) { self.adding = adding }
    var body: some View {
        let lists = app.g.playlists, refs = adding.refs
        AddToPlaylistSheet(what: adding.what, all: app.playlists ?? [], holding: holding, needed: refs.count, onToggle: { app.toggle($0, refs) }, onCreate: { app.createPlaylist($0, refs) }, note: $app.note)
            .task { for await h in await lists.holding(refs.map(\.trackId)) { holding = h } }
    }
}

private struct LoginPage: View {
    private let app = AppModel.shared
    @State private var controller = LoginController(check: LoginPage.check)
    @MainActor private static func check() async -> Bool { let g = Bandpass.shared; return await LoginCheck.run(reload: { await g.engine.reload() }, call: g.press) }
    var body: some View {
        LoginFrame(onClose: { app.loginOpen = false }) { LoginWebView(controller: controller, openExternal: { browse($0.absoluteString) }) }
            .onChange(of: controller.done) { _, done in if done { app.loginOpen = false; app.loggedIn() } }
    }
}

private struct EngineHost: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView { let v = UIView(); Bandpass.shared.engine.attach(to: v); return v }
    func updateUIView(_ v: UIView, context: Context) {}
}
