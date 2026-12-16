#if DEBUG
import BPLogic
import BPModel
import BPTheme
import Observation
import SwiftUI

/// What a gallery entry's closures did, said in one line a UI test can read (`log`), and the art and hearts a screen needs without a network.
@MainActor @Observable final class GLog {
    var text = ""
    func add(_ s: String) { text += (text.isEmpty ? "" : " | ") + s }
}

private struct GShell<C: View>: View {
    @State private var log = GLog()
    let content: (GLog) -> C
    var body: some View {
        NavigationStack { content(log) }
            .overlay(alignment: .topLeading) { Text(log.text).font(.system(size: 1)).foregroundStyle(.clear).accessibilityIdentifier("log").allowsHitTesting(false) }
            .environment(\.listArt, ListArtSource { id in
                let hue = Double((id * 47) % 360)
                return RadioCoverArt(id: id, kind: "Ambient", sub: "Drone", hue: hue).image(px: 160)
            })
            .environment(\.hearts, HeartUi(state: { _ in .off }, press: { _, n in log.add("heart \(n)") }))
            .environment(\.sounding, true)
    }
}

/// Made-up content for the list screens: no real band, no real fan.
enum LG {
    static let now: Int64 = 1_800_000_000
    static let names: [(String, String)] = [
        ("Salt Lamp Hours", "Mira Calder"), ("Harbour at Dusk", "The Slow Harbour"), ("Nine Rooms", "Oto Venn"), ("Paper Weather", "Lumen Parade"),
        ("Hollow Pines", "Hollow Pines"), ("An Unreasonably Long Title For A Record About Almost Nothing At All", "A Very Long Artist Name And The Quiet Ensemble"),
        ("Low Tide Radio", "Mira Calder"), ("Field Notes", "Oto Venn"), ("Glasswork", "Lumen Parade"), ("Evening Static", "The Slow Harbour"),
    ]

    static func feedItem(_ i: Int) -> FeedItem {
        let (t, a) = names[i % names.count]
        return FeedItem(key: "a\(100 + i)", type: "a", itemId: Int64(100 + i), bandId: Int64(10 + i % 4), albumId: Int64(100 + i), title: t, artist: a, artId: Int64(1 + i), featuredTrackId: Int64(900 + i),
                        price: 8, currency: "USD", purchasable: i != 3, preorder: false, supporters: 3 + i * 7, streamableTracks: 9, newestStoryDate: now - Int64(i) * 5_000,
                        kinds: i % 3 == 0 ? "nr" : "np", fans: i % 3 == 0 ? "" : "1,2,3", thumbs: i % 3 == 0 ? "" : "1:11,2:12,3:13", enriched: true, storyFans: "1,2,3")
    }
    static let feedItems = (0..<10).map { feedItem($0) }
    static let facts = Facts(nowSeconds: now, owned: ["a105"], heard: ["a103", "a104"], followedFans: [1], buyers: [:], playing: "a102")

    static let sceneRows = SceneGroup(rows: [SceneRow(id: "s1", label: "Dream pop", count: 12, on: true), SceneRow(id: "s2", label: "Tape loops", count: 7, on: false), SceneRow(id: "s3", label: "Field recordings", count: 4, on: false)], more: 3)
    static func scenes(_ log: GLog) -> SceneUi {
        SceneUi(group: sceneRows, press: { id in Task { @MainActor in log.add("scene \(id)") } }, none: { Task { @MainActor in log.add("scenes none") } }, expand: { Task { @MainActor in log.add("scenes more") } })
    }

    /// Spec 036: Albums start on, the choice kept in the demo's own state and said in the log.
    static func start(_ list: PickList, _ chosen: Start, connected: Bool = true, note: String? = nil, _ log: GLog, _ set: @escaping @MainActor (Start) -> Void) -> StartUi {
        StartUi(list: list, chosen: chosen, connected: connected, note: PickNote(note), onPick: { s in Task { @MainActor in log.add("start \(s.label)"); set(s) } })
    }

