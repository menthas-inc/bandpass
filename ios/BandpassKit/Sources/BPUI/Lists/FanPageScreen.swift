import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// A fan from Fans to follow (FAN): who they are, Follow on Bandcamp (Bandpass never follows for the person), and their purchases newest first (downloaded whole on
/// the first open, a loading page meanwhile) as the feed draws a story, under the band page's orders and chips.
public struct FanPageScreen: View {
    let s: FanPageState
    let playing: String?, starting: String?
    /// The phone's clock, in milliseconds, for "Bought 2 d ago".
    let now: Int64
    let onFollow: () -> Void
    let onOpen: (CollectionRow) -> Void, onPlay: (CollectionRow) -> Void, onMore: () -> Void
    let isHeard: (CollectionRow) -> Bool
    let onSelect: (@escaping (ListSelection) -> ListSelection) -> Void
    let onPlayAll: () -> Void
    let onShare: (CollectionRow) -> Void, onMarkHeard: (CollectionRow) -> Void
    let onLike: ((CollectionRow) -> Void)?
    let onTasteRetry: () -> Void, onStop: () -> Void, onReadNext: () -> Void

    public init(s: FanPageState, playing: String?, starting: String?, now: Int64, onFollow: @escaping () -> Void, onOpen: @escaping (CollectionRow) -> Void,
                onPlay: @escaping (CollectionRow) -> Void, onMore: @escaping () -> Void, isHeard: @escaping (CollectionRow) -> Bool = { _ in false },
                onSelect: @escaping (@escaping (ListSelection) -> ListSelection) -> Void = { _ in }, onPlayAll: @escaping () -> Void = {},
                onShare: @escaping (CollectionRow) -> Void = { _ in }, onMarkHeard: @escaping (CollectionRow) -> Void = { _ in }, onLike: ((CollectionRow) -> Void)? = nil,
                onTasteRetry: @escaping () -> Void = {}, onStop: @escaping () -> Void = {}, onReadNext: @escaping () -> Void = {}) {
        self.s = s; self.playing = playing; self.starting = starting; self.now = now; self.onFollow = onFollow; self.onOpen = onOpen; self.onPlay = onPlay; self.onMore = onMore
        self.isHeard = isHeard; self.onSelect = onSelect; self.onPlayAll = onPlayAll; self.onShare = onShare; self.onMarkHeard = onMarkHeard; self.onLike = onLike
        self.onTasteRetry = onTasteRetry; self.onStop = onStop; self.onReadNext = onReadNext
    }

    private var chips: [ChipSpec] {
        var names = [("Unheard", s.counts.unheard, \ListSelection.unheardOnly), ("Albums only", s.counts.albums, \ListSelection.albumsOnly), ("Not owned", s.counts.notOwned, \ListSelection.notOwned)]
        if s.counts.hidden > 0 || s.selection.hiddenOnly { names.append(("Private", s.counts.hidden, \ListSelection.hiddenOnly)) }
        return s.selection.chips(names: names, onSelect)
    }

    private var count: String? {
        guard s.held > 0 else { return nil }
        if s.more { return s.total > 0 ? "\(s.held.formatted()) of \(max(s.total, s.held).formatted()) bought, downloaded so far" : "\(s.held.formatted()) bought, downloaded so far" }
        if s.rows.count == s.held { return "\(s.held.formatted()) bought" }
        return "\(s.rows.count.formatted()) of \(s.held.formatted()) bought"
    }

    public var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 16) {
                    PhotoTile(imageId: s.imageId, size: 80, radius: 40, px: 9)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(s.name).tide(.screenTitle).lineLimit(2).accessibilityAddTraits(.isHeader)
                        Text("@\(s.username)").tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, Lists.pad).padding(.top, 4)
                if let n = s.reading { loading(n) } else { page() }
            }
        }
        .inlineBar()
        .screenBackground()
    }

    /// The first open is a loading page: who they are and how far the download is, nothing to sort yet (the person, 2026-12-05).
    @ViewBuilder private func loading(_ n: Int) -> some View {
        let of = max(s.total, n)
        Text(s.total > 0 ? "\(n.formatted())/\(of.formatted()) downloaded" : "\(n.formatted()) downloaded").tide(.body).padding(.horizontal, Lists.pad).padding(.top, 32)
        ProgressView(value: of > 0 ? Double(n) / Double(of) : 0).tint(Tide.accent).padding(.horizontal, Lists.pad).padding(.top, 12)
            .accessibilityLabel("Download").accessibilityValue("\(n.formatted()) of \(of.formatted())")
        TextAction("Stop", action: onStop).padding(.horizontal, Lists.pad - 8)
    }

    @ViewBuilder private func page() -> some View {
        HStack(spacing: 16) {
            if !s.rows.isEmpty { PlayPill(title: "Play all", action: onPlayAll) }
            Button(action: onFollow) { Text("Follow on Bandcamp").tide(.body).foregroundStyle(Tide.accent).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }.buttonStyle(ListPress())
        }
        .padding(.horizontal, Lists.pad).padding(.top, 16)
        OrderControls(label: s.selection.orderLabel("Newest first"), reversed: s.selection.reversed, items: s.selection.orderItems(position: "Newest first", onSelect), chips: chips, scenes: s.scenes, start: s.start)
        ChipRow(chips: chips, scenes: s.scenes)
        TasteLineView(note: s.taste, onRetry: onTasteRetry)
        SlowRead(slow: s.slow, moreToRead: s.moreToRead, onStop: onStop, onReadNext: onReadNext)
        if let count { CountLine(text: count) }
        StatusRow(s.status, onRetry: onMore)
        if s.held == 0 && s.status == .ready && !s.more { PlaceholderText("Nothing they bought is public") }
        else if s.held > 0 && s.rows.isEmpty {
            PlaceholderText("Nothing left under these filters", action: "Clear filters") { onSelect { var n = $0; n.albumsOnly = false; n.notOwned = false; n.unheardOnly = false; n.hiddenOnly = false; return n } }
        }
        ForEach(s.rows, id: \.key) { r in
            let line = (r.type == "a" ? "Album" : "Track") + (r.hidden ? " · Private" : "") + " · " + FeedModel.age(r.added * 1000, now).replacingOccurrences(of: "Updated", with: "Bought")
            StoryRow(r: RowView(key: r.key, title: r.title, artist: r.artist, artId: r.artId, line: line, heard: isHeard(r)), item: HeartItem(key: r.key, type: r.type, id: r.itemId, bandId: r.bandId),
                     isPlaying: playing == r.key, isStarting: starting == r.key, onOpen: { onOpen(r) }, onPlay: { onPlay(r) }, onShare: { onShare(r) }, onMarkHeard: { onMarkHeard(r) },
                     onLike: onLike.map { f in { f(r) } })
        }
        if s.more && s.reading == nil && s.status != .loading { TextAction("Download the rest", action: onMore).padding(.horizontal, Lists.pad - 8) }
    }
}
