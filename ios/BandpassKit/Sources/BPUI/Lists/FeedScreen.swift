import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// The feed (FEED): a tab's page, so its title is the system's large one and the Feed / For you switch is `header`, the tab's own.
/// Pure: `onSelect` is handed a change to the selection and applies it where the selection is kept.
public struct FeedScreen: View {
    let s: FeedState
    let playing: String?, starting: String?
    let onRefresh: () -> Void
    let onSelect: (@escaping (Selection) -> Selection) -> Void
    let onRebuild: () -> Void, onStop: () -> Void
    let onOpen: (FeedEntry.Row) -> Void, onPlay: (FeedEntry.Row) -> Void, onLoad: (FeedRun) -> Void
    let onShare: (FeedEntry.Row) -> Void, onMarkHeard: (FeedEntry.Row) -> Void
    /// The status line's Retry, where it is not a refresh (a failed range walk); nil, Refresh.
    let onRetry: (() -> Void)?
    /// Spec 020: More like this, the row's third control; nil with no token.
    let onLike: ((FeedEntry.Row) -> Void)?
    let onTasteRetry: () -> Void
    let header: AnyView?
    @State private var sheet = false
    @State private var scrolled = false

    public init(s: FeedState, playing: String?, starting: String?, onRefresh: @escaping () -> Void,
                onSelect: @escaping (@escaping (Selection) -> Selection) -> Void, onRebuild: @escaping () -> Void, onStop: @escaping () -> Void,
                onOpen: @escaping (FeedEntry.Row) -> Void, onPlay: @escaping (FeedEntry.Row) -> Void, onLoad: @escaping (FeedRun) -> Void,
                onShare: @escaping (FeedEntry.Row) -> Void = { _ in }, onMarkHeard: @escaping (FeedEntry.Row) -> Void = { _ in },
                onRetry: (() -> Void)? = nil, onLike: ((FeedEntry.Row) -> Void)? = nil, onTasteRetry: @escaping () -> Void = {}, header: AnyView? = nil) {
        self.s = s; self.playing = playing; self.starting = starting; self.onRefresh = onRefresh; self.onSelect = onSelect; self.onRebuild = onRebuild; self.onStop = onStop
        self.onOpen = onOpen; self.onPlay = onPlay; self.onLoad = onLoad; self.onShare = onShare; self.onMarkHeard = onMarkHeard; self.onRetry = onRetry; self.onLike = onLike
        self.onTasteRetry = onTasteRetry; self.header = header
    }

    private func edit(_ f: @escaping (inout Selection) -> Void) { onSelect { var n = $0; f(&n); return n } }