    static func collectionRow(_ i: Int, list: String) -> CollectionRow {
        let (t, a) = names[i % names.count]
        return CollectionRow(list: list, key: "a\(200 + i)", type: i % 4 == 3 ? "t" : "a", itemId: Int64(200 + i), bandId: Int64(10 + i % 4), albumId: i % 4 == 3 ? 0 : Int64(200 + i), artId: Int64(1 + i),
                             featuredTrackId: i == 2 ? 0 : Int64(800 + i), title: t, artist: a, supporters: 4 + i * 9, purchasable: i != 1, preorder: i == 4, trackCount: 8 + i, price: 7, currency: "USD",
                             added: now - Int64(i) * 86_400 * 3, position: Int64(i), fetchedAt: now, kind: i % 4 == 3 ? "Track" : "Album")
    }
    static func collection(_ tab: CollectionTab, rows: Int = 8, status: Status = .ready, sel: ListSelection = ListSelection(), note: TasteNote = TasteNote(), reading: Reading? = nil,
                           slow: Reading? = nil, more: Int = 0, scenes: SceneUi? = nil, whole: Bool = true, ownedAll: Bool = false, start: StartUi? = nil) -> CollectionState {
        let all = (0..<rows).map { collectionRow($0, list: tab == .owned ? "owned" : "wish") }
        let r = ListRanking.rank(all, sel, Known(owned: ownedAll ? Set(all.map(\.key)) : []))
        return CollectionState(tab: tab, rows: r.items, held: rows, total: rows, counts: r.counts, selection: sel, status: status, reading: reading, slow: slow, moreToRead: more, taste: note, whole: whole, scenes: scenes, start: start)
    }

    static func release(_ i: Int) -> BandRelease {
        let (t, a) = names[i % names.count]
        return BandRelease(key: "a\(300 + i)", type: i % 5 == 4 ? "t" : "a", id: Int64(300 + i), title: t, artist: a, artId: Int64(1 + i), bandId: Int64(10 + i % 4), releasedAt: 1_700_000_000 - Int64(i) * 20_000_000)
    }
    static func band(label: Bool, releases: Int = 7) -> Band {
        Band(id: 10, name: label ? "Quiet Ensemble Records" : "Mira Calder", location: label ? "" : "Lisbon, Portugal", imageId: 40, kind: label ? .label : .artist,
             roster: label ? [RosterBand(bandId: 11, name: "Oto Venn"), RosterBand(bandId: 12, name: "Lumen Parade"), RosterBand(bandId: 13, name: "Hollow Pines"), RosterBand(bandId: 14, name: "The Slow Harbour")] : [],
             releases: (0..<releases).map { release($0) })
    }
    static func bandState(label: Bool, status: Status = .ready, releases: Int = 7, sel: ListSelection = ListSelection(), nothing: Bool = false, slow: Reading? = nil, more: Int = 0, scenes: SceneUi? = nil, ownedAll: Bool = false, start: StartUi? = nil) -> BandState {
        let b = band(label: label, releases: releases)
        let items = b.releases.map { BandItem(release: $0) }
        let r = ListRanking.rank(items, sel, Known(owned: ownedAll ? Set(items.map(\.key)) : []))
        return BandState(band: b, label: label ? nil : "Quiet Ensemble Records", status: status, rows: nothing ? [] : r.items, held: items.count, counts: r.counts, selection: sel, owned: ["a301", "a303"], slow: slow, moreToRead: more, scenes: scenes, start: start)
    }

    static func recRow(_ i: Int) -> RecRow {
        let (t, a) = names[i % names.count]
        return RecRow(rank: i, albumId: Int64(400 + i), bandId: Int64(10 + i % 4), title: t, artist: a, artId: Int64(1 + i), trackId: Int64(700 + i),
                      reason: i % 2 == 0 ? "\(3 + i) fans like you bought this" : "Because you own \(names[(i + 1) % names.count].0)", isNew: i == 1)
    }
    static func recs(_ heading: String, rows: Int = 7, heardAll: Bool = false, sel: RecSelection = RecSelection(), standing: RecStanding = RecStanding(note: "Built last night", list: true), order: RecOrder? = nil,
                     taste: TasteNote = TasteNote(), choices: [String]? = nil, scenes: SceneUi? = nil, drawable: Int? = nil, start: StartUi? = nil) -> RecsState {
        let all = (0..<rows).map { recRow($0) }
        let v = Recs.view(all, sel, RecFacts(mine: [], heard: heardAll ? Set(all.map(\.key)) : ["a403"], playing: heardAll ? nil : "a401"))
        return RecsState(heading: heading, standing: standing, view: drawable.map { RecView(rows: v.rows, total: v.total, drawable: $0, counts: v.counts) } ?? v, selection: sel, key: heading, order: order, taste: taste, choices: choices, chosen: 0, scenes: scenes, start: start)
    }

