import AppKit
import BPLogic
import BPModel
import BPTheme
import BPUI
import SwiftUI

// The pieces every page of the Mac is made of: a cover, a card, a row, the grid and the table, a shelf. Sizes and words are the prototype's (design/mac/prototype/app.css).

/// A square cover as wide as the room it is given, drawn once its side is known.
struct MacCover: View {
    let url: URL?, radius: CGFloat
    @State private var side: CGFloat = 0
    var body: some View {
        Color.clear.aspectRatio(1, contentMode: .fit)
            .overlay(alignment: .topLeading) { if side > 0 { Art(url, radius: radius, size: side) } }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { side = $0 }
    }
}

/// A round button over a cover or in a row's end: hidden until the mouse or the keyboard is on its card.
struct MacFab: View {
    let icon: TideIcon.Name, label: String, size: CGFloat, main: Bool, shown: Bool, action: () -> Void
    @State private var over = false
    var body: some View {
        Button(action: action) {
            TideIcon(icon, size: main ? 20 : 17).foregroundStyle(main ? Tide.onAccent : Tide.text).frame(width: size, height: size)
                .background(main ? Tide.accent : over ? Tide.miniPlayer : Tide.mapBase.opacity(0.82), in: Circle()).contentShape(Circle())
        }
        .buttonStyle(.plain).onHover { over = $0 }.pointerStyle(.link).quiet(shown).accessibilityLabel(label).help(label)
    }
}

/// Out of sight until the mouse is on its card, or the keyboard on the control itself; a screen reader always has it (AC-44).
private struct Quiet: ViewModifier {
    let shown: Bool
    @FocusState private var focus: Bool
    func body(content: Content) -> some View { content.focused($focus).opacity(shown || focus ? 1 : 0.001) }
}
extension View { func quiet(_ shown: Bool) -> some View { modifier(Quiet(shown: shown)) } }

/// What a card or a row says is on: playing, starting, and what the play control does.
@MainActor private struct NowState {
    let item: MacItem
    private let p: Playing
    init(item: MacItem) { self.item = item; p = Playing.shared }
    var playing: Bool { p.ref?.releaseKey == item.key }
    var sounding: Bool { playing && p.sounding }
    var starting: Bool { p.starting == item.key }
    var icon: TideIcon.Name { sounding ? .pause : .play }
    var verb: String { sounding ? "Pause" : "Play" }
}

/// The heart, hidden for what is owned (an owned release is not a wish).
private struct MacHeart: View {
    let item: MacItem, size: CGFloat, main: Bool, shown: Bool
    var body: some View {
        let state = Playing.shared.heart(item.key), on = state == .on
        if !AppModel.shared.owned.contains(item.key) {
            MacFab(icon: on ? .heartFilled : .heart, label: "Wishlist \(item.title), \(on ? "on your wishlist" : "not on your wishlist")", size: size, main: false, shown: shown || on) { Playing.shared.press(item.heart) }
        }
    }
}

/// The price as plain text, or Owned.
private struct MacCost: View {
    let item: MacItem
    var body: some View {
        if AppModel.shared.owned.contains(item.key) {
            HStack(spacing: 4) { TideIcon(.owned, size: 14); Text("Owned").mac(.tiny) }.foregroundStyle(Tide.textMuted)
        } else if !item.cost.isEmpty {
            let held = CartStore.shared.holds(item)
            Button { CartStore.shared.buying = item } label: { HStack(spacing: 4) { if held { TideIcon(.cart, size: 13) }; Text(item.cost).mac(.tiny).lineLimit(1) }.foregroundStyle(held ? Tide.accent : Tide.text) }
                .buttonStyle(.plain).pressable().accessibilityLabel("Buy \(item.title), \(item.cost)\(held ? ", in the cart" : "")")
        }
    }
}

