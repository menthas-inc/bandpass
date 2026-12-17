import BPLogic
import BPModel
import BPTheme
import SwiftUI

/// What the list screens share. A namespace, so the two halves of BPUI never meet over a name.
public enum Lists {
    static let pad = Tide.Size.screenPad
    /// The designs draw a row's art at 68, a step under Android's 76 (the phone is narrower).
    static let art: CGFloat = 68, artRadius: CGFloat = 17
    /// The title of the Collection tab's four pages: parity OWNED-01 says "My collection", the drawings "Collection".
    static let collectionTitle = "My collection"
    static let nameMax = 100

    /// A playlist's name as the sync keeps it: control and invisible characters out, trimmed, at most 100 (PLS-02).
    public static func cleanName(_ s: String) -> String? {
        var out = String.UnicodeScalarView()
        for u in s.unicodeScalars { switch u.properties.generalCategory { case .control, .format, .surrogate, .privateUse, .unassigned: break; default: out.append(u) } }
        let t = String(String(out).trimmingCharacters(in: .whitespacesAndNewlines).prefix(nameMax))
        return t.isEmpty ? nil : t
    }

    public static func tracks(_ n: Int) -> String { n == 1 ? "1 track" : "\(n.formatted()) tracks" }

    /// A release's year, in UTC, as the band page says it (BAND-11).
    static func year(_ seconds: Int64) -> String? {
        guard seconds > 0 else { return nil }
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!
        return String(c.component(.year, from: Date(timeIntervalSince1970: Double(seconds))))
    }

    static func url(_ s: String?) -> URL? { s.flatMap(URL.init(string:)) }
}

extension EnvironmentValues {
    /// Art from memory by its id, for the gallery, where nothing is fetched. Nil in the app.
    @Entry var listArt: ListArtSource? = nil
}

/// Where the gallery's art comes from (a struct, so the environment does not hold a bare closure).
struct ListArtSource { let image: (Int64) -> CGImage? }

/// A cover or a photo by its id (G-24): from the network in the app, from `listArt` in the gallery.
struct ArtTile: View {
    let artId: Int64, size: CGFloat, radius: CGFloat
    @Environment(\.listArt) private var listArt
    var body: some View {
        if let img = listArt?.image(artId) { Art(image: img, radius: radius, size: size) } else { Art(Lists.url(TrackRef.artUrl(artId, size: 16)), radius: radius, size: size) }
    }
}

/// A photo by `imageUrl` (a band's, a fan's): the id again from `listArt` in the gallery.
struct PhotoTile: View {
    let imageId: Int64, size: CGFloat, radius: CGFloat, px: Int
    @Environment(\.listArt) private var listArt
    var body: some View {
        if let img = listArt?.image(imageId) { Art(image: img, radius: radius, size: size) } else { Art(Lists.url(imageUrl(imageId, size: px)), radius: radius, size: size) }
    }
}

/// A named thing a row's menu and a screen reader both offer.
struct RowAction: Identifiable {
    let name: String, run: () -> Void
    var id: String { name }
}

/// The long press of a list row (G-09): More like this and Share, the same two by name for VoiceOver. With neither, no menu.
struct LikeableMenu: ViewModifier {
    let title: String, onLike: (() -> Void)?, onShare: (() -> Void)?
    func body(content: Content) -> some View {
        content
            .contextMenu {
                if let onLike { Button(action: onLike) { Label { Text("More like this") } icon: { TideIcon.image(.moreLike) } }.accessibilityLabel("More like this, \(title)") }
                if let onShare { Button(action: onShare) { Label { Text("Share") } icon: { TideIcon.image(.share) } }.accessibilityLabel("Share \(title)") }
            }
    }
}

extension View {
    func likeable(_ title: String, onLike: (() -> Void)?, onShare: (() -> Void)? = nil) -> some View { modifier(LikeableMenu(title: title, onLike: onLike, onShare: onShare)) }
    /// The row's press, 44 pt of it everywhere: a tap on any part that is not a control of its own.
    func rowPress(_ action: @escaping () -> Void) -> some View { contentShape(Rectangle()).onTapGesture(perform: action) }
}

