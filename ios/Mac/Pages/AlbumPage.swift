import BPData
import BPHost
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

/// An album or a track (039 AC-42): the phone's AlbumPage press for press, drawn as the prototype's hero and track table.
struct AlbumPage: View {
    let tab: TabState, type: String, id: Int64, band: Int64, track: Int64
    private let app = AppModel.shared, p = Playing.shared
    @Environment(\.windowWidth) private var window
    @State private var release: Release?
    @State private var status = Status.loading
    @State private var buy = false

    /// The album refreshes on open: the cache draws at once, Bandcamp's answer replaces it.
    private func load() async {
        status = .loading
        let g = app.g
        if let row = await g.db.cache.release("\(type)\(id)"), let held = try? JSONDecoder().decode(Release.self, from: Data(row.projection.utf8)) { release = held }
        switch await Releases.fetch(g.press, type: type, id: id, bandId: band) {
        case .fail(let f): if !Task.isCancelled { status = app.status(f) }
        case .ok(let body):
            switch Releases.parse(body) {
            case .ok(let rel):
                if let d = try? JSONEncoder().encode(rel) { await g.db.cache.putRelease(ReleaseRow(key: rel.key, projection: String(decoding: d, as: UTF8.self), fetchedAt: nowMs())) }
                release = await Tracks.wholeOf(g.releases, rel, bandId: band)
                status = .ready
            case .fail: status = .changed
            }
        }
    }
    private func refs(_ r: Release) -> [TrackRef] { Tracks.refsOf(r, bandId: r.bandId > 0 ? r.bandId : band) }
    private var bandId: Int64 { release.map { $0.bandId > 0 ? $0.bandId : band } ?? band }

    var body: some View {
        MacScroll(tab: tab, ready: release != nil) {
            if let r = release { hero(r); if buy { BuySection(item: item(r)) } }
        } tools: {
            EmptyView()
        } content: {
            if let r = release {
                MacStatus(status: status, failed: "Couldn't refresh", retry: { Task { await load() } })
                VStack(spacing: 0) { ForEach(r.tracks, id: \.id) { row(r, $0) } }.padding(.bottom, 56)
                VStack(alignment: .leading, spacing: 44) {
                    BuyerShelf(type: r.type, id: r.id)
                    ArtistShelf(bandId: bandId, name: r.artist, but: [r.key, "a\(r.albumId)"])
                    LikeShelf(item: item(r))
                }
            } else if status != .loading, status != .ready { MacEmpty(title: statusText(status, "This release can't be opened right now") ?? "", action: "Try again") { Task { await load() } } }
            else if release == nil { MacEmpty(title: "Opening…", action: nil) {} }
        }
        .names(.at(.album(type: type, id: id, band: band, track: track)), release?.title ?? "Album", art: release.flatMap { TrackRef.artUrl($0.artId, size: 16) }.flatMap(URL.init(string:)))
        .task { if release == nil || status != .ready { await load() } }
        .onChange(of: release?.key, initial: true) { if let r = release { DownloadStore.shared.knows(r.key, seconds: r.tracks.reduce(0) { $0 + $1.duration }) } }
    }
    private func item(_ r: Release) -> MacItem {
        var i = MacItem(key: r.key, type: r.type, itemId: r.id, bandId: bandId, albumId: r.albumId, trackId: r.featuredTrackId, title: r.title, artist: r.artist, artId: r.artId)
        i.price = r.purchasable ? r.price ?? 0 : 0; i.currency = r.currency ?? ""; i.origin = Origins.album
        return i
    }

    private func hero(_ r: Release) -> some View {
        let art: CGFloat = window < Mac.narrow ? 150 : 196, owned = app.owned.contains(r.key), playing = p.ref?.releaseKey == r.key, sounding = playing && p.sounding
        let facts = [r.label.isEmpty || r.label == r.artist ? nil : r.label,
                     r.releaseDate > 0 ? Date(timeIntervalSince1970: Double(r.releaseDate)).formatted(.dateTime.month(.abbreviated).day().year()) : nil,
                     Lists.tracks(r.tracks.count), "\(max(1, Int((r.tracks.reduce(0) { $0 + $1.duration } / 60).rounded()))) min"].compactMap { $0 }.joined(separator: " · ")
        return HStack(alignment: .bottom, spacing: 28) {
            Art(TrackRef.artUrl(r.artId, size: 16).flatMap(URL.init(string:)), radius: 18, size: art)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 4) {
                    Text(r.type == "a" ? "Album" : "Track")
                    if r.type == "t", r.albumId > 0 { Text("from"); MacLink("its album", color: Tide.accent, to: .at(.album(type: "a", id: r.albumId, band: bandId))) }
                    if owned { Text("· Owned").foregroundStyle(Tide.accent) }
                }
                .mac(.body).foregroundStyle(Tide.textMuted)
                Text(r.title).mac(.hero).lineLimit(3).fixedSize(horizontal: false, vertical: true).padding(.top, 6).padding(.bottom, 10).accessibilityAddTraits(.isHeader)
                MacLink(r.artist, .title, color: Tide.accent, to: .at(.band(bandId)))
                Text(facts).mac(.body).foregroundStyle(Tide.textMuted).padding(.top, 6)
                MacFlow(gap: 8) {
                    MacButton(sounding ? "Pause" : "Play", icon: sounding ? .pause : .play, main: true, big: true) { if p.carriesOn(r.key) { p.toggle() } else { p.playInQueue(refs(r), "Playing \(r.title)", "track\(r.tracks.first?.id ?? 0)") } }
                    BuyButton(item: item(r), open: $buy)
                    DownloadMany(items: [item(r)], big: true)
                    if !owned {
                        let on = p.heart(r.key) == .on
                        MacButton("Wishlist", icon: on ? .heartFilled : .heart, on: on, big: true) { p.press(HeartItem(key: r.key, type: r.type, id: r.id, bandId: bandId)) }
                    }
                    MacButton("Playlist", icon: .playlistAdd, big: true) { let l = refs(r); if !l.isEmpty { app.adding = .init(what: r.title, refs: l) } }
                    if let like = app.likeThis, MacPage.has(.at(.like(""))) { MacButton("More like this", icon: .moreLike, big: true) { like(.release(type: r.type, id: r.id, albumId: r.albumId, title: r.title, artist: r.artist)) } }
                    FollowButton(bandId: bandId, name: r.artist, big: true)
                }
                .padding(.top, 16)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.bottom, 32)
    }

    /// A track: number or wave, title, length; the buttons of a row show with the mouse over it. A track that cannot stream is off, and says why.
    private func row(_ r: Release, _ tr: ReleaseTrack) -> some View {
        TrackRow(release: r, track: tr, bandId: bandId, highlight: tr.id == (track > 0 ? track : type == "t" ? id : 0))
    }
}

