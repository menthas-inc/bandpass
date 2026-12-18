import BPLogic
import BPModel
import BPPlay
import BPTheme
import BPUI
import SwiftUI

/// The record that plays, its tracks at hand: the extension's album drawer as a corner of the window (the person, 2026-12-18).
struct AlbumGlance: View {
    private let app = AppModel.shared, p = Playing.shared
    /// The record's own title, once read: a track remembers its album's name only sometimes.
    @State private var read: (key: String, title: String)?
    var body: some View {
        if let ref = p.ref {
            let record = MacItem(playing: AlbumTracks.record(ref)), title = read?.key == record.key ? read?.title ?? record.title : record.title
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 10) {
                    Button { app.nav.show(AlbumTracks.page(ref)) } label: { Art(TrackRef.artUrl(ref.artId, size: 16).flatMap(URL.init(string:)), radius: 8, size: 44) }
                        .buttonStyle(.plain).pressable().accessibilityLabel("Open \(title)")
                    VStack(alignment: .leading, spacing: 0) {
                        MacLink(title, .strong, to: AlbumTracks.page(ref))
                        MacLink(ref.artist, .small, color: Tide.textMuted, to: .at(.band(ref.bandId)))
                    }
                    Spacer(minLength: 0)
                    // The record, not the track: its heart and its offers.
                    ItemHeart(record.heart, name: title, size: 18)
                    if !app.owned.contains(record.key) { MacIcon(.cart, "Buy \(title)") { CartStore.shared.buying = record } }
                    MacIcon(.close, "Hide the album") { app.nav.glance = false }
                }
                .padding(.init(top: 10, leading: 10, bottom: 8, trailing: 6))
                .overlay(alignment: .bottom) { Rectangle().fill(Tide.outline).frame(height: 1) }
                AlbumTracks(ref: ref, rows: 7) { read = ($0.key, $0.title) }.padding(6)
            }
            .frame(width: 320)
            .background(Flat.side, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Tide.outline, lineWidth: 1) }
            .shadow(color: .black.opacity(0.45), radius: 22, y: 10)
            .accessibilityElement(children: .contain).accessibilityLabel("Album")
        }
    }
}

/// The playing record's tracks, read once a record (the cache first, as the album page): a press plays from that track, as on the album page.
struct AlbumTracks: View {
    let ref: TrackRef
    /// How many rows show before the list scrolls; nil draws them all.
    var rows: Int?
    /// Told the record once it is read.
    var onRead: (Release) -> Void = { _ in }
    private let app = AppModel.shared, p = Playing.shared
    @State private var release: Release?

    /// A track of an album is shown as its album.
    static func page(_ r: TrackRef) -> Page { r.type == "t" && r.albumId > 0 ? .at(.album(type: "a", id: r.albumId, band: r.bandId, track: r.trackId)) : .at(.album(type: r.type, id: r.tralbumId, band: r.bandId, track: r.trackId)) }
    private var key: String { Self.record(ref).releaseKey }
    /// A track of an album stands for its album.
    static func record(_ r: TrackRef) -> TrackRef {
        guard r.type == "t", r.albumId > 0 else { return r }
        var a = r; a.type = "a"; a.tralbumId = r.albumId
        return a
    }

    var body: some View {
        let list = release?.tracks ?? []
        Group {
            if let rows {
                ScrollViewReader { s in
                    ScrollView { column(list) }
                        .frame(height: CGFloat(min(max(list.count, 1), rows)) * 40)
                        .onChange(of: Pin(track: ref.trackId, count: list.count), initial: true) { s.scrollTo(ref.trackId, anchor: .center) }
                }
            } else { column(list) }
        }
        .task(id: key) {
            if let r = release, r.key == key { onRead(r); return }
            release = nil
            let g = app.g, type = String(key.prefix(1)), id = Int64(key.dropFirst()) ?? 0
            guard let r = await Tracks.releaseOf(g.releases, type, id, ref.bandId), !Task.isCancelled else { return }
            let whole = await Tracks.wholeOf(g.releases, r, bandId: ref.bandId)
            if !Task.isCancelled { release = whole; onRead(whole) }
        }
    }
    private struct Pin: Equatable { var track: Int64, count: Int }

    private func column(_ list: [ReleaseTrack]) -> some View {
        LazyVStack(spacing: 0) {
            if list.isEmpty { Text("Opening…").mac(.small).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, minHeight: 40) }
            ForEach(list, id: \.id) { t in row(t).id(t.id) }
        }
    }

    private func row(_ t: ReleaseTrack) -> some View {
        let now = p.ref?.trackId == t.id
        return Button { play(t) } label: {
            HStack(spacing: 10) {
                Group { if now, p.sounding { Wave(playing: true) } else { Text("\(max(t.num, 1))").mac(.number).foregroundStyle(Tide.textMuted) } }.frame(width: 20)
                Text(t.title).mac(.body).foregroundStyle(now ? Tide.accent : t.streamable ? Tide.text : Tide.textDisabled).lineLimit(1)
                Spacer(minLength: 0)
                if t.duration > 0 { Text(Tide.clock(t.duration)).mac(.number).foregroundStyle(Tide.textMuted) }
            }
            .padding(.horizontal, 8).frame(minHeight: 40).background(now ? Tide.accentTint : .clear, in: RoundedRectangle(cornerRadius: 9, style: .continuous)).contentShape(Rectangle())
        }
        .buttonStyle(.plain).disabled(!t.streamable).pointerStyle(t.streamable ? .link : nil).accessibilityLabel(t.title).accessibilityValue(now ? "Playing" : "")
    }

    /// The playing track pauses or goes on; one in the queue is jumped to; any other plays from there, the list carrying on after the record.
    private func play(_ t: ReleaseTrack) {
        guard let r = release else { return }
        if p.ref?.trackId == t.id { p.toggle(); return }
        let q = p.shown.queue
        if let at = q.firstIndex(where: { $0.trackId == t.id }) { p.shown.jump(to: at); return }
        let all = Tracks.refsOf(r, bandId: r.bandId > 0 ? r.bandId : ref.bandId)
        p.playInQueue(Array(all.drop { $0.trackId != t.id }), "Playing \(r.title)", "track\(t.id)")
    }
}