/// The feed's row (G-24): art with its heard mark, title, artist, avatars and a two-line caption, then Heart, Play and More like this.
struct StoryRow: View {
    @Environment(\.guest) private var guest
    let r: RowView, item: HeartItem
    let isPlaying: Bool, isStarting: Bool
    let onOpen: () -> Void, onPlay: () -> Void, onShare: () -> Void, onMarkHeard: () -> Void
    var onLike: (() -> Void)? = nil
    /// What VoiceOver is offered by name, beside the press (FORYOU-09).
    var actions: [RowAction] = []
    @Environment(\.sounding) private var sounding
    @Environment(\.listArt) private var listArt

    @Environment(\.dynamicTypeSize) private var type

    private var art: some View {
        ZStack(alignment: .topLeading) {
            ArtTile(artId: r.artId, size: Lists.art, radius: Lists.artRadius)
            // The 44 pt hit area is centred on a 24 pt chip that sits on the art's corner.
            if !guest { HeardMark(title: r.title, heard: r.heard, action: onMarkHeard).offset(x: -14, y: -14) }
        }
    }

    private var text: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(r.title).tide(.rowTitle).foregroundStyle(isPlaying ? Tide.accent : Tide.text).lineLimit(type.isAccessibilitySize ? 3 : 1)
            Text(r.artist).tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(type.isAccessibilitySize ? 2 : 1)
            (type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))) {
                if !r.avatars.isEmpty { AvatarStack(r.avatars.map { listArt == nil ? Lists.url($0) : nil }) }
                Text(r.line).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(type.isAccessibilitySize ? 4 : 2)
            }
            .padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 13)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityValue(isPlaying ? "Playing" : "")
        .accessibilityAction(.default, onOpen)
        .accessibilityActions { ForEach(actions) { a in Button(a.name, action: a.run) } }
    }

    private var controls: some View {
        HStack(spacing: 0) {
            ItemHeart(item, name: r.title)
            PlayButton(title: r.title, playing: isPlaying && sounding, starting: isStarting, action: onPlay)
            if let onLike { IconButton(.moreLike, label: "More like this, \(r.title)", action: onLike) }
        }
    }

    var body: some View {
        Group {
            // At the largest sizes the controls move under the words, so the title is not squeezed to nothing.
            if type.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) { HStack(alignment: .top, spacing: 0) { art; text }; controls.frame(maxWidth: .infinity, alignment: .trailing) }
            } else {
                HStack(spacing: 0) { art; text; controls }
            }
        }
        .padding(.leading, Lists.pad - 2).padding(.trailing, 6).padding(.vertical, 9)
        .playingRow(isPlaying)
        .rowPress(onOpen)
        .likeable(r.title, onLike: onLike, onShare: onShare)
    }
}

/// A square cover with its Play on the corner, title and a line or two (the owned grid and an artist's, G-07).
struct ArtCell<Lines: View>: View {
    let title: String, artId: Int64, isPlaying: Bool, isStarting: Bool, enabled: Bool
    let onOpen: () -> Void, onPlay: () -> Void
    var onLike: (() -> Void)? = nil
    @ViewBuilder let lines: Lines
    @Environment(\.sounding) private var sounding
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.aspectRatio(1, contentMode: .fit)
                .overlay { GeometryReader { g in ArtTile(artId: artId, size: g.size.width, radius: Tide.Radius.artGrid) } }
                .overlay(alignment: .bottomTrailing) {
                    PlayButton(title: title, playing: isPlaying && sounding, starting: isStarting, enabled: enabled, action: onPlay).padding(8)
                }
            Text(title).tide(.rowTitle).foregroundStyle(isPlaying ? Tide.accent : Tide.text).lineLimit(type.isAccessibilitySize ? 3 : 1).padding(.top, 8)
            lines
        }
        .padding(.bottom, 16)
        .rowPress(onOpen)
        .accessibilityElement(children: .contain)
        .likeable(title, onLike: onLike)
    }
}

