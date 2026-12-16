import BPLogic
import BPModel
import BPTheme
import SwiftUI

extension View {
    /// A `List` row that is the screen's own: no insets, no rule, no ground of its own.
    func tideRow() -> some View { listRowInsets(EdgeInsets()).listRowBackground(Color.clear).listRowSeparator(.hidden) }
}

/// A list of recommended albums (FORYOU, LIKE, SCENE): For you is this with the server's nightly list, a Like this list and a radio's list hand over their own
/// rows, heading and note. `title` is the tab's, when the list is a tab's page (For you under Feed): the system's large title, and `header` its switch.
/// Without it the heading is in the page, and `head` takes its place when a list has more to say than its name (a radio's cover and Play).
/// `onHide`: Not for me, by a swipe to the left or by name for VoiceOver; it answers whether the entry was taken. Nil, and rows neither swipe nor offer it.
public struct RecsScreen: View {
    let s: RecsState
    let playing: String?, starting: String?
    let onRetry: () -> Void
    let onSelect: (@escaping (RecSelection) -> RecSelection) -> Void
    let onOpen: (RecRow) -> Void, onPlay: (RecRow) -> Void, onQueue: (RecRow) -> Void, onMarkHeard: (RecRow) -> Void
    let onHide: ((RecRow) async -> Bool)?
    let onLike: ((RecRow) -> Void)?
    /// Spec 026: an order pressed in the sheet, true for Your taste; and Try again on its line.
    let onOrder: (Bool) -> Void, onTasteRetry: () -> Void
    let onShare: (RecRow) -> Void
    /// One of `RecsState.choices` pressed, by its place.
    let onChoose: (Int) -> Void
    let title: String?
    let header: AnyView?, head: AnyView?
    @State private var sheet = false
    @Environment(\.guest) private var guest
    @AccessibilityFocusState private var headingFocus: Bool

    public init(s: RecsState, playing: String?, starting: String?, onRetry: @escaping () -> Void, onSelect: @escaping (@escaping (RecSelection) -> RecSelection) -> Void,
                onOpen: @escaping (RecRow) -> Void, onPlay: @escaping (RecRow) -> Void, onQueue: @escaping (RecRow) -> Void, onMarkHeard: @escaping (RecRow) -> Void,
                onHide: ((RecRow) async -> Bool)?, onLike: ((RecRow) -> Void)? = nil, onOrder: @escaping (Bool) -> Void = { _ in }, onTasteRetry: @escaping () -> Void = {},
                onShare: @escaping (RecRow) -> Void = { _ in }, onChoose: @escaping (Int) -> Void = { _ in }, title: String? = nil, header: AnyView? = nil, head: AnyView? = nil) {
        self.s = s; self.playing = playing; self.starting = starting; self.onRetry = onRetry; self.onSelect = onSelect; self.onOpen = onOpen; self.onPlay = onPlay; self.onQueue = onQueue
        self.onMarkHeard = onMarkHeard; self.onHide = onHide; self.onLike = onLike; self.onOrder = onOrder; self.onTasteRetry = onTasteRetry; self.onShare = onShare; self.onChoose = onChoose
        self.title = title; self.header = header; self.head = head
    }

    private func edit(_ f: @escaping (inout RecSelection) -> Void) { onSelect { var n = $0; f(&n); return n } }