/// A middle click on the view's own rectangle: SwiftUI has none, and a browser's tab opens with it (AC-2).
private struct MiddleClick: NSViewRepresentable {
    let action: () -> Void
    func makeNSView(context: Context) -> Catcher { let v = Catcher(); v.action = action; return v }
    func updateNSView(_ v: Catcher, context: Context) { v.action = action }
    static func dismantleNSView(_ v: Catcher, coordinator: ()) { v.stop() }
    final class Catcher: NSView {
        var action: () -> Void = {}
        private var monitor: Any?
        override func viewDidMoveToWindow() {
            stop()
            guard window != nil else { return }
            monitor = NSEvent.addLocalMonitorForEvents(matching: .otherMouseUp) { [weak self] e in
                if let self, e.buttonNumber == 2, e.window === self.window, self.bounds.contains(self.convert(e.locationInWindow, from: nil)) { self.action(); return nil }
                return e
            }
        }
        func stop() { if let monitor { NSEvent.removeMonitor(monitor) }; monitor = nil }
        override func hitTest(_ point: NSPoint) -> NSView? { nil }
    }
}
extension View {
    /// Opens `page` in a tab behind this one on a middle click.
    func opensInTab(_ page: Page) -> some View { background(MiddleClick { AppModel.shared.nav.open(page) }) }
}

/// A cover card: 168 wide, 150 in a narrow window, as wide as its grid's column (AC-14).
struct MacCard: View {
    let item: MacItem, play: (MacItem) -> Void
    @Environment(Picked.self) private var picked: Picked?
    @State private var over = false
    var body: some View {
        let now = NowState(item: item), shown = over || now.playing, app = AppModel.shared
        VStack(alignment: .leading, spacing: 2) {
            // The buttons lie over the cover's, not in it: a button inside a button's label gets no click of its own.
            Button { app.nav.show(item.page) } label: { MacCover(url: item.art, radius: 10).contentShape(Rectangle()) }
                .buttonStyle(.plain).pointerStyle(.link).accessibilityLabel(item.title).accessibilityAddTraits(.isLink)
                .overlay(alignment: .topLeading) {
                    // Heard first, so it keeps its place; owned holds the box's place until the mouse is on the card.
                    HStack(spacing: 2) {
                        if item.heard { MacHeard(title: item.title).allowsHitTesting(false).padding(4) }
                        ZStack {
                            PickBox(item: item, shown: over)
                            if app.owned.contains(item.key), !over, picked?.any != true { MacOwnedMark().allowsHitTesting(false).padding(4) }
                        }
                    }.padding(4)
                }
                .overlay(alignment: .bottomTrailing) { MacPlay(item: item, now: now, shown: shown, play: play).padding(8) }
                .overlay(alignment: .topTrailing) {
                    HStack(spacing: 6) {
                        Menu { MacItemMenu(item: item) } label: { TideIcon(.more, size: 17).foregroundStyle(Tide.text).frame(width: 30, height: 30).background(Tide.mapBase.opacity(0.82), in: Circle()).contentShape(Circle()) }
                            .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).quiet(shown).accessibilityLabel("More actions, \(item.title)").help("More")
                        MacHeart(item: item, size: 30, main: false, shown: shown)
                        DownloadMark(key: item.key, title: item.title, round: true, shown: shown)
                    }.padding(8)
                }
                .overlay(alignment: .bottomLeading) {
                    if let like = app.likeThis, MacPage.has(.at(.like(""))) { MacFab(icon: .moreLike, label: "More like \(item.title)", size: 30, main: false, shown: shown) { like(item.seed) }.padding(8) }
                }
                .padding(.bottom, 5)
            MacLink(item.title, .strong, color: now.playing ? Tide.accent : Tide.text, to: item.page)
            MacLink(item.artist, .small, color: Tide.textMuted, to: item.bandPage)
            HStack(spacing: 6) { Text(item.line).mac(.tiny).foregroundStyle(Tide.textMuted).lineLimit(1); Spacer(minLength: 0); MacCost(item: item) }.frame(minHeight: 24).padding(.top, 2)
        }
        .onHover { over = $0 }.contentShape(Rectangle()).opensInTab(item.page)
        .contextMenu { MacItemMenu(item: item) }
        .draggable(item, picked)
        .accessibilityElement(children: .contain).accessibilityValue(now.playing ? "Playing" : "")
    }
}

private struct MacPlay: View {
    let item: MacItem, now: NowState, shown: Bool, play: (MacItem) -> Void
    var body: some View {
        if item.playable {
            ZStack {
                MacFab(icon: now.icon, label: "\(now.verb) \(item.title)", size: 40, main: true, shown: shown || now.starting) { play(item) }
                if now.starting { ProgressView().controlSize(.small).tint(Tide.onAccent).allowsHitTesting(false) }
            }
        }
    }
}