    public var body: some View {
        let sel = s.selection, c = s.view.counts
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 0) {
                if let header { header.padding(.horizontal, Lists.pad) }
                HStack(spacing: 8) {
                    SortPill(sel.orderLabel, reversed: sel.reversed, spoken: "Sort and filter") { sheet = true }
                    Spacer(minLength: 0)
                    IconButton(.filters, label: "Filters", size: 20) { sheet = true }
                        .background(Circle().fill(Tide.surface1).frame(width: Tide.Size.chipVisual, height: Tide.Size.chipVisual))
                }
                .padding(.horizontal, Lists.pad).padding(.top, 4)
                RangeControl(range: sel.range) { r in edit { $0.range = r } }.padding(.horizontal, Lists.pad)
                TasteLineView(note: s.taste, onRetry: onTasteRetry)
                ChipRow(chips: [
                    ChipSpec(name: "Unheard only", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } },
                    ChipSpec(name: "New releases", count: c.releases, on: sel.releasesOnly) { edit { $0.releasesOnly.toggle() } },
                    ChipSpec(name: "Not owned", count: c.notOwned, on: sel.notOwned) { edit { $0.notOwned.toggle() } },
                    ChipSpec(name: "Purchasable", count: c.purchasable, on: sel.purchasable) { edit { $0.purchasable.toggle() } },
                    ChipSpec(name: "Albums only", count: c.albums, on: sel.albumsOnly) { edit { $0.albumsOnly.toggle() } },
                ], scenes: s.scenes)
                if let w = s.walk { WalkLine(walk: w, onStop: onStop) }
                CountLine(text: "\(s.view.shown.formatted()) of \(s.view.total.formatted()) stories")
                StatusRow(s.status, onRetry: onRetry ?? onRefresh)
                if s.view.total == 0 && s.status == .loading { PlaceholderText("Reading your feed…") }
                else if s.view.total == 0 { PlaceholderText("Nothing in your feed yet", action: "Refresh", onAction: onRefresh) }
                else if s.view.shown == 0 { PlaceholderText("Nothing left under these filters", action: "Clear filters") { onSelect { $0.clearFilters() } } }
                ForEach(s.view.entries, id: \.feedId) { e in
                    switch e {
                    case .gap(let g):
                        // While the feed is read the row says so and takes no press (the audit, 2026-12-14).
                        if s.status == .loading {
                            Text("Loading older stories…").tide(.secondary).foregroundStyle(Tide.textMuted).padding(.horizontal, Lists.pad).frame(minHeight: Tide.Size.minTouch)
                        } else {
                            Button { onLoad(g.run) } label: {
                                Text("Older stories not loaded · Load").tide(.secondary).foregroundStyle(Tide.accent).padding(.horizontal, Lists.pad)
                                    .frame(maxWidth: .infinity, minHeight: Tide.Size.minTouch, alignment: .leading).contentShape(Rectangle())
                            }
                            .buttonStyle(ListPress())
                        }
                    case .row(let row):
                        StoryRow(r: row.rowView, item: row.heartItem, isPlaying: playing == row.item.key, isStarting: starting == row.item.key,
                                 onOpen: { onOpen(row) }, onPlay: { onPlay(row) }, onShare: { onShare(row) }, onMarkHeard: { onMarkHeard(row) }, onLike: onLike.map { f in { f(row) } })
                    }
                }
            }
        }
        .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 12 } action: { scrolled = $1 }
        .navigationTitle("Feed").largeBar()
        .toolbar {
            ToolbarItem(placement: .barLeading) { if !scrolled { Text(s.age).tide(.secondary).foregroundStyle(Tide.textMuted).fixedSize() } }.sharedBackgroundVisibility(.hidden)
            ToolbarItem(placement: .barTrailing) { BarButton(icon: .refresh, label: "Refresh the feed", action: onRefresh) }
        }
        .sheet(isPresented: $sheet) { FeedFilterSheet(s: s, onSelect: onSelect, onRebuild: { sheet = false; onRebuild() }, onStop: onStop, onTasteRetry: onTasteRetry) }
        .screenBackground()
    }
}

extension FeedEntry {
    var feedId: String { switch self { case .row(let r): return r.item.key; case .gap(let g): return "gap\(g.run.id)" } }
}

extension FeedEntry.Row {
    /// What the row draws (FEED-15): "Album · " or "Track · " and the story's words.
    var rowView: RowView {
        RowView(key: item.key, title: item.title, artist: item.artist, artId: item.artId, line: (item.type == "a" ? "Album · " : "Track · ") + line.text, avatars: line.avatars, heard: heard)
    }
    var heartItem: HeartItem { HeartItem(key: item.key, type: item.type, id: item.itemId, bandId: item.bandId) }
}

/// 24h · 7d · 30d · All, one chosen (FEED-07).
struct RangeControl: View {
    let range: FeedRange, pick: (FeedRange) -> Void
    var body: some View {
        SegmentedControl(FeedRange.allCases.map(\.label), selection: Binding(get: { FeedRange.allCases.firstIndex(of: range) ?? 0 }, set: { pick(FeedRange.allCases[$0]) }))
            .accessibilityLabel("Range")
    }
}

/// The feed's filter sheet (FSHEET): the order, the range, the filters, who bought, and Rebuild feed.
struct FeedFilterSheet: View {
    let s: FeedState
    let onSelect: (@escaping (Selection) -> Selection) -> Void
    let onRebuild: () -> Void, onStop: () -> Void, onTasteRetry: () -> Void
    /// Changing the order or the range fills Rebuild feed, as on the web (frame 06's note).
    @State private var changed = false

    private func edit(_ f: @escaping (inout Selection) -> Void) { onSelect { var n = $0; f(&n); return n } }

