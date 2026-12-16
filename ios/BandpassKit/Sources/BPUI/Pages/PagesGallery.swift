#if DEBUG && os(iOS)
import BPLogic
import BPModel
import BPTheme
import SwiftUI

// Every page of this half in each of its states, with made-up names and covers drawn from the address (no network). `probe` says what the last press was, for the UI tests.

extension Gallery {
    static var pageScreens: [String: () -> AnyView] {
        func s(_ v: some View) -> () -> AnyView { { AnyView(Stage(v)) } }
        return [
            "Home": s(HomeDemo(.full)), "HomeBare": s(HomeDemo(.bare)), "HomeOff": s(HomeDemo(.off)),
            "Radio": s(RadioDemo(.full)), "RadioPlaying": s(RadioDemo(.playing)), "RadioFailed": s(RadioDemo(.failed)), "RadioAway": s(RadioDemo(.away)), "RadioGuest": s(RadioDemo(.guest)), "PlayerGuest": s(PlayerDemo(.guest)),
            "RadioBare": s(RadioDemo(.bare)), "RadioNothing": s(RadioDemo(.typed("zzzz"))), "RadioTyped": s(RadioDemo(.typed("slow"))), "RadioDisabled": s(RadioDemo(.disabled)),
            "YourRadios": s(NavigationStack { YourRadiosScreen(own: Fx.mine.map { Fx.index[Int($0.id)].hit($0) }, air: OnAir(), press: RadioPress(open: { _ in }, play: { _ in })) }),
            "Group": s(NavigationStack { GroupScreen(group: "Dance", index: Fx.index, mine: Fx.mine, air: Fx.air, press: Fx.press, onKind: { _ in }) }),
            "RadioHead": s(RadioHead(h: SceneHit(id: 3, name: "Dream pop and shoegaze from small rooms around the world", sentence: "Slow records, soft guitars.", mine: true, count: 14, place: .unsorted), air: OnAir(), onKind: {}, onPlay: {}).screenBackground()),
            "Kind": s(KindDemo(first: nil)), "KindYours": s(KindDemo(first: Kinds.yours)), "KindLong": s(KindDemo(first: nil, long: true)),
            "Search": s(SearchDemo(.hits)), "SearchEmpty": s(SearchDemo(.empty)), "SearchBusy": s(SearchDemo(.busy)), "SearchFailed": s(SearchDemo(.failed)),
            "SearchNone": s(SearchDemo(.none)), "SearchLink": s(SearchDemo(.link)), "SearchTracks": s(SearchDemo(.tracks)),
            "History": s(LogDemo.history(Fx.history)), "HistoryEmpty": s(LogDemo.history([])), "Fans": s(LogDemo.fans(Fx.fans, nil)), "FansEmpty": s(LogDemo.fans([], "No fans to follow yet. The list is made every night.")),
            "FansOne": s(LogDemo.fans(Array(Fx.fans.prefix(1)), nil)), "Recent": s(LogDemo.recent(Fx.links)), "RecentEmpty": s(LogDemo.recent([])),
            "Album": s(AlbumDemo(.ready)), "AlbumLoading": s(AlbumDemo(.loading)), "AlbumFailed": s(AlbumDemo(.failed)), "AlbumLimits": s(AlbumDemo(.limits)),
            "AlbumPlaying": s(AlbumDemo(.playing)), "AlbumLong": s(AlbumDemo(.long)),
            "Player": s(PlayerDemo(.plain)), "PlayerTicking": s(PlayerDemo(.ticking)), "PlayerStarting": s(PlayerDemo(.starting)), "PlayerNote": s(PlayerDemo(.note)),
            "PlayerLong": s(PlayerDemo(.long)), "PlayerNoSlots": s(PlayerDemo(.noSlots)), "PlayerMisfit": s(PlayerDemo(.misfit)), "PlayerPaused": s(PlayerDemo(.paused)), "PlayerFit": s(PlayerDemo(.fit)),
            "Mini": s(MiniDemo()),
            "Queue": s(QueueDemo(many: false)), "QueueLong": s(QueueDemo(many: true)),
            "Misfit": s(MisfitDemo()),
            "Admin": s(AdminDemo(.plain)), "AdminPaused": s(AdminDemo(.paused)), "AdminSync": s(AdminDemo(.connected)), "AdminAsking": s(AdminDemo(.asking)), "AdminNoServer": s(AdminDemo(.noServer)),
            "Lapsed": s(LapsedScreen(onLogIn: {}, onListen: {})), "Login": s(LoginFrame(onClose: {}) { ZStack { Color.white; Text("Bandcamp's login page").foregroundStyle(.black) } }),
        ]
    }
}

