import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// An artist (a two-across grid of releases) or a label (a list), decided by the data (BAND).
public struct BandScreen: View {
    let s: BandState
    let playing: String?, starting: String?
    let onPlayAll: () -> Void
    let onSelect: (@escaping (ListSelection) -> ListSelection) -> Void
    let onStop: () -> Void, onReadNext: () -> Void, onRetry: () -> Void
    let onOpen: (BandRelease) -> Void, onPlay: (BandRelease) -> Void, onArtist: (RosterBand) -> Void, onReleaseArtist: (BandRelease) -> Void
    /// Spec 020 AC-22: Like this for the artist or label, beside Play all, and for a release on its long press; nil with no token.
    let onLike: (() -> Void)?, onLikeRelease: ((BandRelease) -> Void)?
    /// Share, on a label row's long press.
    let onShare: ((BandRelease) -> Void)?
    let onTasteRetry: () -> Void
    /// A label's roster with their photos, by band id: the designs draw them, the page held does not carry them, so a name alone is what is drawn without.
    let rosterArt: [Int64: Int64]
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.pageWidth) private var width

    public init(s: BandState, playing: String?, starting: String?, onPlayAll: @escaping () -> Void, onSelect: @escaping (@escaping (ListSelection) -> ListSelection) -> Void,
                onStop: @escaping () -> Void, onReadNext: @escaping () -> Void, onRetry: @escaping () -> Void,
                onOpen: @escaping (BandRelease) -> Void, onPlay: @escaping (BandRelease) -> Void, onArtist: @escaping (RosterBand) -> Void,
                onReleaseArtist: @escaping (BandRelease) -> Void = { _ in }, onLike: (() -> Void)? = nil, onLikeRelease: ((BandRelease) -> Void)? = nil, onShare: ((BandRelease) -> Void)? = nil,
                onTasteRetry: @escaping () -> Void = {}, rosterArt: [Int64: Int64] = [:]) {
        self.s = s; self.playing = playing; self.starting = starting; self.onPlayAll = onPlayAll; self.onSelect = onSelect; self.onStop = onStop; self.onReadNext = onReadNext
        self.onRetry = onRetry; self.onOpen = onOpen; self.onPlay = onPlay; self.onArtist = onArtist; self.onReleaseArtist = onReleaseArtist; self.onLike = onLike
        self.onLikeRelease = onLikeRelease; self.onShare = onShare; self.onTasteRetry = onTasteRetry; self.rosterArt = rosterArt
    }

    private var isLabel: Bool { s.band?.kind == .label }

    private var chips: [ChipSpec] {
        s.selection.chips(names: [("Unheard", s.counts.unheard, \ListSelection.unheardOnly), ("Albums only", s.counts.albums, \ListSelection.albumsOnly), ("Not owned", s.counts.notOwned, \ListSelection.notOwned)], onSelect)
    }

    public var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let b = s.band { page(b) } else {
                    StatusRow(s.status, onRetry: onRetry)
                    PlaceholderText(s.status == .loading ? "Opening…" : "This page can't be opened right now", action: s.status == .loading ? nil : "Try again", onAction: onRetry)
                }
            }
        }
        .inlineBar()
        .screenBackground()
    }

    @ViewBuilder private func page(_ b: Band) -> some View {
        let line = isLabel ? "Label · \(b.releases.count.formatted()) releases"
            : [b.location.isEmpty ? nil : b.location, s.label.flatMap { $0.isEmpty ? nil : "on \($0)" }].compactMap { $0 }.joined(separator: " · ")
        HStack(spacing: 14) {
            if b.imageId > 0 { PhotoTile(imageId: b.imageId, size: 84, radius: isLabel ? Tide.Radius.artGrid : 42, px: 42) }
            VStack(alignment: .leading, spacing: 4) {
                Text(b.name).tide(.screenTitle).accessibilityAddTraits(.isHeader)
                if !line.isEmpty { Text(line).tide(.secondary).foregroundStyle(Tide.textMuted) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, Lists.pad).padding(.top, 4)
        if isLabel && !b.roster.isEmpty {
            Text("Artists").tide(.secondary).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader).padding(.horizontal, Lists.pad).padding(.top, 16)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 12) {
                    ForEach(b.roster, id: \.bandId) { a in
                        Button { onArtist(a) } label: {
                            VStack(spacing: 6) {
                                if let img = rosterArt[a.bandId] { PhotoTile(imageId: img, size: 64, radius: 32, px: 42) }
                                Text(a.name).tide(.chip).lineLimit(2).multilineTextAlignment(.center).frame(width: rosterArt[a.bandId] == nil ? nil : type.isAccessibilitySize ? 110 : 72)
                            }
                            .padding(.horizontal, 4).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle())
                        }
                        .buttonStyle(ListPress())
                    }
                }
                .padding(.horizontal, Lists.pad - 4)
            }
        }
        OrderControls(label: s.selection.orderLabel("Newest first"), reversed: s.selection.reversed, items: s.selection.orderItems(position: "Newest first", onSelect), circle: false,
                      leading: isLabel ? nil : AnyView(PlayPill(title: "Play all", action: onPlayAll)),
                      trailing: onLike != nil && !b.releases.isEmpty ? AnyView(IconButton(.moreLike, label: "More like this, \(b.name)") { onLike?() }) : nil, start: s.start)
            .padding(.top, 12)
        ChipRow(chips: chips, scenes: s.scenes)
        TasteLineView(note: s.taste, onRetry: onTasteRetry)
        SlowRead(slow: s.slow, moreToRead: s.moreToRead, onStop: onStop, onReadNext: onReadNext)
        StatusRow(s.status, onRetry: onRetry)
        if s.held == 0 { PlaceholderText("No releases here yet") }
        else if s.rows.isEmpty { PlaceholderText("Nothing left under these filters", action: "Clear filters") { onSelect { var n = $0; n.albumsOnly = false; n.notOwned = false; n.unheardOnly = false; return n } } }
        if isLabel {
            ForEach(s.rows, id: \.key) { i in
                let r = i.release
                ReleaseRow(title: r.title, artist: r.artist, caption: [r.type == "a" ? "Album" : "Track", Lists.year(r.releasedAt)].compactMap { $0 }.joined(separator: " · "), artId: r.artId,
                           item: HeartItem(key: r.key, type: r.type, id: r.id, bandId: r.bandId), isPlaying: playing == i.key, isStarting: starting == i.key,
                           onOpen: { onOpen(r) }, onPlay: { onPlay(r) }, onArtist: { onReleaseArtist(r) }, onLike: onLikeRelease.map { f in { f(r) } }, onShare: onShare.map { f in { f(r) } })
            }
        } else {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: columns(2, width)), spacing: 0) {
                ForEach(s.rows, id: \.key) { i in
                    let r = i.release
                    ArtCell(title: r.title, artId: r.artId, isPlaying: playing == i.key, isStarting: starting == i.key, enabled: true, onOpen: { onOpen(r) }, onPlay: { onPlay(r) },
                            onLike: onLikeRelease.map { f in { f(r) } }) {
                        let owned = s.owned.contains(i.key)
                        if Lists.year(r.releasedAt) != nil || owned {
                            HStack(spacing: 6) {
                                if let y = Lists.year(r.releasedAt) { Text(y).tide(.secondary).foregroundStyle(Tide.textMuted) }
                                // The designs draw "owned" as a mark; a screen reader hears the word.
                                if owned { TideIcon(.owned, size: 16).foregroundStyle(Tide.accent).accessibilityHidden(false).accessibilityLabel("owned") }
                            }
                            .padding(.top, 2).accessibilityElement(children: .combine)
                        }
                    }
                }
            }
            .padding(.horizontal, Lists.pad)
        }
    }
}