/// A chip's description: the chip row and the menu that reaches the same filters read from one list of these.
struct ChipSpec: Identifiable {
    let name: String, count: Int, on: Bool, toggle: () -> Void
    var id: String { name }
}

/// The chips, and the fan's scenes after them (G-12, G-13, G-17), in one scrolling row.
struct ChipRow: View {
    let chips: [ChipSpec]
    var scenes: SceneUi? = nil
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chips) { c in Chip(c.name, count: c.count, isOn: c.on, action: c.toggle) }
                if let scenes {
                    Text("Your scenes").tide(.secondary).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader).padding(.leading, 6)
                    if scenes.any { TextAction("None", action: scenes.none).accessibilityLabel("Show every scene") }
                    ForEach(scenes.group.rows, id: \.id) { r in Chip(r.label, count: r.count, isOn: r.on) { scenes.press(r.id) } }
                    if scenes.group.more > 0 { TextAction("More (\(scenes.group.more))", action: scenes.expand).accessibilityLabel("More scenes, \(scenes.group.more)") }
                }
            }
            .padding(.horizontal, Lists.pad)
        }
        .scrollClipDisabled()
    }
}

/// The sheet's scenes (G-17): a head with None, a switch row each, and More.
struct SceneSection: View {
    let scenes: SceneUi
    var body: some View {
        SheetHead("Your scenes") { if scenes.any { TextAction("None", action: scenes.none).accessibilityLabel("Show every scene") } }
        TideGroup {
            ForEach(Array(scenes.group.rows.enumerated()), id: \.element.id) { i, r in
                SwitchRow(r.label, count: r.count, isOn: Binding(get: { r.on }, set: { _ in scenes.press(r.id) }), divider: i < scenes.group.rows.count - 1)
            }
        }
        if scenes.group.more > 0 { TextAction("More scenes (\(scenes.group.more))", action: scenes.expand).accessibilityLabel("More scenes, \(scenes.group.more)").padding(.horizontal, Lists.pad - 8) }
    }
}

/// Where the order Your taste stands (G-16): a muted line, said politely when it changes, with Try again when asking again can help.
struct TasteLineView: View {
    let note: TasteNote, onRetry: () -> Void
    var body: some View {
        if let line = note.line {
            HStack {
                Text(line).tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
                if note.retry { TextAction("Try again", action: onRetry) }
            }
            .padding(.horizontal, Lists.pad).frame(minHeight: Tide.Size.minTouch)
            .onChange(of: line) { AccessibilityNotification.Announcement($1).post() }
        }
    }
}

/// A status at the top of a list (G-19): the words, and after five seconds of loading the slow line; Retry where WORDS-01 shows it.
struct StatusRow: View {
    let status: Status, failed: String, onRetry: () -> Void
    @State private var slow = false
    init(_ status: Status, failed: String = "Couldn't refresh", onRetry: @escaping () -> Void) { self.status = status; self.failed = failed; self.onRetry = onRetry }
    var body: some View {
        let retry: Bool = { if case .noConnection = status { return true }; return status == .failed }()
        Group {
            if let text = status == .loading && slow ? BPLogic.StatusLine.slow : statusText(status, failed) { BPTheme.StatusLine(text, onRetry: retry ? onRetry : nil) }
        }
        .task(id: status) {
            slow = false
            guard status == .loading else { return }
            try? await Task.sleep(for: .milliseconds(BPLogic.StatusLine.slowMs))
            slow = true
        }
    }
}

/// "Reading back · 3 of 45 days" with Stop (FEED-10).
struct WalkLine: View {
    let walk: Walk, onStop: () -> Void
    var body: some View {
        HStack {
            Text("Reading back · \(walk.done) of \(walk.of) days").tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
            TextAction("Stop", action: onStop)
        }
        .padding(.horizontal, Lists.pad)
        .accessibilityElement(children: .combine).accessibilityValue("\(walk.done) of \(walk.of) days read")
    }
}