private struct TrackRow: View {
    let release: Release, track: ReleaseTrack, bandId: Int64, highlight: Bool
    @State private var over = false
    private let app = AppModel.shared, p = Playing.shared
    var body: some View {
        let r = release, tr = track
        let ref = Tracks.refsOf(r, bandId: bandId).first { $0.trackId == tr.id }
        let playing = p.ref?.trackId == tr.id && p.ref?.releaseKey == r.key, sounding = playing && p.sounding, starting = p.starting == "track\(tr.id)", shown = over || playing
        let wished = app.wished.contains("t\(tr.id)")
        MacColumns(cols: [.fixed(30), .share(1, min: 160), .fixed(56), .fixed(164)], gap: 12).callAsFunction {
            Group { if sounding { Wave(playing: true) } else { Text("\(max(tr.num, 1))").mac(.number).foregroundStyle(Tide.textMuted) } }.frame(maxWidth: .infinity)
            Button { play(r, tr) } label: {
                HStack(spacing: 10) {
                    Text(tr.title).mac(.body).foregroundStyle(playing ? Tide.accent : tr.streamable ? Tide.text : Tide.textMuted).lineLimit(1)
                    if !tr.streamable { Text(r.preorder ? "Preorder" : "Unavailable").mac(.tiny).foregroundStyle(Tide.textMuted) }
                    if wished { HStack(spacing: 5) { TideIcon(.heartFilled, size: 13); Text("Wishlisted").mac(.tiny) }.foregroundStyle(Tide.accent) }
                    if starting { Text("…").foregroundStyle(Tide.accent).accessibilityLabel("Starting") }
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).disabled(!tr.streamable).pointerStyle(tr.streamable ? .link : nil)
            .accessibilityLabel(tr.title).accessibilityValue(playing ? "Playing" : "")
            Text(tr.duration > 0 ? Tide.clock(tr.duration) : "–").mac(.number).foregroundStyle(Tide.textMuted)
            HStack(spacing: 2) {
                Spacer(minLength: 0)
                MacIcon(sounding ? .pause : .play, "\(sounding ? "Pause" : "Play") \(tr.title)") { play(r, tr) }.quiet(shown && tr.streamable).disabled(!tr.streamable)
                MacIcon(.playlistAdd, "Add \(tr.title) to a playlist") { if let ref { app.adding = .init(what: tr.title, refs: [ref]) } }.quiet(shown && tr.streamable).disabled(!tr.streamable)
                // The prototype's price per track: the track's own offers in the sheet.
                if !app.owned.contains(r.key), !app.owned.contains("t\(tr.id)"), r.purchasable { MacIcon(.cart, "Buy \(tr.title)") { CartStore.shared.buying = MacItem(track: tr, of: r, bandId: bandId) }.quiet(shown) }
                Menu {
                    if let ref {
                        Button("Play next") { queue(ref, atEnd: false) }.disabled(!tr.streamable)
                        Button("Add to the queue") { queue(ref, atEnd: true) }.disabled(!tr.streamable)
                    }
                    Button("Copy link") { app.share(TrackRef(bandId: bandId, type: r.type, tralbumId: r.id, trackId: tr.id, title: tr.title, artist: r.artist)) }
                } label: { TideIcon(.more, size: 18).foregroundStyle(Tide.textMuted).frame(width: 30, height: 30).contentShape(Rectangle()) }
                    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).quiet(shown).accessibilityLabel("More actions, \(tr.title)")
            }
        }
        .padding(.horizontal, 10).frame(minHeight: 46)
        .background(playing ? Tide.accentTint : highlight ? Tide.surface2 : over ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .onHover { over = $0 }.accessibilityElement(children: .contain)
    }

    private func play(_ r: Release, _ tr: ReleaseTrack) {
        if p.ref?.trackId == tr.id, p.carriesOn(r.key) { p.toggle(); return }
        let all = Tracks.refsOf(r, bandId: bandId)
        p.playInQueue(Array(all.drop { $0.trackId != tr.id }), "Playing \(r.title)", "track\(tr.id)")
    }

    /// One track behind the playing one or at the end; with nothing queued it starts.
    private func queue(_ ref: TrackRef, atEnd: Bool) {
        var t = ref; t.origin = Origins.album; t.guest = app.guest
        let out = p.out
        if out.queue.isEmpty { p.play([t], track.title, "track\(track.id)"); return }
        t.queued = true
        if atEnd { out.append([t]) } else { out.add([t]) }
        app.say(atEnd ? "Added to the end of the queue" : "Playing next")
    }
}
