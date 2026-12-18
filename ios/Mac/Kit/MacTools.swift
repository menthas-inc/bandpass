import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

// The tools over a list (AC-14, AC-15) and the lines a list says: order, range, chips, filters, field, grid or table; status, walk, progress.

struct MacOrderItem: Identifiable {
    let name: String, chosen: Bool, reversed: Bool, shuffle: Bool, run: () -> Void
    var id: String { name }
}
struct MacChipSpec: Identifiable {
    let name: String, count: Int, on: Bool, toggle: () -> Void
    var id: String { name }
}

/// Left to right, wrapping at the width: the tools of a narrow page go on a second line. `ends`: the last one stands at the end of its line.
struct MacFlow: Layout {
    var gap: CGFloat = 6, ends = false
    private func rows(_ w: CGFloat, _ subviews: Subviews) -> [[(Subviews.Element, CGSize)]] {
        var out: [[(Subviews.Element, CGSize)]] = [[]], x: CGFloat = 0
        for s in subviews {
            let z = s.sizeThatFits(.unspecified)
            if x > 0, x + z.width > w { out.append([]); x = 0 }
            out[out.count - 1].append((s, z)); x += z.width + gap
        }
        return out
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let r = rows(proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? 0, height: r.reduce(0) { $0 + ($1.map(\.1.height).max() ?? 0) } + gap * CGFloat(max(0, r.count - 1)))
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = b.minY
        for row in rows(b.width, subviews) {
            var x = b.minX; let h = row.map(\.1.height).max() ?? 0
            for (i, (s, z)) in row.enumerated() {
                if ends, y + h >= b.maxY - 0.5, i == row.count - 1 { x = max(x, b.maxX - z.width) }
                s.place(at: CGPoint(x: x, y: y + h / 2), anchor: .leading, proposal: ProposedViewSize(z)); x += z.width + gap
            }
            y += h + gap
        }
    }
}

/// A menu's button in the look of a chip.
struct MacMenuChip: View {
    let title: String, icon: TideIcon.Name, on: Bool
    var body: some View {
        HStack(spacing: 6) { TideIcon(icon, size: 16); Text(title).mac(.body).lineLimit(1) }
            .foregroundStyle(on ? Tide.ink : Tide.text).padding(.horizontal, 11).frame(height: 30).background(on ? Tide.text : Tide.surface1, in: Capsule()).contentShape(Capsule())
    }
}

/// The Filters chip and the popover it opens.
struct MacFilters<Content: View>: View {
    let on: Int
    @ViewBuilder let content: Content
    @State private var open = false
    var body: some View {
        Button { open = true } label: { MacMenuChip(title: on > 0 ? "Filters \(on)" : "Filters", icon: .filters, on: on > 0) }
            .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel("Filters")
            .popover(isPresented: $open, arrowEdge: .bottom) { ScrollView { VStack(alignment: .leading, spacing: 14) { content }.padding(16) }.frame(width: 340).frame(maxHeight: 560) }
    }
}

struct MacOrderMenu: View {
    let order: String, orders: [MacOrderItem]
    var body: some View {
        Menu {
            ForEach(orders) { o in
                Button { o.run() } label: { if o.chosen { Label(o.name, systemImage: o.reversed ? "arrow.up" : "arrow.down") } else { Text(o.name) } }
                    .accessibilityValue(o.chosen ? (o.shuffle ? "Chosen, press to shuffle again" : "Chosen, press to reverse") : "")
            }
        } label: { MacMenuChip(title: order, icon: .sort, on: false) }
            .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).accessibilityLabel("Order: \(order)")
    }
}

/// The order, the range, the chips and the filters on the left; what is shown, the field and grid or table on the right. They stay at the top while the list scrolls.
struct MacTools<Filters: View>: View {
    let order: String, reversed: Bool, orders: [MacOrderItem]
    var range: FeedRange? = nil, pickRange: (FeedRange) -> Void = { _ in }
    let chips: [MacChipSpec]
    /// How many filters in the popover are on.
    var filtersOn = 0
    let count: String
    @Binding var query: String
    @Binding var table: Bool
    @ViewBuilder let filters: Filters
    @FocusState private var focus: Bool

    var body: some View {
        MacFlow(ends: true) {
            if !orders.isEmpty { MacOrderMenu(order: order, orders: orders) }
            if let range {
                MacSegments(items: FeedRange.allCases.map { (value: $0, title: $0.label, icon: nil) }, selection: range, pick: pickRange).accessibilityElement(children: .contain).accessibilityLabel("Range")
            }
            ForEach(chips) { c in MacChip(c.name, count: c.count, on: c.on, action: c.toggle) }
            MacFilters(on: filtersOn) { filters }
            HStack(spacing: 8) {
                Text(count).mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1).fixedSize()
                MacField(prompt: "Filter this list", radius: 15, text: $query, focus: $focus).frame(width: 170)
                MacSegments(items: [(value: false, title: "Grid", icon: TideIcon.Name.grid), (value: true, title: "List", icon: .table)], selection: table) { table = $0 }
            }
        }
        .padding(.horizontal, Mac.pad).padding(.vertical, 10).background(Tide.mapBase.opacity(0.94))
    }
}