/// A slow order's progress and what it left (G-18): "Reading 120 of 312" with Stop, else "Read the next 800" while more are missing.
struct SlowRead: View {
    let slow: Reading?, moreToRead: Int, onStop: () -> Void, onReadNext: () -> Void
    var body: some View {
        if let slow {
            ProgressLine("Reading \(slow.done.formatted()) of \(slow.of.formatted())", fraction: slow.of > 0 ? Double(slow.done) / Double(slow.of) : 0, onStop: onStop)
        } else if moreToRead > 0 {
            TextAction("Read the next 800", action: onReadNext).padding(.horizontal, Lists.pad - 8).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// A list's one muted line (the count under its controls).
struct CountLine: View {
    let text: String
    var body: some View { Text(text).tide(.caption).foregroundStyle(Tide.textMuted).padding(.horizontal, Lists.pad).padding(.top, 4).padding(.bottom, 8) }
}

/// The filled accent pill that plays a page (Play all, Play): a glyph and a word, 44 pt at least.
struct PlayPill: View {
    let title: String, action: () -> Void
    var full = false
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) { TideIcon(.play, size: 18); Text(title).tide(.body).lineLimit(1) }
                .foregroundStyle(Tide.onAccent).padding(.horizontal, 22).frame(maxWidth: full ? .infinity : nil).frame(minHeight: full ? 52 : Tide.Size.controlVisual)
                .background(Tide.accent, in: Capsule()).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle())
        }
        .buttonStyle(ListPress())
    }
}

/// One thing in an order menu: its words, whether it is the chosen one, and what a press does (G-15).
struct OrderItem: Identifiable {
    let name: String, chosen: Bool, reversed: Bool, shuffle: Bool, run: () -> Void
    var id: String { name }
}

/// The order button as a label: the Sort pill's look, for a menu (G-14). The pill itself is a button, which a menu's label cannot hold.
private struct OrderPillLabel: View {
    let label: String, reversed: Bool
    /// The sort arrow; "Albums start on" is not an order, so its pill has none.
    var arrow = true
    var body: some View {
        HStack(spacing: 6) {
            if arrow { TideIcon(.sort, size: 16).rotationEffect(.degrees(reversed ? 180 : 0)).animation(.spring(duration: 0.3), value: reversed) }
            Text(label).tide(.secondary).lineLimit(1)
        }
        .foregroundStyle(Tide.accent).padding(.horizontal, 12).frame(height: Tide.Size.chipVisual)
        .background(Tide.accentTint, in: Capsule()).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle())
    }
}

private struct OrderEntries: View {
    let items: [OrderItem]
    var body: some View {
        ForEach(items) { o in
            Button(action: o.run) {
                if o.chosen { Label(o.name, systemImage: o.reversed ? "arrow.up" : "arrow.down") } else { Text(o.name) }
            }
            .accessibilityValue(o.chosen ? (o.shuffle ? "Chosen, tap to shuffle again" : "Chosen, tap to reverse") : "")
        }
    }
}

/// The order button, with the menu of orders behind it (G-14, G-15), and at the other end the circle that opens the same orders with the filters.
struct OrderControls: View {
    let label: String, reversed: Bool, items: [OrderItem]
    var chips: [ChipSpec] = []
    var scenes: SceneUi? = nil
    var circle = true
    /// Words after the pill, on the same line (an artist's Play all comes before it).
    var leading: AnyView? = nil
    /// And at the other end, before the filters circle (a page's More like this).
    var trailing: AnyView? = nil
    /// Spec 036: Albums start on, a second pill under the order's and the line under it.
    var start: StartUi? = nil
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            row
            if let start { StartMenu(s: start) }
        }
    }

    private var row: some View {
        // At the largest sizes the controls will not share a line, so they stack.
        (type.isAccessibilitySize && (leading != nil || trailing != nil) ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 8))) {
            if let leading { leading }
            Menu { OrderEntries(items: items) } label: { OrderPillLabel(label: label, reversed: reversed) }
                .buttonStyle(ListPress()).accessibilityLabel("Order: \(label). Change the order")
            Spacer(minLength: 0)
            if let trailing { trailing }
            if circle {
                Menu {
                    Section("Order") { OrderEntries(items: items) }
                    if !chips.isEmpty || scenes != nil {
                        Section("Filters") {
                            ForEach(chips) { c in Toggle("\(c.name), \(c.count.formatted())", isOn: Binding(get: { c.on }, set: { _ in c.toggle() })) }
                            if let scenes { ForEach(scenes.group.rows, id: \.id) { r in Toggle("\(r.label), \(r.count.formatted())", isOn: Binding(get: { r.on }, set: { _ in scenes.press(r.id) })) } }
                        }
                    }
                } label: {
                    TideIcon(.filters, size: 20).frame(width: 36, height: 36).background(Tide.surface1, in: Circle()).frame(minWidth: Tide.Size.minTouch, minHeight: Tide.Size.minTouch).contentShape(Rectangle())
                }
                .buttonStyle(ListPress()).accessibilityLabel("Filters")
            }
        }
        .padding(.horizontal, Lists.pad)
    }
}