    static let playlists = [("Late night", 14), ("Walking", 31), ("Rainy day", 1), ("Songs to learn", 62), ("Wedding", 9), ("A playlist with a name that runs well past the end of one line", 120)]
        .enumerated().map { PlaylistSummary(id: "p\($0.offset)", name: $0.element.0, count: $0.element.1, lastAddedAt: now - Int64($0.offset) * 100, createdAt: now - 10_000, rank: nil) }
    static func playlistTracks(_ n: Int) -> [PlaylistTrack] {
        (0..<n).map { i in
            PlaylistTrack(playlistId: "p0", trackId: Int64(500 + i), bandId: Int64(10 + i % 4), type: "t", tralbumId: Int64(300 + i), title: names[i % names.count].0, artist: names[i % names.count].1,
                          album: "Salt Lamp Hours", artId: Int64(1 + i), position: i, addedAt: now)
        }
    }
    static func fanRows(_ n: Int) -> [CollectionRow] { (0..<n).map { collectionRow($0, list: "fan") } }
}

// MARK: - Entries

private struct FeedDemo: View {
    var status: Status = .ready
    var items = LG.feedItems
    var sel = Selection(range: .all)
    var walk: Walk? = nil
    var playing: String? = "a102"
    var scenes = false
    var taste = TasteNote()
    var gap = false
    var open = false
    var allHeard = false
    @State private var selection: Selection
    @State private var feedSwitch = 0
    let log: GLog
    init(log: GLog, status: Status = .ready, items: [FeedItem] = LG.feedItems, sel: Selection = Selection(range: .all), walk: Walk? = nil, playing: String? = "a102", scenes: Bool = false, taste: TasteNote = TasteNote(), gap: Bool = false, open: Bool = false, allHeard: Bool = false) {
        self.allHeard = allHeard; self.log = log; self.status = status; self.items = items; self.walk = walk; self.playing = playing; self.scenes = scenes; self.taste = taste; self.gap = gap; self.open = open
        _selection = State(initialValue: sel)
    }
    private var facts: Facts {
        var f = LG.facts
        if allHeard { f.heard = Set(items.map(\.key)); f.playing = nil }
        return f
    }
    var body: some View {
        let runs = gap ? [FeedRun(id: 1, newest: LG.now, oldest: LG.now - 20_000), FeedRun(id: 2, newest: LG.now - 400_000, oldest: LG.now - 500_000)] : []
        let v = FeedModel.view(items, runs, selection, facts)
        FeedScreen(s: FeedState(view: v, age: "Updated 4 min ago", status: status, selection: selection, fanNames: [1: "Ada", 2: "Ben", 3: "Cleo Whitlock-Anderson"], fanImages: [1: 11, 2: 12, 3: 13], walk: walk, taste: taste, scenes: scenes ? LG.scenes(log) : nil),
                   playing: playing, starting: nil, onRefresh: { log.add("refresh") }, onSelect: { f in selection = f(selection) }, onRebuild: { log.add("rebuild") }, onStop: { log.add("stop") },
                   onOpen: { log.add("open \($0.item.title)") }, onPlay: { log.add("play \($0.item.title)") }, onLoad: { log.add("load \($0.id)") }, onShare: { log.add("share \($0.item.title)") },
                   onMarkHeard: { log.add("heard \($0.item.title)") }, onRetry: { log.add("retry") }, onLike: { log.add("like \($0.item.title)") }, onTasteRetry: { log.add("taste retry") },
                   header: AnyView(SegmentedControl(["Feed", "For you"], selection: $feedSwitch).padding(.top, 4)))
    }
}