    public var body: some View {
        let sel = s.selection, c = s.view.counts
        List {
            VStack(alignment: .leading, spacing: 0) {
                if let header { header.padding(.horizontal, Lists.pad) }
                if title == nil {
                    if let head { head } else { PageHeading(text: s.heading).accessibilityFocused($headingFocus) }
                }
                // Over a list: its note, and Retry beside it when the list is a kept one and asking again can help (020 AC-26).
                if s.standing.list, let note = s.standing.note {
                    HStack {
                        Text(note).tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
                        if s.standing.retry { TextAction("Retry", action: onRetry) }
                    }
                    .padding(.horizontal, Lists.pad).padding(.top, 4)
                    .onChange(of: note) { if s.announce { AccessibilityNotification.Announcement($1).post() } }
                }
            }
            .tideRow()
            if !s.standing.list {
                // In place of the list: why there is none, in one line, and Retry where asking again can help.
                PlaceholderText(s.standing.note ?? "Loading…", action: s.standing.retry ? "Retry" : nil, onAction: onRetry).tideRow()
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    if !guest { ChipRow(chips: [
                        ChipSpec(name: "Unheard only", count: c.unheard, on: sel.unheardOnly) { edit { $0.unheardOnly.toggle() } },
                        ChipSpec(name: "New to me", count: c.newToMe, on: sel.newToMe) { edit { $0.newToMe.toggle() } },
                        ChipSpec(name: "New releases", count: c.newOnly, on: sel.newOnly) { edit { $0.newOnly.toggle() } },
                    ]) }
                    // A list that lands with no note is announced by this line (020 AC-25).
                    CountLine(text: "\(s.view.shown.formatted()) of \(s.view.total.formatted()) albums")
                        .onChange(of: s.view.shown) { if s.announce && s.standing.note == nil { AccessibilityNotification.Announcement("\($1) of \(s.view.total) albums").post() } }
                    TasteLineView(note: s.taste, onRetry: onTasteRetry)
                }
                .tideRow()
                switch s.view.empty {
                case .noList?: PlaceholderText("No list yet.").tideRow()
                case .nothingLeft?: PlaceholderText("Nothing left in this list. It is rebuilt every night.").tideRow()
                case .filtered?: PlaceholderText("Nothing left under these filters", action: "Clear filters") { onSelect { _ in RecSelection() } }.tideRow()
                case nil: EmptyView()
                }
                ForEach(s.view.rows, id: \.row.key) { e in rowView(e) }
            }
        }
        .listStyle(.plain)
        .task(id: s.key) { if s.announce { await Task.yield(); headingFocus = true } }
        .navigationTitle(title ?? "").titleBar(large: title != nil)
        .toolbar {
            if s.standing.list { ToolbarItem(placement: .barTrailing) { BarButton(icon: .filters, label: guest ? "Order" : "Filters") { sheet = true } } }
        }
        .sheet(isPresented: $sheet) { RecSheet(s: s, onSelect: onSelect, onOrder: onOrder, onTasteRetry: onTasteRetry, onChoose: onChoose) }
        .screenBackground()
    }

    private func rowView(_ e: RecEntry) -> some View {
        let r = e.row
        // What the swipe does, by name, for VoiceOver; the row's own press still opens the album. Not for me comes last, and the row stays.
        var actions = [RowAction(name: "Add to the queue") { onQueue(r) }]
        if !e.heard && !guest { actions.append(RowAction(name: "Mark as heard") { onMarkHeard(r) }) }
        if let onHide { actions.append(RowAction(name: "Not for me") { Task { _ = await onHide(r) } }) }
        return StoryRow(r: RowView(key: r.key, title: r.title, artist: r.artist, artId: r.artId, line: r.reason, heard: e.heard), item: HeartItem(key: r.key, type: r.type, id: r.itemId, bandId: r.bandId),
                        isPlaying: playing == r.key, // A guest has no album page: a press on the row plays it.
                        isStarting: starting == r.key, onOpen: { if guest { onPlay(r) } else { onOpen(r) } }, onPlay: { onPlay(r) }, onShare: { onShare(r) }, onMarkHeard: { onMarkHeard(r) },
                        onLike: onLike.map { f in { f(r) } }, actions: actions)
            .tideRow()
            .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                if let onHide { Button("Not for me") { Task { _ = await onHide(r) } }.tint(Tide.surface2) }
            }
    }
}

/// The list's sheet (RSHEET): the order where the list has one, and the three filters with what each alone keeps.
struct RecSheet: View {
    let s: RecsState
    let onSelect: (@escaping (RecSelection) -> RecSelection) -> Void
    let onOrder: (Bool) -> Void, onTasteRetry: () -> Void, onChoose: (Int) -> Void
    @Environment(\.guest) private var guest

    private func edit(_ f: @escaping (inout RecSelection) -> Void) { onSelect { var n = $0; f(&n); return n } }

    var body: some View {
        let sel = s.selection, c = s.view.counts
        SheetFrame(title: guest ? "Order" : s.order == nil && s.choices == nil && s.start == nil ? "Filter" : "Sort and filter", resetLabel: "Reset the filters") {
            onSelect { _ in RecSelection() }; s.scenes?.none()
        } content: {
            // Spec 026 AC-9: a Like this list's order; For you has none. The list's own order has one way, Your taste two.
            if let o = s.order {
                SheetHead("Order", hint: "tap Your taste again to reverse")
                SheetOrderRow(label: "List order", chosen: !o.taste, reversed: false, spoken: o.label) { onOrder(false) }
                SheetOrderRow(label: "Your taste", chosen: o.taste, reversed: o.reversed, spoken: o.label) { onOrder(true) }
                TasteLineView(note: s.taste, onRetry: onTasteRetry)
            }
            if let choices = s.choices {
                SheetHead("Order")
                ForEach(Array(choices.enumerated()), id: \.offset) { i, label in SheetOrderRow(label: label, chosen: i == s.chosen, reversed: false, spoken: label) { onChoose(i) } }
            }
            if let start = s.start { StartGroup(s: start) }
            if !guest {
            SheetHead("Filters")
            FilterSwitches(rows: [
                ("Unheard only", c.unheard, sel.unheardOnly, { edit { $0.unheardOnly.toggle() } }),
                ("New to me", c.newToMe, sel.newToMe, { edit { $0.newToMe.toggle() } }),
                ("New releases only", c.newOnly, sel.newOnly, { edit { $0.newOnly.toggle() } }),
            ])
            }
            if let scenes = s.scenes { SceneSection(scenes: scenes) }
        } bottom: { Color.clear.frame(height: 1) }
    }
}