extension ListSelection {
    /// The order menu's five entries and what each press does (G-15); Random takes a new shuffle each time.
    func orderItems(position: String, _ onSelect: @escaping (@escaping (ListSelection) -> ListSelection) -> Void) -> [OrderItem] {
        let sel = self
        return [(ListOrder.position, position), (.supporters, "Supporters"), (.following, "Bought by fans you follow"), (.taste, Order.taste.label), (.random, "Random")].map { o, name in
            OrderItem(name: name, chosen: sel.order == o, reversed: sel.reversed, shuffle: o == .random) {
                onSelect { cur in
                    var n = cur
                    if o == .random { n.order = o; n.reversed = false; n.seed = Int64.random(in: 1...Int64.max) }
                    else if cur.order == o { n.reversed.toggle() } else { n.order = o; n.reversed = false }
                    return n
                }
            }
        }
    }

    /// The chips of a list over this selection, each with the count it alone keeps.
    func chips(names: [(String, Int, WritableKeyPath<ListSelection, Bool>)], _ onSelect: @escaping (@escaping (ListSelection) -> ListSelection) -> Void) -> [ChipSpec] {
        names.map { name, count, key in ChipSpec(name: name, count: count, on: self[keyPath: key]) { onSelect { var n = $0; n[keyPath: key].toggle(); return n } } }
    }
}

/// Spec 036 AC-10: a sheet's "Albums start on" choice, one of the list's offers, kept apart from the filters. No arrow: it is not an order.
struct SheetChoiceRow: View {
    let label: String, chosen: Bool, action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(label).tide(.body).foregroundStyle(chosen ? Tide.accent : Tide.text).frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 14).frame(minHeight: Tide.Size.sheetRow)
                .background(chosen ? Tide.accentTint : .clear, in: RoundedRectangle(cornerRadius: Tide.Radius.row, style: .continuous))
                .contentShape(Rectangle())
        }
        .buttonStyle(ListPress()).padding(.horizontal, 8)
        .accessibilityLabel(chosen ? "\(label), chosen" : label).accessibilityAddTraits(chosen ? .isSelected : [])
    }
}

/// The sheet's group: one choice of one (AC-10), and the line under it when there are no picks (AC-11).
struct StartGroup: View {
    let s: StartUi
    var body: some View {
        SheetHead("Albums start on")
        VStack(spacing: 0) { ForEach(s.offered, id: \.self) { o in SheetChoiceRow(label: o.label, chosen: o == s.chosen) { s.onPick(o) } } }
            .accessibilityElement(children: .contain).accessibilityLabel("Albums start on")
        TasteLineView(note: TasteNote(line: s.note.line), onRetry: {})
    }
}