private struct RecsDemo: View {
    let log: GLog
    var s: RecsState
    var title: String? = nil
    var head: AnyView? = nil
    var swipe = true
    var heardAll = false
    @State private var selection: RecSelection
    init(log: GLog, s: RecsState, title: String? = nil, head: AnyView? = nil, swipe: Bool = true, heardAll: Bool = false) { self.heardAll = heardAll; self.log = log; self.s = s; self.title = title; self.head = head; self.swipe = swipe; _selection = State(initialValue: s.selection) }
    var body: some View {
        var st = s
        let _ = { st = LG.recs(s.heading, rows: 7, heardAll: heardAll, sel: selection, standing: s.standing, order: s.order, taste: s.taste, choices: s.choices, scenes: s.scenes, drawable: s.view.drawable, start: s.start) }()
        RecsScreen(s: st, playing: "a401", starting: nil, onRetry: { log.add("retry") }, onSelect: { f in selection = f(selection) }, onOpen: { log.add("open \($0.title)") }, onPlay: { log.add("play \($0.title)") },
                   onQueue: { log.add("queue \($0.title)") }, onMarkHeard: { log.add("heard \($0.title)") }, onHide: swipe ? { r in log.add("hide \(r.title)"); return true } : nil,
                   onLike: { log.add("like \($0.title)") }, onOrder: { log.add("order taste \($0)") }, onTasteRetry: { log.add("taste retry") }, onShare: { log.add("share \($0.title)") },
                   onChoose: { log.add("choose \($0)") }, title: title, header: title == nil ? nil : AnyView(SegmentedControl(["Feed", "For you"], selection: .constant(1)).padding(.top, 4)), head: head)
    }
}

private struct CollectionDemo: View {
    let log: GLog
    var tab: CollectionTab
    var rows = 8
    var status: Status = .ready
    var reading: Reading? = nil
    var slow: Reading? = nil
    var more = 0
    var scenes = false
    var taste = TasteNote()
    var likes = true
    var ownedAll = false
    var withStart = false
    @State private var sel: ListSelection
    @State private var seg: Int
    @State private var chosen = Start.featured
    init(log: GLog, tab: CollectionTab, rows: Int = 8, status: Status = .ready, sel: ListSelection = ListSelection(), reading: Reading? = nil, slow: Reading? = nil, more: Int = 0, scenes: Bool = false, taste: TasteNote = TasteNote(), likes: Bool = true, ownedAll: Bool = false, withStart: Bool = false) {
        self.withStart = withStart; self.ownedAll = ownedAll; self.log = log; self.tab = tab; self.rows = rows; self.status = status; self.reading = reading; self.slow = slow; self.more = more; self.scenes = scenes; self.taste = taste; self.likes = likes
        _sel = State(initialValue: sel); _seg = State(initialValue: tab == .owned ? 0 : 1)
    }
    var body: some View {
        CollectionScreen(s: LG.collection(tab, rows: rows, status: status, sel: sel, note: taste, reading: reading, slow: slow, more: more, scenes: scenes ? LG.scenes(log) : nil, ownedAll: ownedAll, start: withStart ? LG.start(.owned, chosen, log) { chosen = $0 } : nil), playing: "a201", starting: nil,
                         onSelect: { f in sel = f(sel) }, onStop: { log.add("stop") }, onReadNext: { log.add("read next") }, onRetry: { log.add("retry") },
                         onOpen: { log.add("open \($0.title)") }, onPlay: { log.add("play \($0.title)") }, onArtist: { log.add("artist \($0.artist)") },
                         onLike: likes ? { log.add("like \($0.title)") } : nil, onShare: { log.add("share \($0.title)") }, onTasteRetry: { log.add("taste retry") },
                         header: AnyView(SegmentedControl(["Owned", "Wishlist", "Playlists", "Following"], selection: $seg).padding(.top, 4)))
    }
}

