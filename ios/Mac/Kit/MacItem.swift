import BPData
import BPHost
import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// What a cover card and a table row are made of, whichever list they are in: a release as a list shows it.
struct MacItem: Identifiable, Equatable {
    let key: String, type: String
    let itemId: Int64, bandId: Int64, albumId: Int64
    /// The featured track; 0 where the list does not know it.
    var trackId: Int64 = 0
    let title: String, artist: String, artId: Int64
    var line = "", price = 0.0, currency = "", date: Int64 = 0, heard = false
    /// The list it is on, for the play it leads to.
    var origin = Origins.band
    /// A preorder, or a story with no track to play: nothing to play, queue or put on a playlist.
    var playable = true
    var id: String { key }

    /// A track on an album opens the album with the track marked, as the phone does.
    var page: Page { type == "t" && albumId > 0 ? .at(.album(type: "a", id: albumId, band: bandId, track: itemId)) : .at(.album(type: type, id: itemId, band: bandId, track: trackId)) }
    /// Made when it is drawn, not for every story of a list.
    var cost: String { priceText(price, currency) ?? "" }
    var bandPage: Page { .at(.band(bandId)) }
    var heart: HeartItem { HeartItem(key: key, type: type, id: itemId, bandId: bandId) }
    var shared: TrackRef { TrackRef(bandId: bandId, type: type, tralbumId: itemId, trackId: trackId, title: title, artist: artist, lead: true) }
    var seed: LikeSeed { .release(type: type, id: itemId, albumId: albumId, title: title, artist: artist) }
    var art: URL? { TrackRef.artUrl(artId, size: 16).flatMap(URL.init(string:)) }

    init(key: String, type: String, itemId: Int64, bandId: Int64, albumId: Int64 = 0, trackId: Int64 = 0, title: String, artist: String, artId: Int64) {
        self.key = key; self.type = type; self.itemId = itemId; self.bandId = bandId; self.albumId = albumId; self.trackId = trackId; self.title = title; self.artist = artist; self.artId = artId
    }

    /// The record a track that plays is on, for the player's Buy.
    init(playing ref: TrackRef) {
        self.init(key: ref.releaseKey, type: ref.type, itemId: ref.tralbumId, bandId: ref.bandId, albumId: ref.albumId, trackId: ref.trackId,
                  title: ref.type == "a" && !ref.album.isEmpty ? ref.album : ref.title, artist: ref.artist, artId: ref.artId)
    }
    /// One track of an album page, for its own Buy.
    init(track t: ReleaseTrack, of r: Release, bandId: Int64) {
        self.init(key: "t\(t.id)", type: "t", itemId: t.id, bandId: bandId, albumId: r.type == "a" ? r.id : r.albumId, trackId: t.id, title: t.title, artist: r.artist, artId: r.artId)
        origin = Origins.album
    }

    /// A story of the feed: its line is who bought it, as the prototype's `feedLine`.
    @MainActor init(_ r: FeedEntry.Row, _ app: AppModel) {
        let i = r.item
        self.init(key: i.key, type: i.type, itemId: i.itemId, bandId: i.bandId, albumId: i.albumId, trackId: i.featuredTrackId, title: i.title, artist: i.artist, artId: i.artId)
        line = FeedModel.story(i, app.followedFans, names: app.fanNames); price = i.price; currency = i.currency; origin = Origins.feed; date = i.newestStoryDate; heard = r.heard
        playable = i.featuredTrackId > 0 && !i.preorder
    }

    /// A release in an artist's or label's list.
    @MainActor init(_ b: BandItem, _ app: AppModel) {
        let r = b.release
        self.init(key: r.key, type: r.type, itemId: r.id, bandId: r.bandId, albumId: b.albumId, title: r.title, artist: r.artist, artId: r.artId)
        line = [r.type == "a" ? "Album" : "Track", Self.year(r.releasedAt)].compactMap { $0 }.joined(separator: " · "); date = r.releasedAt
        heard = Ranking.heard(r.key, b.albumId, app.heard)
    }
    /// A row of the collection, the wishlist or a fan's list.
    @MainActor init(_ r: CollectionRow, _ app: AppModel, origin o: String) {
        self.init(key: r.key, type: r.type, itemId: r.itemId, bandId: r.bandId, albumId: r.albumId, trackId: r.featuredTrackId, title: r.title, artist: r.artist, artId: r.artId)
        line = r.kind.isEmpty ? (r.type == "a" ? "Album" : "Track") : r.kind; price = r.purchasable ? r.price : 0; currency = r.currency; date = r.added; origin = o
        heard = Ranking.heard(r.key, r.albumId, app.heard); playable = r.featuredTrackId > 0 && !r.preorder
    }

