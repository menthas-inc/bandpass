import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// Search (SRCH, Search.png): the content of the Search tab. The system's search field is attached here (`.searchable`), then the chips and the hits.
/// `isLink`: whether a text is a Bandcamp link (BPHost's `Search.link`; this module does not see it); `online`: the phone has a connection.
public struct SearchScreen: View {
    let s: SearchState, playing: String?, starting: String?, online: Bool
    let onType: (String) -> Void, onChip: (Search.Filter) -> Void, onRetry: () -> Void
    let onBand: (SearchHit) -> Void, onAlbum: (SearchHit) -> Void, onTrack: (SearchHit) -> Void, onAddTrack: (SearchHit) -> Void
    let onLike: ((SearchHit) -> Void)?, onLink: ((String) -> Void)?, onShare: (SearchHit) -> Void, isLink: (String) -> Bool
    @FocusState private var focused: Bool

    private static let chips: [(Search.Filter, String)] = [(.all, "All"), (.artists, "Artists"), (.albums, "Albums"), (.tracks, "Tracks"), (.labels, "Labels")]
    private static let sections: [(Search.Kind, String)] = [(.artist, "Artists"), (.label, "Labels"), (.album, "Albums"), (.track, "Tracks")]

    public init(s: SearchState, playing: String?, starting: String?, onType: @escaping (String) -> Void, onChip: @escaping (Search.Filter) -> Void, onRetry: @escaping () -> Void,
                onBand: @escaping (SearchHit) -> Void, onAlbum: @escaping (SearchHit) -> Void, onTrack: @escaping (SearchHit) -> Void, onAddTrack: @escaping (SearchHit) -> Void = { _ in },
                onLike: ((SearchHit) -> Void)? = nil, onLink: ((String) -> Void)? = nil, onShare: @escaping (SearchHit) -> Void = { _ in }, isLink: @escaping (String) -> Bool = { _ in false }, online: Bool = true) {
        self.s = s; self.playing = playing; self.starting = starting; self.onType = onType; self.onChip = onChip; self.onRetry = onRetry; self.onBand = onBand; self.onAlbum = onAlbum
        self.onTrack = onTrack; self.onAddTrack = onAddTrack; self.onLike = onLike; self.onLink = onLink; self.onShare = onShare; self.isLink = isLink; self.online = online
    }

    public var body: some View {
        // A pasted link is not searched for: it is offered as what to find music like. Pressed, never taken by itself, since a half-typed address parses too.
        let link = onLink != nil && isLink(s.text)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                PageTitle("Search")
                ScrollView(.horizontal) {
                    HStack(spacing: 8) { ForEach(Self.chips, id: \.1) { f, name in Chip(name, isOn: s.filter == f) { onChip(f) } } }.padding(.horizontal, pad)
                }
                .scrollIndicators(.hidden).padding(.top, 6).padding(.bottom, 8)
                // The quiet in-flight state.
                if s.busy { Text("Searching…").tide(.caption).foregroundStyle(Tide.textMuted).padding(.horizontal, pad).accessibilityAddTraits(.updatesFrequently) }
                if s.failure != nil { Standing(statusOf(s.failure, now: Int64(Date().timeIntervalSince1970 * 1000), online: online), failed: "Couldn't search", onRetry: onRetry) }
                if link {
                    Button { onLink?(s.text) } label: { Text("Find music like this link").tide(.body).foregroundStyle(Tide.accent).frame(maxWidth: .infinity, alignment: .leading).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }
                        .buttonStyle(TidePress2()).padding(.horizontal, pad)
                } else if s.asked && !s.busy && s.failure == nil && s.hits.isEmpty {
                    PlaceholderText("No results for “\(s.text.trimmingCharacters(in: .whitespacesAndNewlines))”")
                }
                ForEach(Self.sections, id: \.1) { kind, name in
                    let group = s.hits.filter { $0.kind == kind }
                    if !group.isEmpty {
                        if s.filter == .all { SmallHead(name).padding(.top, -4) }
                        ForEach(group, id: \.self) { h in row(h) }
                    }
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .searchable(text: Binding(get: { s.text }, set: { onType($0) }), prompt: "Search Bandcamp").noCapitals()
        .searchFocused($focused).onAppear { focused = true }
        .pageChrome("Search").screenBackground()
    }

    @ViewBuilder private func row(_ h: SearchHit) -> some View {
        switch h.kind {
        case .artist, .label:
            Hit(art: imageUrl(h.imageId, size: 42), round: true, title: h.name, line: h.kind == .label ? "Label" : "Artist", action: { onBand(h) })
        case .album:
            Hit(art: TrackRef.artUrl(h.artId, size: 16), round: false, title: h.name, line: h.bandName, action: { onAlbum(h) })
                .contextMenu { menu(h) }
        case .track:
            let on = playing == "t\(h.id)"
            HStack(spacing: 0) {
                PageArt(TrackRef.artUrl(h.artId, size: 16), radius: Tide.Radius.artSmall, size: 52).padding(.trailing, 14)
                VStack(alignment: .leading, spacing: 0) {
                    Text(h.name).tide(.rowTitle).foregroundStyle(on ? Tide.accent : Tide.text).lineLimit(2)
                    NameLink(h.bandName, style: .secondary, color: Tide.textMuted) { onBand(h) }
                }
                Spacer(minLength: 4)
                ItemHeart(HeartItem(key: "t\(h.id)", type: "t", id: h.id, bandId: h.bandId), name: h.name)
                IconButton(.playlistAdd, label: "Add \(h.name) to a playlist") { onAddTrack(h) }
                PlayButton(title: h.name, playing: on, starting: starting == "t\(h.id)") { onTrack(h) }
            }
            .padding(.horizontal, pad).padding(.vertical, 6).background(on ? Tide.playingRow : .clear)
            .contextMenu { menu(h) }
            .accessibilityAction(named: "More like this, \(h.name)") { onLike?(h) }
        }
    }

    @ViewBuilder private func menu(_ h: SearchHit) -> some View {
        if let onLike { Button { onLike(h) } label: { Label { Text("More like this") } icon: { TideIcon.image(.moreLike, size: 20) } }.accessibilityLabel("More like this, \(h.name)") }
        Button { onShare(h) } label: { Label { Text("Share") } icon: { TideIcon.image(.share, size: 20) } }.accessibilityLabel("Share \(h.name)")
    }
}

/// An artist's, a label's or an album's hit: its picture, name and line, and a chevron: the row opens it.
private struct Hit: View {
    let art: String?, round: Bool, title: String, line: String, action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 14) {
                PageArt(art, radius: round ? 26 : Tide.Radius.artSmall, size: 52)
                VStack(alignment: .leading, spacing: 0) {
                    Text(title).tide(.rowTitle).lineLimit(2)
                    Text(line).tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(2)
                }
                Spacer(minLength: 4)
                TideIcon(.chevron, size: 20).foregroundStyle(Tide.textMuted)
            }
            .padding(.horizontal, pad).padding(.vertical, 6).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
        }
        .buttonStyle(TidePress2())
    }
}