/// The list controls' menu (artist, fan, Owned, Wishlist): a pill under the order, and the line under it.
struct StartMenu: View {
    let s: StartUi
    var body: some View {
        HStack {
            Menu {
                ForEach(s.offered, id: \.self) { o in
                    Button { s.onPick(o) } label: { if o == s.chosen { Label(o.label, systemImage: "checkmark") } else { Text(o.label) } }
                        .accessibilityLabel(o == s.chosen ? "\(o.label), chosen" : o.label)
                }
            } label: { OrderPillLabel(label: "Albums start on: \(s.chosen.label)", reversed: false, arrow: false) }
                .buttonStyle(ListPress()).accessibilityLabel("Order: Albums start on: \(s.chosen.label). Change the order")
            Spacer(minLength: 0)
        }
        .padding(.horizontal, Lists.pad)
        TasteLineView(note: TasteNote(line: s.note.line), onRetry: {})
    }
}

/// The sheet's frame (FSHEET, RSHEET): Close at one end, the title, Reset at the other, the content scrolling, and what stands under it.
struct SheetFrame<Content: View, Bottom: View>: View {
    let title: String, resetLabel: String, onReset: () -> Void
    @ViewBuilder let content: Content
    @ViewBuilder let bottom: Bottom
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            ScrollView { VStack(alignment: .leading, spacing: 0) { content }.padding(.bottom, 16) }
                .safeAreaInset(edge: .bottom) { bottom.background(Tide.sheetFlat) }
                .navigationTitle(title).inlineBar()
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button(role: .close) { dismiss() }.tint(Tide.text) }
                    ToolbarItem(placement: .confirmationAction) { Button(action: onReset) { Text("Reset").tide(.body).foregroundStyle(Tide.accent) }.accessibilityLabel(resetLabel) }
                }
        }
        .presentationDetents([.large]).presentationDragIndicator(.visible).presentationBackground(Tide.sheetFlat)
    }
}

/// A sheet's head: the name, a hint or a small action at its end.
struct SheetHead<Trailing: View>: View {
    let name: String
    @ViewBuilder let trailing: Trailing
    init(_ name: String, @ViewBuilder trailing: () -> Trailing) { self.name = name; self.trailing = trailing() }
    var body: some View {
        HStack {
            Text(name).tide(.secondary).foregroundStyle(Tide.textMuted).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            trailing
        }
        .padding(.horizontal, Lists.pad).padding(.top, 20).padding(.bottom, 4)
    }
}

extension SheetHead where Trailing == EmptyView {
    init(_ name: String) { self.init(name) { EmptyView() } }
}

extension SheetHead where Trailing == AnyView {
    init(_ name: String, hint: String) { self.init(name) { AnyView(Text(hint).tide(.caption).foregroundStyle(Tide.textMuted)) } }
}

/// A sheet's order row: the chosen one tinted, with the arrow of its direction (FSHEET-05).
struct SheetOrderRow: View {
    let label: String, chosen: Bool, reversed: Bool, spoken: String, action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack {
                Text(label).tide(.body).foregroundStyle(chosen ? Tide.accent : Tide.text).frame(maxWidth: .infinity, alignment: .leading)
                if chosen { TideIcon(.sort, size: 20).rotationEffect(.degrees(reversed ? 180 : 0)).foregroundStyle(Tide.accent).animation(.spring(duration: 0.3), value: reversed) }
            }
            .padding(.horizontal, 14).frame(minHeight: Tide.Size.sheetRow)
            .background(chosen ? Tide.accentTint : .clear, in: RoundedRectangle(cornerRadius: Tide.Radius.row, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(ListPress()).padding(.horizontal, 8)
        .accessibilityLabel(chosen ? "\(spoken), chosen" : label)
    }
}

/// Switch rows for a sheet's filters, each with the count it alone keeps, in one rounded group (FSHEET-08).
struct FilterSwitches: View {
    let rows: [(String, Int, Bool, () -> Void)]
    var body: some View {
        TideGroup {
            ForEach(Array(rows.enumerated()), id: \.offset) { i, r in
                SwitchRow(r.0, count: r.1, isOn: Binding(get: { r.2 }, set: { _ in r.3() }), divider: i < rows.count - 1)
            }
        }
    }
}

/// The title of a page that is not a tab's: in the page, where it can be as long as the name, the nav bar left bare.
struct PageHeading: View {
    let text: String
    var body: some View { Text(text).tide(.screenTitle).accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Lists.pad) }
}