private struct MacHeard: View {
    let title: String
    var body: some View {
        TideIcon(.headphonesHeard, size: 14).foregroundStyle(Tide.ink).frame(width: 22, height: 22).background(Tide.mark, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .accessibilityElement(children: .ignore).accessibilityLabel("\(title), heard")
    }
}

/// Owned, in the select box's place; the price line says it in words, so a screen reader skips it.
private struct MacOwnedMark: View {
    var body: some View {
        TideIcon(.owned, size: 14).foregroundStyle(Tide.text).frame(width: 22, height: 22).background(Tide.mapBase.opacity(0.82), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// The cards of a list: as many columns as the width gives, each at least the card's width and as wide as its share.
struct MacGrid<Content: View>: View {
    @Environment(\.windowWidth) private var window
    @ViewBuilder let content: Content
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: Mac.card(window)), spacing: 18, alignment: .top)], alignment: .leading, spacing: 22) { content }
    }
}

// MARK: - The table

/// Columns of a row: a fixed width, or a share of what is left with a least width (the prototype's `grid-template-columns`).
struct MacColumns: Layout {
    enum Col { case fixed(CGFloat), share(CGFloat, min: CGFloat) }
    let cols: [Col], gap: CGFloat
    private func widths(_ total: CGFloat) -> [CGFloat] {
        let free = total - gap * CGFloat(max(0, cols.count - 1)) - cols.reduce(0) { if case .fixed(let w) = $1 { $0 + w } else { $0 } }
        var share = cols.map { c -> CGFloat? in if case .share(let f, _) = c { f } else { nil } }, out = cols.map { c -> CGFloat in if case .fixed(let w) = c { w } else { 0 } }
        var left = free, parts = share.compactMap { $0 }.reduce(0, +)
        // A share under its least takes the least and the others divide the rest.
        for _ in cols.indices {
            var again = false
            for (i, c) in cols.enumerated() where share[i] != nil { if case .share(_, let m) = c, left * share[i]! / parts < m { out[i] = m; left -= m; parts -= share[i]!; share[i] = nil; again = true } }
            if !again { break }
        }
        for i in cols.indices where share[i] != nil { out[i] = left * share[i]! / max(parts, 0.001) }
        return out
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { CGSize(width: proposal.width ?? 600, height: subviews.map { $0.sizeThatFits(.unspecified).height }.max() ?? 0) }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX
        for (s, w) in zip(subviews, widths(b.width)) { s.place(at: CGPoint(x: x, y: b.midY), anchor: .leading, proposal: ProposedViewSize(width: w, height: b.height)); x += w + gap }
    }
}

extension MacColumns {
    /// The table's columns at a page's width: two go under 1000 points (the line and the date).
    static func table(compact: Bool) -> MacColumns {
        compact ? MacColumns(cols: [.fixed(30), .fixed(44), .share(2, min: 120), .share(1.3, min: 90), .fixed(196)], gap: 12)
                : MacColumns(cols: [.fixed(30), .fixed(44), .share(2.2, min: 140), .share(1.3, min: 100), .share(1.1, min: 90), .fixed(84), .fixed(196)], gap: 12)
    }
}

struct MacTableHead: View {
    let compact: Bool
    var body: some View {
        MacColumns.table(compact: compact).callAsFunction {
            Color.clear; Color.clear; Text("Title"); Text("Artist")
            if !compact { Color.clear; Text("Date") }
            Color.clear
        }
        .mac(.tiny).foregroundStyle(Tide.textMuted).padding(.horizontal, 10).frame(height: 30).accessibilityHidden(true)
    }
}

