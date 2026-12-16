import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// What a list page keeps under its controls, in one place (the count, the reading, the status): shared by Owned, Wishlist, an artist and a fan.
private let twoAcross = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

/// Owned and Wishlist (OWNED, WISH): two of the Collection tab's four pages, so the title is the tab's and `header` its segmented control.
/// Owned is a two-across grid of covers, Wishlist a list of rows.
public struct CollectionScreen: View {
    let s: CollectionState
    let playing: String?, starting: String?
    let onSelect: (@escaping (ListSelection) -> ListSelection) -> Void
    let onStop: () -> Void, onReadNext: () -> Void, onRetry: () -> Void
    let onOpen: (CollectionRow) -> Void, onPlay: (CollectionRow) -> Void, onArtist: (CollectionRow) -> Void
    /// Spec 020: Like this beside Play and on a row's long press; nil with no token.
    let onLike: ((CollectionRow) -> Void)?
    /// Share, on a row's long press.
    let onShare: ((CollectionRow) -> Void)?
    let onTasteRetry: () -> Void
    let header: AnyView?

    public init(s: CollectionState, playing: String?, starting: String?, onSelect: @escaping (@escaping (ListSelection) -> ListSelection) -> Void,
                onStop: @escaping () -> Void, onReadNext: @escaping () -> Void, onRetry: @escaping () -> Void,
                onOpen: @escaping (CollectionRow) -> Void, onPlay: @escaping (CollectionRow) -> Void, onArtist: @escaping (CollectionRow) -> Void = { _ in },
                onLike: ((CollectionRow) -> Void)? = nil, onShare: ((CollectionRow) -> Void)? = nil, onTasteRetry: @escaping () -> Void = {}, header: AnyView? = nil) {
        self.s = s; self.playing = playing; self.starting = starting; self.onSelect = onSelect; self.onStop = onStop; self.onReadNext = onReadNext; self.onRetry = onRetry
        self.onOpen = onOpen; self.onPlay = onPlay; self.onArtist = onArtist; self.onLike = onLike; self.onShare = onShare; self.onTasteRetry = onTasteRetry; self.header = header
    }

    private var owned: Bool { s.tab == .owned }

    /// Says when the list itself is partial (a Stop, a failed read), not only when filters narrow it (UX review).
    private var count: String? {
        if s.rows.count != s.held { return "\(s.rows.count.formatted()) of \(s.held.formatted()) items" }
        if s.reading != nil { return nil } // the progress line is the count while a read runs
        if !s.whole && s.held < s.total { return "\(s.held.formatted()) of \(s.total.formatted()) items read" }
        return "\(s.held.formatted()) items"
    }

    private var chips: [ChipSpec] {
        s.selection.chips(names: (s.tab == .wishlist ? [("Purchasable", s.counts.purchasable, \ListSelection.purchasable)] : []) + [("Albums only", s.counts.albums, \ListSelection.albumsOnly)], onSelect)
    }

    public var body: some View {
        let sel = s.selection
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let header { header.padding(.horizontal, Lists.pad) }
                OrderControls(label: sel.orderLabel(s.tab.position), reversed: sel.reversed, items: sel.orderItems(position: s.tab.position, onSelect), chips: chips, scenes: s.scenes, start: s.start).padding(.top, 4)
                ChipRow(chips: chips, scenes: s.scenes)
                TasteLineView(note: s.taste, onRetry: onTasteRetry)
                if let r = s.reading { ProgressLine("Reading \(r.done.formatted()) of \(r.of.formatted())", fraction: r.of > 0 ? Double(r.done) / Double(r.of) : 0, onStop: onStop) }
                SlowRead(slow: s.slow, moreToRead: s.moreToRead, onStop: onStop, onReadNext: onReadNext)
                if let count { CountLine(text: count) }
                StatusRow(s.status, onRetry: onRetry)
                if s.held == 0 && (s.reading != nil || s.status == .loading) { PlaceholderText("Reading your \(s.tab.label.lowercased())…") }
                else if s.held == 0 && s.status == .ready { PlaceholderText(owned ? "Nothing owned yet" : "Your wishlist is empty") }
                else if s.rows.isEmpty {
                    PlaceholderText("Nothing left under these filters", action: "Clear filters") {
                        onSelect { var n = $0; n.albumsOnly = false; n.purchasable = false; n.notOwned = false; n.unheardOnly = false; return n }
                    }
                }
                if owned {
                    LazyVGrid(columns: twoAcross, spacing: 0) {
                        ForEach(s.rows, id: \.key) { r in
                            ArtCell(title: r.title, artId: r.artId, isPlaying: playing == r.key, isStarting: starting == r.key, enabled: true, onOpen: { onOpen(r) }, onPlay: { onPlay(r) },
                                    onLike: onLike.map { f in { f(r) } }) {
                                ArtistLink(name: r.artist) { onArtist(r) }
                                Text(kindOf(r)).tide(.caption).foregroundStyle(Tide.textMuted).padding(.top, 2)
                            }
                        }
                    }
                    .padding(.horizontal, Lists.pad)
                } else {
                    ForEach(s.rows, id: \.key) { r in
                        ReleaseRow(title: r.title, artist: r.artist, caption: wishLine(r), artId: r.artId, item: HeartItem(key: r.key, type: r.type, id: r.itemId, bandId: r.bandId),
                                   isPlaying: playing == r.key, isStarting: starting == r.key, playEnabled: r.featuredTrackId > 0, preorder: r.preorder,
                                   onOpen: { onOpen(r) }, onPlay: { onPlay(r) }, onArtist: { onArtist(r) }, onLike: onLike.map { f in { f(r) } }, onShare: onShare.map { f in { f(r) } })
                    }
                }
            }
        }
        .navigationTitle(Lists.collectionTitle).largeBar()
        .screenBackground()
    }
}