/// A list's toolbar button (Filters, Refresh): the system draws its glass.
struct BarButton: View {
    let icon: TideIcon.Name, label: String, action: () -> Void
    var body: some View { Button(action: action) { TideIcon(icon, size: 22) }.accessibilityLabel(label) }
}

/// An artist's name that opens their page: the text as it was, 44 pt of touch around it that does not push the row apart (G-21).
struct ArtistLink: View {
    let name: String, action: () -> Void
    var body: some View {
        Button(action: action) { Text(name).tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(1).contentShape(Rectangle().inset(by: -13)) }.buttonStyle(.plain)
    }
}

/// A release as a row: art, title, the artist's link or a plain line, a caption, then Heart, Play and More like this (the wishlist, a label's page, G-07, WISH-01, BAND-12).
struct ReleaseRow: View {
    let title: String, artist: String, caption: String, artId: Int64, item: HeartItem
    let isPlaying: Bool, isStarting: Bool
    /// A preorder, or a row with no featured track: Play is drawn disabled, and says why.
    var playEnabled = true, preorder = false
    let onOpen: () -> Void, onPlay: () -> Void
    var onArtist: (() -> Void)? = nil, onLike: (() -> Void)? = nil, onShare: (() -> Void)? = nil
    @Environment(\.sounding) private var sounding

    @Environment(\.dynamicTypeSize) private var type

    private var text: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).tide(.rowTitle).foregroundStyle(isPlaying ? Tide.accent : Tide.text).lineLimit(type.isAccessibilitySize ? 3 : 1)
                .accessibilityAddTraits(.isButton).accessibilityValue(isPlaying ? "Playing" : "").accessibilityAction(.default, onOpen)
            if let onArtist { ArtistLink(name: artist, action: onArtist) } else { Text(artist).tide(.secondary).foregroundStyle(Tide.textMuted).lineLimit(1) }
            Text(caption).tide(.caption).foregroundStyle(Tide.textMuted).lineLimit(type.isAccessibilitySize ? 3 : 1).padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.leading, 13)
    }

    private var controls: some View {
        HStack(spacing: 0) {
            ItemHeart(item, name: title)
            PlayButton(title: title, playing: isPlaying && sounding, starting: isStarting, enabled: playEnabled && !preorder, action: onPlay)
                .accessibilityValue(isStarting ? "Starting" : preorder ? "Preorder" : "")
            if let onLike { IconButton(.moreLike, label: "More like this, \(title)", action: onLike) }
        }
    }

    var body: some View {
        Group {
            if type.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) { HStack(alignment: .top, spacing: 0) { ArtTile(artId: artId, size: Lists.art, radius: Lists.artRadius); text }; controls.frame(maxWidth: .infinity, alignment: .trailing) }
            } else {
                HStack(spacing: 0) { ArtTile(artId: artId, size: Lists.art, radius: Lists.artRadius); text; controls }
            }
        }
        .padding(.leading, Lists.pad - 2).padding(.trailing, 6).padding(.vertical, 9)
        .playingRow(isPlaying)
        .rowPress(onOpen)
        .likeable(title, onLike: onLike, onShare: onShare)
    }
}

/// A button's press: it dims, and with Reduce Motion it does only that (BPTheme's own press style is not public).
struct ListPress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.6 : 1) }
}

// The package also builds for macOS (for its tests): the bar and edit mode are iOS-only.
extension View {
    func largeBar() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.large)
        #else
        self
        #endif
    }
    func titleBar(large: Bool) -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(large ? .large : .inline)
        #else
        self
        #endif
    }
    func activeEdit() -> some View {
        #if os(iOS)
        environment(\.editMode, .constant(.active))
        #else
        self
        #endif
    }
}

extension ToolbarItemPlacement {
    static var barLeading: ToolbarItemPlacement {
        #if os(iOS)
        .topBarLeading
        #else
        .automatic
        #endif
    }
    static var barTrailing: ToolbarItemPlacement {
        #if os(iOS)
        .topBarTrailing
        #else
        .automatic
        #endif
    }
}