/// One row of the table: number or wave, cover, title and artist as links, the line, then what a mouse over it brings.
struct MacRow: View {
    let item: MacItem, index: Int, compact: Bool, play: (MacItem) -> Void
    @Environment(Picked.self) private var picked: Picked?
    @State private var over = false
    var body: some View {
        let now = NowState(item: item), shown = over || now.playing, app = AppModel.shared
        MacColumns.table(compact: compact).callAsFunction {
            ZStack {
                if picked?.any != true, !over { if now.sounding { Wave(playing: true) } else { Text("\(index + 1)").mac(.number).foregroundStyle(Tide.textMuted) } }
                PickBox(item: item, shown: over)
            }.frame(maxWidth: .infinity)
            Button { app.nav.show(item.page) } label: { Art(item.art, radius: 8, size: 44) }.buttonStyle(.plain).pointerStyle(.link).accessibilityHidden(true)
            MacLink(item.title, .body, color: now.playing ? Tide.accent : Tide.text, to: item.page).frame(maxWidth: .infinity, alignment: .leading)
            MacLink(item.artist, .body, color: Tide.textMuted, to: item.bandPage).frame(maxWidth: .infinity, alignment: .leading)
            if !compact {
                Text(item.line).mac(.body).foregroundStyle(Tide.textMuted).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                Text(item.date > 0 ? Date(timeIntervalSince1970: Double(item.date)).formatted(.iso8601.year().month().day()) : "").mac(.number).foregroundStyle(Tide.textMuted)
            }
            HStack(spacing: 2) {
                Spacer(minLength: 0)
                if item.playable { MacIconFab(icon: now.icon, label: "\(now.verb) \(item.title)", shown: shown) { play(item) } }
                MacRowHeart(item: item, shown: shown)
                DownloadMark(key: item.key, title: item.title, shown: shown)
                if let like = app.likeThis, MacPage.has(.at(.like(""))) { MacIconFab(icon: .moreLike, label: "More like \(item.title)", shown: shown) { like(item.seed) } }
                Menu { MacItemMenu(item: item) } label: { TideIcon(.more, size: 18).foregroundStyle(Tide.textMuted).frame(width: 30, height: 30).contentShape(Rectangle()) }
                    .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).quiet(shown).accessibilityLabel("More actions, \(item.title)")
                MacCost(item: item).padding(.leading, 6)
            }
        }
        .padding(.horizontal, 10).frame(minHeight: 56)
        .background(now.playing ? Tide.accentTint : over ? Tide.surface1 : .clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .onHover { over = $0 }.contentShape(Rectangle()).opensInTab(item.page)
        .contextMenu { MacItemMenu(item: item) }
        .draggable(item, picked)
        .accessibilityElement(children: .contain).accessibilityValue(now.playing ? "Playing" : "")
    }
}

/// A 30-point icon of a row's end.
struct MacIconFab: View {
    let icon: TideIcon.Name, label: String, shown: Bool, action: () -> Void
    var body: some View { MacIcon(icon, label, action: action).quiet(shown) }
}
private struct MacRowHeart: View {
    let item: MacItem, shown: Bool
    var body: some View {
        if !AppModel.shared.owned.contains(item.key) {
            let on = Playing.shared.heart(item.key) == .on
            MacIcon(on ? .heartFilled : .heart, "Wishlist \(item.title), \(on ? "on your wishlist" : "not on your wishlist")", on: on) { Playing.shared.press(item.heart) }.quiet(shown || on)
        }
    }
}

// MARK: - A shelf

/// A row that scrolls sideways, whose title leads to its whole list; two buttons show while the mouse is over it (AC-14).
struct MacShelf<Content: View>: View {
    let title: String, count: String?, go: Page?, ids: [String]
    /// A button of its own beside the two that scroll, as Radio's Show others.
    var extra: (icon: TideIcon.Name, label: String, run: () -> Void)?
    @ViewBuilder let content: (String) -> Content
    @Environment(\.windowWidth) private var window
    @State private var over = false
    @State private var at: String?
    var body: some View {
        let card = Mac.card(window)
        VStack(alignment: .leading, spacing: 20) {
            HStack(spacing: 12) {
                if let go { MacLink(title, .section, color: Tide.text, to: go) } else { Text(title).mac(.section).lineLimit(1) }
                if let count { Text(count).mac(.number).foregroundStyle(Tide.textMuted).padding(.top, 12) }
                Spacer(minLength: 0)
                if let extra { MacIcon(extra.icon, extra.label, action: extra.run) }
                MacIcon(.back, "Scroll back") { step(-1) }.quiet(over)
                MacIcon(.chevron, "Scroll on") { step(1) }.quiet(over)
            }
            .padding(.horizontal, Mac.pad)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 18) { ForEach(ids, id: \.self) { content($0).frame(width: card).id($0) } }.scrollTargetLayout().padding(.horizontal, Mac.pad)
            }
            .scrollPosition(id: $at, anchor: .leading).scrollTargetBehavior(.viewAligned)
        }
        .padding(.horizontal, -Mac.pad).onHover { over = $0 }
    }
    /// Three covers at a time, as far as the row goes.
    private func step(_ d: Int) {
        let i = at.flatMap { ids.firstIndex(of: $0) } ?? 0
        withAnimation(.smooth(duration: 0.3)) { at = ids[min(max(i + 3 * d, 0), max(ids.count - 1, 0))] }
    }
}