    /// An album the server recommends: For you, a Like this list, a radio. `reason` is its own line where the list has none of its own.
    @MainActor init(_ r: RecRow, _ app: AppModel, origin o: String) {
        self.init(key: r.key, type: r.type, itemId: r.itemId, bandId: r.bandId, albumId: r.albumId, trackId: r.trackId, title: r.title, artist: r.artist, artId: r.artId)
        line = r.reason; origin = o; heard = Ranking.heard(r.key, r.albumId, app.heard); playable = r.drawable
    }
    private static func year(_ s: Int64) -> String? {
        guard s > 0 else { return nil }
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!
        return String(c.component(.year, from: Date(timeIntervalSince1970: Double(s))))
    }
}

extension TrackRef { var heart: HeartItem { HeartItem(key: "t\(trackId)", type: "t", id: trackId, bandId: bandId) } }

extension AppModel {
    /// A release's tracks for a press that needs them: its cached read, else one call at the press pace; Nil with the reason said.
    func tracks(_ i: MacItem, _ words: String) async -> [TrackRef]? {
        switch await Tracks.read(g.releases, i.type, i.itemId, i.bandId) {
        case .ok(let rel): return Tracks.refsOf(rel, bandId: i.bandId).map { var t = $0; t.queued = true; t.guest = guest; return t }
        case .fail(let f): say(failed(f, words)); return nil
        }
    }
    func addToPlaylist(_ i: MacItem) {
        Task {
            guard let refs = await tracks(i, "Couldn't open this"), !refs.isEmpty else { return }
            adding = .init(what: i.title, refs: refs.map { var t = $0; t.queued = false; return t })
        }
    }
    /// The release page's own address, read for this press and not kept (the same read as Copy link).
    func openOnBandcamp(_ i: MacItem) {
        Task {
            say("Getting the link…")
            let asked = note?.id
            let r = await Tracks.share(g.releases, i.shared)
            if note?.id == asked { note = nil }
            switch r {
            case .ok(let text): if let last = text.split(separator: "\n").last, let u = URL(string: String(last)), u.scheme == "https" { Native.open(u) } else { say("Couldn't open this on Bandcamp") }
            case .fail(let f): say(failed(f, "Couldn't open this on Bandcamp"))
            }
        }
    }
}

/// What a list of the server's albums adds to its items' menus: Not for me, and in a radio Doesn't belong. Set on the page with `.environment(\.recMenu, …)`; nothing by default.
struct MacRecMenu {
    var notForMe: ((MacItem) -> Void)?
    var misfit: ((MacItem) -> Void)?
}
extension EnvironmentValues { @Entry var recMenu = MacRecMenu() }

/// The menu of a cover or a row, by right-click and by •••: the same items (AC-17a).
struct MacItemMenu: View {
    let item: MacItem
    @Environment(\.recMenu) private var rec
    private let app = AppModel.shared
    private func queue(atEnd: Bool) { Playing.shared.addToQueue(type: item.type, id: item.itemId, bandId: item.bandId, title: item.title, origin: item.origin, atEnd: atEnd) }
    var body: some View {
        let owned = app.owned.contains(item.key)
        Button("Open") { app.nav.front.go(item.page) }
        Button("Open in a new tab") { app.nav.open(item.page) }
        Divider()
        Button("Play next") { queue(atEnd: false) }.disabled(!item.playable)
        Button("Add to the queue") { queue(atEnd: true) }.disabled(!item.playable)
        Button("Add to playlist") { app.addToPlaylist(item) }.disabled(!item.playable)
        Divider()
        if !owned {
            let on = app.wished.contains(item.key)
            Button(on ? "Remove from wishlist" : "Add to wishlist") { Playing.shared.press(item.heart) }
        }
        if let like = app.likeThis, MacPage.has(.at(.like(""))) { Button("More like this") { like(item.seed) } }
        if !item.heard { Button("Mark as heard") { app.markHeard(item.key) } }
        if !owned { Button("Buy…") { CartStore.shared.buying = item } } else { DownloadMenu(key: item.key) }
        Divider()
        Button("Copy link") { app.share(item.shared) }
        Button("Open on Bandcamp") { app.openOnBandcamp(item) }
        if rec.notForMe != nil || rec.misfit != nil {
            Divider()
            if let f = rec.notForMe { Button("Not for me") { f(item) } }
            if let f = rec.misfit { Button("Doesn't belong") { f(item) } }
        }
    }
}