/// Fixed content: made-up names only.
enum Fx {
    static let now: Int64 = 1_766_000_000_000
    static let words = ["Slow", "Neon", "Paper", "Velvet", "Quiet", "Salt", "Copper", "Tidal", "Hollow", "Amber"], nouns = ["Hours", "Garden", "Static", "Signal", "Parade", "Harbour", "Orchard", "Lanterns"]
    static let index: [SceneEntry] = {
        var out: [SceneEntry] = []
        for (k, kind) in Kinds.all.enumerated() {
            for j in 0..<5 {
                let id = Int64(out.count)
                out.append(SceneEntry(id: id, name: "\(words[(k + j * 3) % 10]) \(nouns[(k * 2 + j) % 8])", sentence: j == 0 ? "A radio of slow records from small rooms" : "", aliases: [], tier: j == 4 ? 1 : 0, size: Int64(900 - j * 100 - k),
                                      place: Place(kind: kind, sub: j < 3 ? "Warm" : "Raw")))
            }
        }
        return out
    }()
    static let mine: [MyScene] = [MyScene(id: 3, name: "", count: 14), MyScene(id: 11, name: "", count: 9), MyScene(id: 24, name: "", count: 6), MyScene(id: 41, name: "", count: 2)]
    static let air = OnAir(starting: nil, playing: 3, place: index[3].place, own: true)
    static let press = RadioPress(open: { _ in }, play: { _ in })
    static func page(air: OnAir) -> RadioPage {
        let own = mine.map { index[Int($0.id)].hit($0) }
        return RadioPage(own: own, usual: [(index[5].hit(nil), 12), (index[8].hit(nil), 1), (index[13].hit(nil), 4)], discover: [index[30].hit(nil), index[47].hit(nil), index[62].hit(nil)],
                         groups: ["Dance", "Listening"].map { ($0, Kinds.rows(index, mine, $0)) })
    }

    static func track(_ n: Int, _ title: String, album: String = "Slow Signals", artist: String = "Marlow Quay") -> TrackRef {
        TrackRef(bandId: 1, type: "t", tralbumId: Int64(n), trackId: Int64(n), title: title, artist: artist, artId: Int64(n % 5 + 1), album: album, albumId: 20, scene: 3, sceneName: "Night Bus Disco")
    }
    static let titles = ["Harbour lights", "Salt and copper", "A slow signal", "Paper garden", "Quiet hours (extended mix)", "Lanterns at low tide", "Amber static"]
    static func release(limit: Int = 0, long: Bool = false) -> Release {
        Release(key: "a20", type: "a", id: 20, albumId: 20, bandId: 1, title: long ? "The complete slow signals collection, remastered with bonus tracks and an unreasonably long subtitle" : "Slow Signals", artist: "Marlow Quay", label: "Tidal Records", artId: 3,
                bandImageId: 4, releaseDate: 1_700_000_000, tracks: titles.enumerated().map { ReleaseTrack(id: Int64(10 + $0), title: $1, duration: Double(150 + $0 * 37), num: $0 + 1, streamable: $0 != 5) },
                featuredTrackId: 11, streamingLimit: limit, price: 8, currency: "USD", purchasable: true, preorder: false)
    }
    static let slots = [PlayerSlot(name: "Late night", holds: true), PlayerSlot(name: "Drive", holds: false), PlayerSlot(name: "Gym", holds: false)]
    static let history: [HistoryRow] = (0..<14).map { (i: Int) -> HistoryRow in
        let at: Int64 = now - Int64(i) * 172_800_000 - 3_600_000
        let title: String? = i % 4 == 3 ? nil : "\(words[i % 10]) \(nouns[i % 8])"
        return HistoryRow(key: "a\(i)", at: at, title: title, artist: "Marlow Quay", artId: Int64(i + 1), bandId: Int64(i + 1))
    }
    static let fanNames = ["Ada Lindgren", "Soren", "A person with a very long display name indeed", "Mo", "Priya Natarajan", "Tess"]
    static let fans: [FanPick] = (0..<6).map { (i: Int) -> FanPick in
        FanPick(fanId: Int64(i + 1), username: "fan\(i + 1)", name: fanNames[i], before: 14 - i, perYear: 40 + i, imageId: Int64(i + 9))
    }
    static let links: [LikeLink] = (0..<5).map { (i: Int) -> LikeLink in
        LikeLink(id: "l\(i)", seeds: "a\(i)", kind: "a", bandId: 1, title: "\(words[i]) \(nouns[i])", artist: "Marlow Quay", at: now - Int64(i) * 5_400_000)
    }
}