private struct BandDemo: View {
    let log: GLog
    var label: Bool
    var status: Status = .ready
    var releases = 7
    var nothing = false
    var slow: Reading? = nil
    var more = 0
    var scenes = false
    var ownedAll = false
    var withStart = false
    @State private var sel: ListSelection
    @State private var chosen = Start.featured
    init(log: GLog, label: Bool, status: Status = .ready, releases: Int = 7, sel: ListSelection = ListSelection(), nothing: Bool = false, slow: Reading? = nil, more: Int = 0, scenes: Bool = false, ownedAll: Bool = false, withStart: Bool = false) {
        self.withStart = withStart; self.ownedAll = ownedAll; self.log = log; self.label = label; self.status = status; self.releases = releases; self.nothing = nothing; self.slow = slow; self.more = more; self.scenes = scenes; _sel = State(initialValue: sel)
    }
    var body: some View {
        BandScreen(s: LG.bandState(label: label, status: status, releases: releases, sel: sel, nothing: nothing, slow: slow, more: more, scenes: scenes ? LG.scenes(log) : nil, ownedAll: ownedAll, start: withStart ? LG.start(.artist, chosen, note: PickNote.noneYet, log) { chosen = $0 } : nil), playing: "a301", starting: nil,
                   onPlayAll: { log.add("play all") }, onSelect: { f in sel = f(sel) }, onStop: { log.add("stop") }, onReadNext: { log.add("read next") }, onRetry: { log.add("retry") },
                   onOpen: { log.add("open \($0.title)") }, onPlay: { log.add("play \($0.title)") }, onArtist: { log.add("roster \($0.name)") }, onReleaseArtist: { log.add("artist \($0.artist)") },
                   onLike: { log.add("like page") }, onLikeRelease: { log.add("like \($0.title)") }, onShare: { log.add("share \($0.title)") }, rosterArt: label ? [11: 41, 12: 42, 13: 43, 14: 44] : [:])
    }
}

private struct FanDemo: View {
    let log: GLog
    var rows = 6
    var status: Status = .ready
    var more = false
    var reading: Int? = nil
    var total = 0
    @State private var sel: ListSelection
    init(log: GLog, rows: Int = 6, status: Status = .ready, more: Bool = false, reading: Int? = nil, total: Int = 0, sel: ListSelection = ListSelection()) {
        self.log = log; self.rows = rows; self.status = status; self.more = more; self.reading = reading; self.total = total; _sel = State(initialValue: sel)
    }
    var body: some View {
        let all = LG.fanRows(rows)
        let r = ListRanking.rank(all, sel, Known())
        FanPageScreen(s: FanPageState(name: "Cleo Whitlock-Anderson", username: "cleo_w", imageId: 50, rows: r.items, status: status, more: more, held: rows, counts: r.counts, selection: sel, reading: reading, total: total),
                      playing: "a201", starting: nil, now: LG.now * 1000, onFollow: { log.add("follow") }, onOpen: { log.add("open \($0.title)") }, onPlay: { log.add("play \($0.title)") },
                      onMore: { log.add("more") }, isHeard: { $0.key == "a203" }, onSelect: { f in sel = f(sel) }, onPlayAll: { log.add("play all") }, onShare: { log.add("share \($0.title)") },
                      onMarkHeard: { log.add("heard \($0.title)") }, onLike: { log.add("like \($0.title)") }, onStop: { log.add("stop") })
    }
}

private struct FollowDemo: View {
    let log: GLog
    var n = 6
    var status: Status = .ready
    @State private var order = FollowOrder.followed
    @State private var seg = 3
    var body: some View {
        let bands = (0..<n).map { FollowedBandRow(bandId: Int64(10 + $0), name: LG.names[$0 % LG.names.count].1, imageId: Int64(40 + $0), followedAt: LG.now - Int64($0) * 1000, position: $0) }
        FollowingScreen(s: FollowingState(bands: bands, order: order, reversed: false, status: status, reading: status == .loading), onOrder: { order = $0; log.add("order \($0.label)") }, onStop: { log.add("stop") },
                        onReadNext: { log.add("read next") }, onRetry: { log.add("retry") }, onOpen: { log.add("open \($0.name)") },
                        header: AnyView(SegmentedControl(["Owned", "Wishlist", "Playlists", "Following"], selection: $seg).padding(.top, 4)))
    }
}

