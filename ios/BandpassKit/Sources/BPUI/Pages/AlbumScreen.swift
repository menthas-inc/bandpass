import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// An album (ALB, Album.png). Hearts come from the environment; `onShareAlbum` and `onShareTrack` read the link and open the share sheet.
/// `onLike`: Like this beside the other controls; nil with no token.
public struct AlbumScreen: View {
    let s: AlbumState
    let onPlayAll: () -> Void, onPlayTrack: (Int64) -> Void, onRetry: () -> Void, onArtist: () -> Void, onAddAlbum: () -> Void, onAddTrack: (Int64) -> Void
    let onLike: (() -> Void)?, onShareAlbum: () -> Void, onShareTrack: (Int64) -> Void

    public init(s: AlbumState, onPlayAll: @escaping () -> Void, onPlayTrack: @escaping (Int64) -> Void, onRetry: @escaping () -> Void, onArtist: @escaping () -> Void = {},
                onAddAlbum: @escaping () -> Void = {}, onAddTrack: @escaping (Int64) -> Void = { _ in }, onLike: (() -> Void)? = nil,
                onShareAlbum: @escaping () -> Void = {}, onShareTrack: @escaping (Int64) -> Void = { _ in }) {
        self.s = s; self.onPlayAll = onPlayAll; self.onPlayTrack = onPlayTrack; self.onRetry = onRetry; self.onArtist = onArtist; self.onAddAlbum = onAddAlbum
        self.onAddTrack = onAddTrack; self.onLike = onLike; self.onShareAlbum = onShareAlbum; self.onShareTrack = onShareTrack
    }

    public var body: some View {
        let r = s.release
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if r != nil { Standing(s.status, onRetry: onRetry) }
                    if let r {
                        header(r)
                        ForEach(r.tracks, id: \.id) { tr in track(r, tr) }
                    } else {
                        PlaceholderText(s.status == .loading ? "Opening…" : "This release can't be opened right now", action: s.status == .loading ? nil : "Try again", onAction: onRetry)
                    }
                }
            }
            // Opened from a story, its track is scrolled into view.
            .task(id: "\(r?.key ?? "")/\(s.highlight)") { if s.highlight > 0, r?.tracks.contains(where: { $0.id == s.highlight }) == true { proxy.scrollTo(s.highlight, anchor: .center) } }
        }
        .toolbar {
            if let r {
                ToolbarItemGroup(placement: .primaryAction) {
                    ItemHeart(HeartItem(key: r.key, type: r.type, id: r.id, bandId: r.bandId), name: "\(r.title), album")
                    IconButton(.share, label: "Share \(r.title), album", action: onShareAlbum)
                    IconButton(.playlistAdd, label: "Add album to a playlist", action: onAddAlbum)
                    if let onLike { IconButton(.moreLike, label: "More like this, \(r.title)", action: onLike) }
                }
            }
        }
        .pageChrome(r?.title ?? "Album").screenBackground()
    }

    private func header(_ r: Release) -> some View {
        let minutes = Int(r.tracks.reduce(0) { $0 + $1.duration } / 60)
        let year = r.releaseDate > 0 ? "\(Calendar.current.component(.year, from: Date(timeIntervalSince1970: Double(r.releaseDate)))) · " : ""
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 16) {
                PageArt(TrackRef.artUrl(r.artId, size: 16), radius: Tide.Radius.artAlbum, size: Tide.Size.artAlbum)
                VStack(alignment: .leading, spacing: 0) {
                    Text(r.title).tide(.sheetTitle).accessibilityAddTraits(.isHeader)
                    // The artist opens the artist's page.
                    Button(action: onArtist) { Text(r.artist).tide(.body).foregroundStyle(Tide.accent).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }.buttonStyle(TidePress2())
                    if !r.label.isEmpty { Text(r.label).tide(.secondary).foregroundStyle(Tide.textMuted) }
                    Text("\(year)\(r.tracks.count == 1 ? "1 track" : "\(r.tracks.count) tracks") · \(minutes) min").tide(.secondary).foregroundStyle(Tide.textMuted)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, pad).padding(.top, 8)
            Button(action: onPlayAll) {
                HStack(spacing: 8) {
                    TideIcon(.play, size: 18)
                    Text("Play").font(tf(size: 16, weight: 500, relativeTo: .body))
                }
                .foregroundStyle(Tide.onAccent).frame(maxWidth: .infinity, minHeight: 50).background(Tide.accent, in: Capsule()).contentShape(Capsule())
            }
            .buttonStyle(TidePress2()).padding(.horizontal, pad).padding(.vertical, 16)
        }
    }

    private func track(_ r: Release, _ tr: ReleaseTrack) -> some View {
        let limited = r.streamingLimit > 0 && (s.plays[tr.id] ?? 0) >= r.streamingLimit
        let playable = tr.streamable && !limited
        let caption: String? = !tr.streamable ? (r.preorder ? "Preorder" : "Unavailable") : limited ? "Play limit reached" : nil
        let playing = s.playingTrack == tr.id
        return HStack(spacing: 0) {
            Button { onPlayTrack(tr.id) } label: {
                HStack(spacing: 0) {
                    Text("\(tr.num)").tide(.time).foregroundStyle(Tide.textMuted).frame(width: 28, alignment: .leading)
                    VStack(alignment: .leading, spacing: 0) {
                        // Dimmed title, muted caption: the reason a track cannot play is never in disabled text.
                        Text(tr.title).tide(.rowTitle).foregroundStyle(playing ? Tide.accent : playable ? Tide.text : Tide.textDisabled).lineLimit(2)
                        if let caption { Text(caption).tide(.caption).foregroundStyle(Tide.textMuted) }
                    }
                    Spacer(minLength: 8)
                    Text(trackTime(tr.duration)).tide(.time).foregroundStyle(Tide.textMuted)
                    if s.startingTrack == tr.id { Text("…").tide(.time).foregroundStyle(Tide.accent).padding(.leading, 6).accessibilityLabel("Starting") }
                }
                .frame(minHeight: Tide.Size.trackRow).contentShape(Rectangle())
            }
            .buttonStyle(TidePress2()).disabled(!playable).accessibilityValue(playable ? (playing ? "Playing" : "") : (caption ?? ""))
            // "Glizzy, track" beside the album's "Glizzy, album": a one-track album has two hearts with one title.
            ItemHeart(HeartItem(key: "t\(tr.id)", type: "t", id: tr.id, bandId: r.bandId), name: "\(tr.title), track")
            IconButton(.playlistAdd, label: "Add \(tr.title) to a playlist", enabled: tr.streamable) { onAddTrack(tr.id) }
        }
        .padding(.leading, pad).padding(.trailing, 8)
        .background(playing ? Tide.playingRow : tr.id == s.highlight ? Tide.accentTint : .clear)
        .contextMenu { Button { onShareTrack(tr.id) } label: { Label { Text("Share") } icon: { TideIcon.image(.share, size: 20) } }.accessibilityLabel("Share \(tr.title), track") }
        .id(tr.id)
    }
}