/// A cover drawn from the address: two hues and a diagonal, the same address the same picture.
let galleryArt = ArtStub { url in
    guard let url else { return nil }
    var h = 5381; for u in url.utf8 { h = (h &* 33) &+ Int(u) }
    let a = Double(abs(h) % 360) / 360, b = Double(abs(h / 7) % 360) / 360
    func rgb(_ hue: Double, _ l: Double) -> [CGFloat] { let c = UIColor(hue: hue, saturation: 0.45, brightness: l, alpha: 1); var r: CGFloat = 0, g: CGFloat = 0, bl: CGFloat = 0; c.getRed(&r, green: &g, blue: &bl, alpha: nil); return [r, g, bl, 1] }
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let ctx = CGContext(data: nil, width: 120, height: 120, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
          let g = CGGradient(colorSpace: space, colorComponents: rgb(a, 0.7) + rgb(b, 0.35), locations: [0, 1], count: 2) else { return nil }
    ctx.drawLinearGradient(g, start: .zero, end: CGPoint(x: 120, y: 120), options: [])
    return ctx.makeImage()
}

/// Every demo's frame: covers without the network, hearts that answer, and what the last press was.
struct Stage<Content: View>: View {
    let content: Content
    @State private var hearted: Set<String> = ["t10"]
    init(_ content: Content) { self.content = content }
    var body: some View {
        content.environment(\.artStub, galleryArt)
            .environment(\.hearts, HeartUi(state: { hearted.contains($0) ? .on : .off }, press: { item, _ in if hearted.contains(item.key) { hearted.remove(item.key) } else { hearted.insert(item.key) } }))
    }
}

extension View {
    /// What the last press was, in a one point label the UI tests read.
    func probe(_ text: String) -> some View {
        overlay(alignment: .bottomLeading) { Text(text).font(.system(size: 1)).foregroundStyle(.clear).frame(width: 2, height: 2).accessibilityLabel(text).accessibilityIdentifier("probe") }
    }
}

// MARK: - Demos

struct HomeDemo: View {
    enum Kind { case full, bare, off }
    let kind: Kind
    @State private var last = ""
    init(_ kind: Kind) { self.kind = kind }
    var body: some View {
        let week = WeekStats(hearted: 6, bought: 2, perWeek: [3, 5, 0, 2, 7, 4, 4, 6, 9, 3, 5, 8, 6, 11], months: [(2, "Oct"), (6, "Nov"), (10, "Dec")])
        let full = HomeState(feedAge: "Updated 5 h ago", unheard: 118, covers: ["a1", "a2", "a3"], owned: 412, wished: 96, following: 31, playlists: 4,
                             forYou: ForYouCard(note: "Made last night", count: "63 unheard", covers: ["b1", "b2", "b3"], canPlay: true), recent: 3, week: week, heardTotal: 1204,
                             fans: FansCard(line: "5 to follow", covers: ["f1", "f2", "f3"]), radio: true)
        let bare = HomeState(feedAge: "Not refreshed yet", unheard: 0, covers: [], owned: 0, wished: 0, radio: false)
        let off = HomeState(feedAge: "Updated just now", unheard: 7, covers: ["a1"], owned: 3, wished: 1, forYou: ForYouCard(note: "No list yet", count: nil, covers: [], canPlay: false), week: nil,
                            fans: FansCard(line: "No fans to follow yet"), radio: false)
        NavigationStack {
            HomeScreen(s: kind == .full ? full : kind == .bare ? bare : off, onFeed: { last = "feed" }, onPlayFeed: { last = "playFeed" }, onAdmin: { last = "admin" }, onSearch: { last = "search" },
                       onForYou: { last = "forYou" }, onPlayForYou: { last = "playForYou" }, onRecent: { last = "recent" }, onHistory: { last = "history" }, onFans: { last = "fans" }, onRadio: { last = "radio" })
        }
        .probe(last)
    }
}

struct RadioDemo: View {
    enum Kind: Equatable { case full, playing, failed, away, bare, guest, disabled, typed(String) }
    let kind: Kind
    @State private var text: String
    @State private var last = ""
    init(_ kind: Kind) { self.kind = kind; if case .typed(let t) = kind { _text = State(initialValue: t) } else { _text = State(initialValue: "") } }
    var body: some View {
        let air = kind == .playing ? Fx.air : OnAir()
        let hits = Scenes.search(Fx.index, Fx.mine, text)
        let typed = !Scenes.words(text).isEmpty
        let page = kind == .bare || kind == .failed ? RadioPage(groups: []) : { var p = Fx.page(air: air); if kind == .guest { p.own = []; p.usual = [] }; return p }()
        let state = RadioState(text: text, hits: hits, line: kind == .bare ? "Loading radios" : nil, failed: kind == .failed || kind == .away, enabled: kind != .disabled, air: air, nothing: typed && hits.isEmpty, page: page)
        NavigationStack {
            RadioScreen(s: state, press: RadioPress(open: { last = "open \($0.id)" }, play: { last = "play \($0.id)" }), onType: { text = $0 }, onRetry: { last = "retry" },
                        onYours: { last = "yours" }, onOthers: { last = "others" }, onKind: { last = "kind \($0.name)" }, onGroup: { last = "group \($0)" }, onLogIn: kind == .guest ? { last = "logIn" } : nil, away: kind == .away)
        }
        .environment(\.sounding, kind == .playing).probe(last)
    }
}

struct KindDemo: View {
    let first: String?, long: Bool
    @State private var last = ""
    init(first: String?, long: Bool = false) { self.first = first; self.long = long }
    var body: some View {
        let kind = Kinds.all[long ? 5 : 8]
        NavigationStack { KindScreen(kind: kind, index: Fx.index, mine: Fx.mine, air: Fx.air, press: RadioPress(open: { last = "open \($0.id)" }, play: { last = "play \($0.id)" }), onGroup: { last = "group" }, first: first) }
            .environment(\.sounding, true).probe(last)
    }
}

struct SearchDemo: View {
    enum Kind { case hits, empty, busy, failed, none, link, tracks }
    let kind: Kind
    @State private var text: String
    @State private var filter: Search.Filter = .all
    @State private var last = ""
    init(_ kind: Kind) { self.kind = kind; _text = State(initialValue: kind == .empty ? "" : kind == .none ? "qqqq" : kind == .link ? "https://marlow.bandcamp.com/album/slow-signals" : "slow"); _filter = State(initialValue: kind == .tracks ? .tracks : .all) }
    private static let all: [SearchHit] = [
        SearchHit(kind: .artist, id: 1, name: "Marlow Quay", bandId: 1, bandName: "Marlow Quay", albumId: 0, artId: 0, imageId: 7),
        SearchHit(kind: .label, id: 2, name: "Tidal Records", bandId: 2, bandName: "Tidal Records", albumId: 0, artId: 0, imageId: 8),
        SearchHit(kind: .album, id: 20, name: "Slow Signals", bandId: 1, bandName: "Marlow Quay", albumId: 20, artId: 3, imageId: 0),
        SearchHit(kind: .album, id: 21, name: "The complete slow signals collection with a subtitle that does not stop", bandId: 1, bandName: "Marlow Quay and the Very Long Band Name Ensemble", albumId: 21, artId: 4, imageId: 0),
        SearchHit(kind: .track, id: 10, name: "Harbour lights", bandId: 1, bandName: "Marlow Quay", albumId: 20, artId: 3, imageId: 0),
        SearchHit(kind: .track, id: 11, name: "Salt and copper", bandId: 1, bandName: "Marlow Quay", albumId: 20, artId: 3, imageId: 0),
    ]
    var body: some View {
        let hits = kind == .empty || kind == .none || kind == .failed || kind == .busy ? [] : SearchDemo.all.filter { filter == .all || ($0.kind == (filter == .artists ? .artist : filter == .albums ? .album : filter == .tracks ? .track : .label)) }
        let s = SearchState(text: text, filter: filter, hits: hits, busy: kind == .busy, failure: kind == .failed ? .network : nil, asked: kind != .empty)
        NavigationStack {
            SearchScreen(s: s, playing: kind == .hits ? "t10" : nil, starting: kind == .tracks ? "t11" : nil, onType: { text = $0 }, onChip: { filter = $0; last = "chip \($0)" }, onRetry: { last = "retry" },
                         onBand: { last = "band \($0.id)" }, onAlbum: { last = "album \($0.id)" }, onTrack: { last = "track \($0.id)" }, onAddTrack: { last = "add \($0.id)" },
                         onLike: { last = "like \($0.id)" }, onLink: { last = "link \($0)" }, onShare: { last = "share \($0.id)" }, isLink: { $0.hasPrefix("https://") })
        }
        .environment(\.sounding, true).probe(last)
    }
}

enum LogDemo {
    struct Hist: View {
        let rows: [HistoryRow]; @State private var last = ""
        var body: some View { NavigationStack { HistoryScreen(rows: rows, now: Fx.now, onOpen: { last = "open \($0.key)" }) }.probe(last) }
    }
    struct Fans: View {
        @State var fans: [FanPick]; let none: String?; @State private var last = ""
        var body: some View { NavigationStack { FansScreen(fans: fans, none: none, onOpen: { last = "open \($0.fanId)" }, onRemove: { f in last = "remove \(f.fanId)"; fans.removeAll { $0.fanId == f.fanId } }, onRetry: { last = "retry" }) }.probe(last) }
    }
    struct Recent: View {
        let links: [LikeLink]; @State private var last = ""
        var body: some View { NavigationStack { RecentScreen(links: links, now: Fx.now, onOpen: { last = "open \($0.id)" }) }.probe(last) }
    }
    static func history(_ r: [HistoryRow]) -> some View { Hist(rows: r) }
    static func fans(_ f: [FanPick], _ none: String?) -> some View { Fans(fans: f, none: none) }
    static func recent(_ l: [LikeLink]) -> some View { Recent(links: l) }
}

struct AlbumDemo: View {
    enum Kind { case ready, loading, failed, limits, playing, long }
    let kind: Kind
    @State private var last = ""
    @State private var playing: Int64?
    init(_ kind: Kind) { self.kind = kind; _playing = State(initialValue: kind == .playing ? 11 : nil) }
    var body: some View {
        let rel = kind == .loading || kind == .failed ? nil : Fx.release(limit: kind == .limits ? 2 : 0, long: kind == .long)
        let s = AlbumState(release: rel, status: kind == .loading ? .loading : kind == .failed ? .failed : .ready, highlight: kind == .playing ? 13 : 0, playingTrack: playing, startingTrack: nil, plays: kind == .limits ? [11: 2] : [:])
        NavigationStack {
            AlbumScreen(s: s, onPlayAll: { last = "playAll" }, onPlayTrack: { playing = $0; last = "play \($0)" }, onRetry: { last = "retry" }, onArtist: { last = "artist" }, onAddAlbum: { last = "addAlbum" },
                        onAddTrack: { last = "add \($0)" }, onLike: { last = "like" }, onShareAlbum: { last = "shareAlbum" }, onShareTrack: { last = "share \($0)" })
        }
        .environment(\.sounding, true).probe(last)
    }
}

struct PlayerDemo: View {
    enum Kind { case plain, ticking, starting, note, long, noSlots, misfit, paused, fit, guest }
    let kind: Kind
    @State private var pos: Int64 = 83_000
    @State private var last = ""
    @State private var playing = true
    init(_ kind: Kind) { self.kind = kind; _playing = State(initialValue: kind != .paused && kind != .starting) }
    var body: some View {
        let base = kind == .long
            ? Fx.track(10, "Harbour lights at the end of a very long pier on a quiet evening (extended mix)", album: "The complete slow signals collection", artist: "Marlow Quay and the Very Long Band Name Ensemble")
            : Fx.track(10, "Harbour lights")
        let ref: TrackRef = { var r = base; if kind == .fit { r.type = "a"; r.lead = true; r.how = "fit" }; return r }()
        let s = PlayerState(ref: ref, source: "For you", playing: playing, starting: kind == .starting, positionMs: pos, durationMs: 241_000, note: kind == .note ? "No connection" : nil)
        ZStack {
            PlayerScreen(s: s, onCollapse: { last = "collapse" }, onQueue: { last = "queue" }, onPrevious: { last = "previous" }, onPlayPause: { playing.toggle(); last = "playPause" }, onNext: { last = "next" },
                         onSeek: { pos = $0; last = "seek" }, onRetry: { last = "retry" }, slots: kind == .noSlots ? [] : Fx.slots, onSlot: { last = "slot \($0)" }, onMorePlaylists: { last = "morePlaylists" },
                         onArtist: { last = "artist" }, onAlbum: { last = "album" }, onShare: { last = "share" }, onLike: kind == .guest ? nil : { last = "like" }, onMisfit: kind == .guest ? nil : { last = "misfit" },
                         back: CoverBack(release: Fx.release(), buyers: Buyers(fanIds: Array(0..<312), complete: true)), onTracks: { last = "tracks" }, onPlayTrack: { last = "playTrack \($0)" },
                         onPreviousAlbum: { last = "previousAlbum" }, onNextAlbum: { last = "nextAlbum" })
            if kind == .misfit { MisfitDialog(ref: ref, onSend: { last = "send \($0 ?? "-")" }, onDismiss: { last = "dismiss" }) }
        }
        .environment(\.sounding, playing).environment(\.guest, kind == .guest)
        .task(id: kind == .ticking) { guard kind == .ticking else { return }; while !Task.isCancelled { try? await Task.sleep(for: .milliseconds(500)); pos += 500 } }
        .overlay(alignment: .topTrailing) { if kind == .ticking { RenderCounts() } }
        .probe(last)
    }
}

/// How often each part of the player drew: only the scrubber should go up while the position ticks.
private struct RenderCounts: View {
    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.5)) { _ in
            Text("top=\(PlayerRenders.top) bottom=\(PlayerRenders.bottom) scrub=\(PlayerRenders.scrub)").font(.system(size: 1)).foregroundStyle(.clear).accessibilityLabel("top=\(PlayerRenders.top) bottom=\(PlayerRenders.bottom) scrub=\(PlayerRenders.scrub)")
                .accessibilityIdentifier("renders")
        }
    }
}