// MARK: - What a filter popover holds

struct MacPopHead: View {
    let title: String
    var body: some View { Text(title).mac(.small).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader) }
}

/// One switch of a popover with the count it alone keeps.
struct MacSwitch: View {
    let title: String, count: Int?, on: Bool, action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                TideIcon(on ? .check : .plus, size: 15).foregroundStyle(on ? Tide.accent : Tide.textMuted).opacity(on ? 1 : 0.4)
                Text(title).mac(.body).foregroundStyle(on ? Tide.accent : Tide.text).lineLimit(1)
                Spacer(minLength: 8)
                if let count { Text(count.formatted()).mac(.number).foregroundStyle(Tide.textMuted) }
            }
            .frame(minHeight: 30).contentShape(Rectangle())
        }
        .buttonStyle(.plain).pointerStyle(.link).accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Where the order Your taste stands, and Try again where asking again can help.
struct MacTasteLine: View {
    let note: TasteNote, retry: () -> Void
    var body: some View {
        if let line = note.line {
            HStack { Text(line).mac(.small).foregroundStyle(Tide.textMuted); Spacer(minLength: 8); if note.retry { Button("Try again", action: retry).buttonStyle(.plain).foregroundStyle(Tide.accent).pointerStyle(.link) } }
                .onChange(of: line) { NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: $1]) }
        }
    }
}

/// "Albums start on": one choice of the list's offers, one radio each (036).
struct MacStartGroup: View {
    let s: StartUi
    var body: some View {
        MacPopHead(title: "Albums start on")
        VStack(alignment: .leading, spacing: 0) {
            ForEach(s.offered, id: \.self) { o in
                Button { s.onPick(o) } label: {
                    HStack(spacing: 8) {
                        TideIcon(o == s.chosen ? .check : .plus, size: 15).foregroundStyle(Tide.accent).opacity(o == s.chosen ? 1 : 0)
                        Text(o.label).mac(.body).foregroundStyle(o == s.chosen ? Tide.accent : Tide.text); Spacer(minLength: 0)
                    }.frame(minHeight: 30).contentShape(Rectangle())
                }
                .buttonStyle(.plain).pointerStyle(.link).accessibilityAddTraits(o == s.chosen ? .isSelected : [])
            }
        }
        MacTasteLine(note: TasteNote(line: s.note.line), retry: {})
    }
}

/// The fan's scenes over a list, radios in the person's words: a switch each, None, and More.
struct MacScenes: View {
    let scenes: SceneUi
    var body: some View {
        HStack { MacPopHead(title: "Radios"); Spacer(minLength: 8); if scenes.any { Button("None", action: scenes.none).buttonStyle(.plain).foregroundStyle(Tide.accent).pointerStyle(.link).accessibilityLabel("Show every radio") } }
        ForEach(scenes.group.rows, id: \.id) { r in MacSwitch(title: r.label, count: r.count, on: r.on) { scenes.press(r.id) } }
        if scenes.group.more > 0 { Button("More (\(scenes.group.more))", action: scenes.expand).buttonStyle(.plain).foregroundStyle(Tide.accent).pointerStyle(.link) }
    }
}

// MARK: - What a list says

/// The words of a status, with Retry where it applies, and after five seconds of loading the slow line.
struct MacStatus: View {
    let status: Status, failed: String, retry: () -> Void
    @State private var slow = false
    var body: some View {
        let again: Bool = { if case .noConnection = status { return true }; return status == .failed }()
        // A stack, not a Group: a Group with nothing in it runs no task.
        VStack(alignment: .leading, spacing: 0) {
            if let text = status == .loading && slow ? BPLogic.StatusLine.slow : statusText(status, failed) { MacNote(text: text, action: again ? "Retry" : nil, run: retry) }
        }
        .task(id: status) {
            slow = false
            guard status == .loading else { return }
            try? await Task.sleep(for: .milliseconds(BPLogic.StatusLine.slowMs)); slow = true
        }
    }
}

/// A muted line with its one action beside it.
struct MacNote: View {
    let text: String, action: String?, run: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            Text(text).mac(.body).foregroundStyle(Tide.textMuted)
            if let action { Button(action, action: run).buttonStyle(.plain).foregroundStyle(Tide.accent).mac(.body).pointerStyle(.link).fixedSize() }
            Spacer(minLength: 0)
        }
        .frame(minHeight: 36).accessibilityElement(children: .combine)
    }
}

/// A walk or a slow order's read: the words, how far it is, and Stop.
struct MacProgress: View {
    let text: String, fraction: Double, stop: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            MacNote(text: text, action: "Stop", run: stop)
            ProgressView(value: fraction).tint(Tide.accent).accessibilityLabel(text)
        }
    }
}

/// What stands in the place of a list that has nothing to show, and the one action that fixes it.
struct MacEmpty: View {
    let title: String, action: String?, run: () -> Void
    var body: some View {
        VStack(spacing: 10) {
            Text(title).mac(.title).foregroundStyle(Tide.text)
            if let action { MacButton(action, action: run) }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 56).accessibilityElement(children: .combine)
    }
}