    var body: some View {
        let sel = s.selection, c = s.view.counts
        SheetFrame(title: "Sort and filter", resetLabel: "Reset the order, range and filters") {
            changed = true; onSelect { _ in Selection() }; s.scenes?.none()
        } content: {
            // A range that walks back shows here too, where it was chosen (UX review).
            if let w = s.walk { WalkLine(walk: w, onStop: onStop) }
            SheetHead("Order", hint: "tap again to reverse or reshuffle")
            ForEach(Order.allCases, id: \.self) { o in
                SheetOrderRow(label: o.label, chosen: sel.order == o, reversed: sel.reversed, spoken: sel.orderLabel) {
                    changed = true
                    edit { n in
                        if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
                        else if n.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
                    }
                }
            }
            TasteLineView(note: s.taste, onRetry: onTasteRetry)
            if let start = s.start { StartGroup(s: start) }
            SheetHead("Range")
            RangeControl(range: sel.range) { r in changed = true; edit { $0.range = r } }.padding(.horizontal, Lists.pad)
            SheetHead("Filters")
            FilterSwitches(rows: [
                ("Unheard only", c.unheard, sel.unheardOnly, { edit { $0.unheardOnly.toggle() } }),
                ("New releases only", c.releases, sel.releasesOnly, { edit { $0.releasesOnly.toggle() } }),
                ("Not in my collection", c.notOwned, sel.notOwned, { edit { $0.notOwned.toggle() } }),
                ("Purchasable", c.purchasable, sel.purchasable, { edit { $0.purchasable.toggle() } }),
                ("Albums only", c.albums, sel.albumsOnly, { edit { $0.albumsOnly.toggle() } }),
            ])
            if let scenes = s.scenes { SceneSection(scenes: scenes) }
            if !s.view.fans.isEmpty { whoBought(sel) }
        } bottom: {
            Button(action: onRebuild) {
                Text("Rebuild feed").tide(.body).foregroundStyle(changed ? Tide.onAccent : Tide.text)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(changed ? Tide.accent : .clear, in: Capsule()).overlay(Capsule().stroke(Tide.outline, lineWidth: changed ? 0 : 1)).contentShape(Capsule())
            }
            .buttonStyle(ListPress()).padding(.horizontal, Lists.pad).padding(.vertical, 8)
            .animation(.smooth, value: changed)
        }
    }

    @ViewBuilder private func whoBought(_ sel: Selection) -> some View {
        let ids = Set(s.view.fans.map(\.id))
        SheetHead("Who bought") {
            HStack(spacing: 0) {
                TextAction("All") { edit { $0.fansOff.subtract(ids); $0.otherOff = false } }.accessibilityLabel("Show every fan")
                Text("·").tide(.secondary).foregroundStyle(Tide.textMuted)
                TextAction("None") { edit { $0.fansOff.formUnion(ids); $0.otherOff = true } }.accessibilityLabel("Hide every fan")
            }
        }
        TideGroup {
            ForEach(s.view.fans, id: \.id) { f in
                let name = s.fanNames[f.id].flatMap { $0.isEmpty ? nil : $0 } ?? "A fan"
                FanSwitchRow(photo: s.fanImages[f.id] ?? 0, name: name, count: f.count, isOn: Binding(get: { f.on }, set: { on in edit { if on { $0.fansOff.remove(f.id) } else { $0.fansOff.insert(f.id) } } }),
                             divider: s.view.otherFans > 0 || f.id != s.view.fans.last?.id)
            }
            if s.view.otherFans > 0 {
                SwitchRow("Everyone else · \(s.view.otherFans) fans", count: s.view.otherCount, isOn: Binding(get: { !sel.otherOff }, set: { _ in edit { $0.otherOff.toggle() } }), divider: false)
            }
        }
    }
}

/// A fan of Who bought: photo, name, how many of the held items they bought, and a switch (FSHEET-10).
private struct FanSwitchRow: View {
    let photo: Int64, name: String, count: Int, isOn: Binding<Bool>, divider: Bool
    var body: some View {
        HStack(spacing: 12) {
            PhotoTile(imageId: photo, size: 28, radius: 14, px: 9)
            Text(name).tide(.body).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
            Text(count.formatted()).tide(.count).foregroundStyle(Tide.textMuted)
            TideSwitch(name, isOn: isOn)
        }
        .padding(.horizontal, 16).frame(minHeight: 50)
        .overlay(alignment: .bottom) { if divider { Rectangle().fill(Tide.outline).frame(height: 0.5).padding(.leading, 16) } }
        .accessibilityElement(children: .combine).accessibilityValue(isOn.wrappedValue ? "On" : "Off")
    }
}