struct MiniDemo: View {
    @Namespace private var ns
    @State private var playing = true
    @State private var open = false
    @State private var pos: Int64 = 83_000
    @State private var last = ""
    var body: some View {
        let s = PlayerState(ref: Fx.track(10, "Harbour lights"), source: "For you", playing: playing, starting: false, positionMs: pos, durationMs: 241_000, note: nil)
        TabView {
            Tab("Home", systemImage: "house") { NavigationStack { List(0..<40, id: \.self) { Text("Row \($0)") }.screenBackground().navigationTitle("Home") } }
            Tab("Search", systemImage: "magnifyingglass") { NavigationStack { Text("Search").screenBackground() } }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { MiniPlayer(s: s, onExpand: { open = true; last = "expand" }, onPlayPause: { playing.toggle(); last = "playPause" }, onPrevious: { last = "previous" }, onNext: { last = "next" }, onSeek: { pos = $0; last = "seek" }, namespace: ns) }
        .fullScreenCover(isPresented: $open) {
            PlayerScreen(s: s, onCollapse: { open = false }, onQueue: {}, onPrevious: {}, onPlayPause: { playing.toggle() }, onNext: {}, onSeek: { pos = $0 }, onRetry: {}, slots: Fx.slots, namespace: ns).environment(\.artStub, galleryArt)
        }
        .environment(\.sounding, playing).probe(last)
    }
}

struct QueueDemo: View {
    let many: Bool
    @State private var items: [TrackRef]
    @State private var shown = true
    @State private var last = ""
    init(many: Bool) { self.many = many; _items = State(initialValue: (0..<(many ? 30 : 6)).map { Fx.track($0 + 1, $0 == 3 ? "A track with a title long enough to need the whole row and then some more" : Fx.titles[$0 % 7], artist: "Marlow Quay") }) }
    var body: some View {
        Button("Queue") { shown = true }.sheet(isPresented: $shown) {
            QueueScreen(source: "For you", items: items, index: 2, onMove: { f, t in items.move(fromOffsets: IndexSet(integer: f), toOffset: t > f ? t + 1 : t); last = "move \(f) \(t)" },
                        onRemove: { i in items.remove(at: i); last = "remove \(i)" }, onClear: { last = "clear" })
                .environment(\.sounding, true).presentationDetents([.large])
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity).screenBackground().probe(last)
    }
}

struct MisfitDemo: View {
    @State private var last = ""
    var body: some View { ZStack { Color.clear.screenBackground(); MisfitDialog(ref: Fx.track(10, "Harbour lights"), onSend: { last = "send \($0 ?? "-")" }, onDismiss: { last = "dismiss" }) }.probe(last) }
}

struct AdminDemo: View {
    enum Kind { case plain, paused, connected, asking, noServer }
    let kind: Kind
    @State private var bg = false
    @State private var radio = RadioStart.popular
    @State private var last = ""
    init(_ kind: Kind) { self.kind = kind }
    var body: some View {
        let s = AdminState(hour: 312, day: 1_204, pausedUntil: kind == .paused ? Fx.now + 3_600_000 : 0, background: bg, version: "0.1.0 (1)", radio: radio)
        let sync: SyncUi? = kind == .plain || kind == .paused ? nil : SyncUi(line: kind == .connected ? "Connected. Last synced 4 min ago." : kind == .noServer ? "" : "Not connected", connected: kind == .connected, asking: kind == .asking, hasServer: kind != .noServer)
        NavigationStack {
            AdminScreen(s: s, now: Fx.now, onReset: { last = "reset" }, onBackground: { bg = $0; last = "background \($0)" }, onLogOut: { last = "logOut" }, onPretend429: { last = "429" },
                        onExport: { last = "export" }, onImport: { last = "import" }, sync: sync, onConnect: { last = "connect \($0.count)" }, onDisconnect: { last = "disconnect" }, onRadioStart: { radio = $0; last = "radio \($0.label)" })
        }
        .probe(last)
    }
}
#elseif DEBUG
import SwiftUI

// The package's macOS test build has no gallery: the pages use iOS-only presentation.
extension Gallery { static var pageScreens: [String: () -> AnyView] { [:] } }
#endif