private struct PlaylistsDemo: View {
    let log: GLog
    var all = LG.playlists
    @State private var list: [PlaylistSummary]
    @State private var seg = 2
    init(log: GLog, all: [PlaylistSummary] = LG.playlists) { self.log = log; self.all = all; _list = State(initialValue: all) }
    var body: some View {
        PlaylistsScreen(all: list, onCreate: { log.add("create \($0)") }, onOpen: { log.add("open \($0.name)") }, onRename: { log.add("rename \($0.name) \($1)") },
                        onDelete: { log.add("delete \($0.name)") }, onPin: { ids in log.add("pin \(ids.joined(separator: ","))"); list = ids.compactMap { id in list.first { $0.id == id } } + list.filter { !ids.contains($0.id) } },
                        header: AnyView(SegmentedControl(["Owned", "Wishlist", "Playlists", "Following"], selection: $seg).padding(.top, 4)))
    }
}

private struct PlaylistDemo: View {
    let log: GLog
    var name: String? = "Late night"
    var n = 6
    var loading = false
    @State private var tracks: [PlaylistTrack]
    init(log: GLog, name: String? = "Late night", n: Int = 6, loading: Bool = false) { self.log = log; self.name = name; self.n = n; self.loading = loading; _tracks = State(initialValue: LG.playlistTracks(n)) }
    var body: some View {
        PlaylistScreen(name: name, tracks: tracks, playingTrack: 501, starting: "t502", onPlay: { log.add("play \($0)") },
                       onMove: { a, b in log.add("move \(a) \(b)"); tracks.insert(tracks.remove(at: a), at: b) }, onRemove: { t in log.add("remove \(t.title)"); tracks.removeAll { $0.trackId == t.trackId } },
                       onRename: { log.add("rename \($0)") }, onDelete: { log.add("delete") }, loading: loading, unplayable: [503: "Unavailable"], onArtist: { log.add("artist \($0.artist)") }, onLike: { log.add("like \($0.title)") })
    }
}

private struct AddDemo: View {
    let log: GLog
    var all = LG.playlists
    var needed = 3
    @State private var note: TideNote?
    @State private var holding: [String: Int] = ["p0": 3, "p1": 1]
    var body: some View {
        Color.clear.sheet(isPresented: .constant(true)) {
            AddToPlaylistSheet(what: "Salt Lamp Hours", all: all, holding: holding, needed: needed, onToggle: { p in log.add("toggle \(p.name)"); holding[p.id] = (holding[p.id] ?? 0) >= needed ? 0 : needed; note = TideNote("Added to \(p.name)", action: "Undo") { log.add("undo") } },
                               onCreate: { log.add("create \($0)") }, note: $note)
        }
        .screenBackground()
    }
}

private struct SheetDemo: View {
    let log: GLog
    var recs = false
    /// Spec 036: the list whose "Albums start on" the sheet shows; nil, none (a radio's own sheet).
    var list: PickList? = nil
    var connected = true
    var note: String? = nil
    @State private var sel = Selection(range: .all)
    @State private var rsel = RecSelection()
    @State private var chosen: Start?
    init(log: GLog, recs: Bool = false, list: PickList? = nil, connected: Bool = true, note: String? = nil, chosen: Start? = nil) {
        self.log = log; self.recs = recs; self.list = list; self.connected = connected; self.note = note; _chosen = State(initialValue: chosen)
    }
    private var start: StartUi? { list.map { l in LG.start(l, chosen ?? l.default, connected: connected, note: note, log) { chosen = $0 } } }
    var body: some View {
        Color.clear.sheet(isPresented: .constant(true)) {
            if recs {
                RecSheet(s: LG.recs("Like Salt Lamp Hours", sel: rsel, order: connected ? RecOrder() : nil, scenes: LG.scenes(log), start: start), onSelect: { f in rsel = f(rsel) }, onOrder: { log.add("order taste \($0)") }, onTasteRetry: {}, onChoose: { log.add("choose \($0)") })
            } else {
                FeedFilterSheet(s: FeedState(view: FeedModel.view(LG.feedItems, [], sel, LG.facts), age: "", status: .ready, selection: sel, fanNames: [1: "Ada", 2: "Ben", 3: "Cleo Whitlock-Anderson"], fanImages: [1: 11, 2: 12, 3: 13], scenes: LG.scenes(log), start: start),
                                onSelect: { f in sel = f(sel) }, onRebuild: { log.add("rebuild") }, onStop: {}, onTasteRetry: {})
            }
        }
        .screenBackground()
    }
}