/// Who the person follows (FOLLOW): the Collection tab's fourth page, so its title is the tab's and `header` its segmented control.
public struct FollowingScreen: View {
    let s: FollowingState
    let onOrder: (FollowOrder) -> Void, onStop: () -> Void, onReadNext: () -> Void, onRetry: () -> Void, onOpen: (FollowedBandRow) -> Void
    let header: AnyView?

    public init(s: FollowingState, onOrder: @escaping (FollowOrder) -> Void, onStop: @escaping () -> Void, onReadNext: @escaping () -> Void, onRetry: @escaping () -> Void,
                onOpen: @escaping (FollowedBandRow) -> Void, header: AnyView? = nil) {
        self.s = s; self.onOrder = onOrder; self.onStop = onStop; self.onReadNext = onReadNext; self.onRetry = onRetry; self.onOpen = onOpen; self.header = header
    }

    public var body: some View {
        let name = s.order.label + (s.reversed ? ", reversed" : "")
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let header { header.padding(.horizontal, Lists.pad) }
                OrderControls(label: name, reversed: s.reversed, items: FollowOrder.allCases.map { o in OrderItem(name: o.label, chosen: s.order == o, reversed: s.reversed, shuffle: false) { onOrder(o) } }).padding(.top, 4)
                CountLine(text: "\(s.bands.count.formatted()) artists and labels")
                SlowRead(slow: s.slow, moreToRead: s.moreToRead, onStop: onStop, onReadNext: onReadNext)
                StatusRow(s.status, onRetry: onRetry)
                // "You don't follow anyone" only when a read said so, never after a failure (UX review).
                if s.bands.isEmpty && (s.reading || s.status == .loading) { PlaceholderText("Reading who you follow…") }
                else if s.bands.isEmpty && s.status == .ready { PlaceholderText("You don't follow anyone yet") }
                ForEach(s.bands, id: \.bandId) { b in
                    Button { onOpen(b) } label: {
                        HStack(spacing: 14) {
                            PhotoTile(imageId: b.imageId, size: 52, radius: 26, px: 42)
                            Text(b.name).tide(.rowTitle).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                            TideIcon(.chevron, size: 18).foregroundStyle(Tide.textMuted)
                        }
                        .padding(.horizontal, Lists.pad).padding(.vertical, 8).frame(minHeight: Tide.Size.row).contentShape(Rectangle())
                    }
                    .buttonStyle(ListPress())
                }
            }
        }
        .navigationTitle(Lists.collectionTitle).largeBar()
        .screenBackground()
    }
}