private func radio(_ playing: Bool) -> AnyView {
    let place = Place(kind: Kind(name: "Ambient", group: "Listening", hue: 222), sub: "Drone")
    return AnyView(RadioHead(h: SceneHit(id: 77, name: "Dream pop and tape loops", sentence: "Soft guitars, tape hiss and rooms with the windows open.", mine: true, count: 12, place: place),
                             air: OnAir(playing: playing ? 77 : nil, place: place), onKind: {}, onPlay: {}))
}

private let busy = RecStanding(note: nil, list: false, loading: true)

extension Gallery {
    static var listScreens: [String: () -> AnyView] {
        func g<C: View>(_ f: @escaping (GLog) -> C) -> () -> AnyView { { AnyView(GShell(content: f)) } }
        return [
            "Feed": g { FeedDemo(log: $0, gap: true, open: false) },
            "Feed-scenes": g { FeedDemo(log: $0, scenes: true) },
            "Feed-taste": g { FeedDemo(log: $0, taste: TasteNote(line: "Scored 42 of 120. Reading the rest.", retry: true)) },
            "Feed-walk": g { FeedDemo(log: $0, walk: Walk(done: 3, of: 45)) },
            "Feed-empty": g { FeedDemo(log: $0, items: []) },
            "Feed-loading": g { FeedDemo(log: $0, status: .loading, items: []) },
            "Feed-failed": g { FeedDemo(log: $0, status: .failed, items: []) },
            "Feed-noconnection": g { FeedDemo(log: $0, status: .noConnection(slow: false), items: LG.feedItems) },
            "Feed-nothing": g { FeedDemo(log: $0, sel: Selection(range: .all, unheardOnly: true, albumsOnly: true), allHeard: true) },
            "Feed-short": g { FeedDemo(log: $0, items: Array(LG.feedItems.prefix(3)), playing: nil) },
            "Feed-filters": g { SheetDemo(log: $0) },
            "For-you-filters": g { SheetDemo(log: $0, recs: true) },
            "Like-this-start": g { SheetDemo(log: $0, recs: true, list: .like) },
            "Like-this-start-offline": g { SheetDemo(log: $0, recs: true, list: .like, connected: false, note: PickNote.noneYet, chosen: .featured) },
            "Feed-start": g { SheetDemo(log: $0, list: .feed) },
            "For-you": g { RecsDemo(log: $0, s: LG.recs("For you"), title: "Feed") },
            "For-you-loading": g { RecsDemo(log: $0, s: LG.recs("For you", rows: 0, standing: RecStanding(note: "Loading…", list: false, loading: true)), title: "Feed") },
            "For-you-failed": g { RecsDemo(log: $0, s: LG.recs("For you", rows: 0, standing: RecStanding(note: "Couldn't load your list", list: false, retry: true)), title: "Feed") },
            "For-you-nothing": g { RecsDemo(log: $0, s: LG.recs("For you", heardAll: true, sel: RecSelection(unheardOnly: true), drawable: 7), title: "Feed", heardAll: true) },
            "For-you-notconnected": g { RecsDemo(log: $0, s: LG.recs("For you", rows: 0, standing: RecStanding(note: "Connect to the server to see your list", list: false)), title: "Feed") },
            "Like-this": g { RecsDemo(log: $0, s: LG.recs("Like Salt Lamp Hours", standing: RecStanding(note: "Fans also bought", list: true, retry: true), order: RecOrder(), taste: TasteNote(line: "Scored 5 of 7."), scenes: LG.scenes($0)), swipe: false) },
            "Like-this-asking": g { RecsDemo(log: $0, s: LG.recs("Like Salt Lamp Hours", rows: 0, standing: RecStanding(note: "Finding similar…", list: false, loading: true)), swipe: false) },
            "Radio-page": g { RecsDemo(log: $0, s: LG.recs("Dream pop and tape loops", standing: RecStanding(note: nil, list: true), choices: ["Most supporters", "Newest", "Random"]), head: radio(false)) },
            "Radio-page-playing": g { RecsDemo(log: $0, s: LG.recs("Dream pop and tape loops", standing: RecStanding(note: nil, list: true), choices: ["Most supporters", "Newest", "Random"]), head: radio(true)) },
            "Collection-Owned": g { CollectionDemo(log: $0, tab: .owned) },
            "Collection-Owned-start": g { CollectionDemo(log: $0, tab: .owned, withStart: true) },
            "Collection-Owned-scenes": g { CollectionDemo(log: $0, tab: .owned, scenes: true) },
            "Collection-Owned-reading": g { CollectionDemo(log: $0, tab: .owned, rows: 3, status: .loading, reading: Reading(done: 300, of: 1646)) },
            "Collection-Owned-slow": g { CollectionDemo(log: $0, tab: .owned, slow: Reading(done: 120, of: 312), taste: TasteNote(line: "Asking for your scores…", asking: true)) },
            "Collection-Owned-more": g { CollectionDemo(log: $0, tab: .owned, more: 800) },
            "Collection-Owned-empty": g { CollectionDemo(log: $0, tab: .owned, rows: 0) },
            "Collection-Owned-failed": g { CollectionDemo(log: $0, tab: .owned, rows: 0, status: .failed) },
            "Collection-Owned-nothing": g { CollectionDemo(log: $0, tab: .owned, sel: ListSelection(notOwned: true), ownedAll: true) },
            "Collection-Wishlist": g { CollectionDemo(log: $0, tab: .wishlist) },
            "Collection-Wishlist-empty": g { CollectionDemo(log: $0, tab: .wishlist, rows: 0) },
            "Collection-Wishlist-noconnection": g { CollectionDemo(log: $0, tab: .wishlist, status: .noConnection(slow: true), likes: false) },
            "Collection-Playlists": g { PlaylistsDemo(log: $0) },
            "Collection-Playlists-few": g { PlaylistsDemo(log: $0, all: Array(LG.playlists.prefix(2))) },
            "Collection-Playlists-empty": g { PlaylistsDemo(log: $0, all: []) },
            "Collection-Following": g { FollowDemo(log: $0) },
            "Collection-Following-empty": g { FollowDemo(log: $0, n: 0) },
            "Collection-Following-loading": g { FollowDemo(log: $0, n: 0, status: .loading) },
            "Playlist": g { PlaylistDemo(log: $0) },
            "Playlist-empty": g { PlaylistDemo(log: $0, n: 0) },
            "Playlist-loading": g { PlaylistDemo(log: $0, loading: true) },
            "Playlist-gone": g { PlaylistDemo(log: $0, name: nil) },
            "Add-to-playlist": g { AddDemo(log: $0) },
            "Add-to-playlist-empty": g { AddDemo(log: $0, all: []) },
            "Artist": g { BandDemo(log: $0, label: false) },
            "Artist-start": g { BandDemo(log: $0, label: false, withStart: true) },
            "Artist-scenes": g { BandDemo(log: $0, label: false, scenes: true) },
            "Artist-loading": g { BandDemo(log: $0, label: false, status: .loading, releases: 0) },
            "Artist-nothing": g { BandDemo(log: $0, label: false, sel: ListSelection(notOwned: true), ownedAll: true) },
            "Label": g { BandDemo(log: $0, label: true) },
            "Fan-page": g { FanDemo(log: $0, more: true) },
            "Fan-page-loading": g { FanDemo(log: $0, rows: 0, status: .loading, reading: 180, total: 412) },
            "Fan-page-empty": g { FanDemo(log: $0, rows: 0) },
            "Fan-page-failed": g { FanDemo(log: $0, rows: 0, status: .failed) },
        ]
    }
}
#endif
