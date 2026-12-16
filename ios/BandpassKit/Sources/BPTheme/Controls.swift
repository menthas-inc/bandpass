import BPModel
import SwiftUI

/// A press that dims, for every plain button here.
struct TidePress: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.6 : 1) }
}

private let minTouch = Tide.Size.minTouch

/// An icon-only control: 44 pt to the touch whatever its drawn size, with a spoken label (G-05).
public struct IconButton: View {
    let icon: TideIcon.Name, label: String, size: CGFloat, tint: Color, enabled: Bool, action: () -> Void
    public init(_ icon: TideIcon.Name, label: String, size: CGFloat = 24, tint: Color = Tide.text, enabled: Bool = true, action: @escaping () -> Void) {
        self.icon = icon; self.label = label; self.size = size; self.tint = tint; self.enabled = enabled; self.action = action
    }
    public var body: some View {
        Button(action: action) {
            TideIcon(icon, size: size).foregroundStyle(enabled ? tint : Tide.textDisabled)
                .frame(minWidth: minTouch, minHeight: minTouch).contentShape(Rectangle())
        }
        .buttonStyle(TidePress()).disabled(!enabled).accessibilityLabel(label)
    }
}

/// The heart's three states (G-06). Pending shows what it will become, at half strength.
extension HeartState {
    var isOn: Bool { switch self { case .on: true; case .off: false; case .pending(let on): on } }
}

/// The wishlist heart: outline off, filled accent on, filled at half strength while pending. Spoken as G-06 says; a light tap on every change.
public struct HeartButton: View {
    let state: HeartState, itemName: String, size: CGFloat, action: () -> Void
    public init(_ state: HeartState, itemName: String, size: CGFloat = 24, action: @escaping () -> Void) { self.state = state; self.itemName = itemName; self.size = size; self.action = action }
    public var body: some View {
        let pending = state != .on && state != .off
        Button(action: action) {
            TideIcon(state.isOn ? .heartFilled : .heart, size: size)
                .foregroundStyle(state.isOn ? Tide.accent.opacity(pending ? 0.5 : 1) : Tide.text)
                .frame(minWidth: minTouch, minHeight: minTouch).contentShape(Rectangle())
        }
        .buttonStyle(TidePress())
        .sensoryFeedback(.impact(flexibility: .soft), trigger: state)
        .accessibilityLabel(pending ? "Wishlist \(itemName), updating" : state.isOn ? "Wishlist \(itemName), on your wishlist" : "Wishlist \(itemName), not on your wishlist")
    }
}

/// The filled accent play control (G-07): Pause while it is the current item and sounding, a thin ring while a press waits for sound, a still ring with Reduce Motion.
public struct PlayButton: View {
    let title: String, playing: Bool, starting: Bool, diameter: CGFloat, enabled: Bool, action: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public init(title: String, playing: Bool, starting: Bool = false, diameter: CGFloat = 44, enabled: Bool = true, action: @escaping () -> Void) {
        self.title = title; self.playing = playing; self.starting = starting; self.diameter = diameter; self.enabled = enabled; self.action = action
    }
    public var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(enabled ? Tide.accent : Tide.surfaceSelected).frame(width: diameter, height: diameter)
                TideIcon(playing ? .pause : .play, size: diameter / 2).foregroundStyle(enabled ? Tide.onAccent : Tide.textDisabled)
                if starting { Ring(still: reduceMotion).frame(width: diameter + 8, height: diameter + 8).accessibilityHidden(true) }
            }
            .frame(minWidth: max(minTouch, diameter), minHeight: max(minTouch, diameter)).contentShape(Rectangle())
        }
        .buttonStyle(TidePress()).disabled(!enabled)
        .accessibilityLabel(playing ? "Pause \(title)" : "Play \(title)")
        .accessibilityValue(starting ? "Starting" : "")
    }

    private struct Ring: View {
        let still: Bool
        var body: some View {
            if still { Circle().stroke(Tide.accent, lineWidth: 1.5) } else {
                TimelineView(.animation) { ctx in
                    Circle().trim(from: 0, to: 0.7).stroke(Tide.accent, style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                        .rotationEffect(.degrees(ctx.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1) * 360))
                }
            }
        }
    }
}

/// A round glass control (the designs' Back, Refresh, Settings): the system's glass, 44 pt.
public struct GlassButton: View {
    let icon: TideIcon.Name, label: String, action: () -> Void
    public init(_ icon: TideIcon.Name, label: String, action: @escaping () -> Void) { self.icon = icon; self.label = label; self.action = action }
    public var body: some View {
        Button(action: action) { TideIcon(icon, size: 22).foregroundStyle(Tide.text).frame(width: minTouch, height: minTouch).contentShape(Circle()) }
            .buttonStyle(.plain).glassEffect(.regular.interactive(), in: .circle).accessibilityLabel(label)
    }
}

/// Two or three glass controls in one capsule.
public struct GlassPair<Content: View>: View {
    let content: Content
    public init(@ViewBuilder _ content: () -> Content) { self.content = content() }
    public var body: some View { HStack(spacing: 0) { content }.glassEffect(.regular.interactive(), in: .capsule) }
}

/// A filter chip (G-12, G-13): a name and the count it alone keeps in mono; filled light when on, outlined when off. 36 pt drawn, 44 to the touch.
public struct Chip: View {
    let title: String, count: Int?, isOn: Bool, action: () -> Void
    public init(_ title: String, count: Int? = nil, isOn: Bool, action: @escaping () -> Void) { self.title = title; self.count = count; self.isOn = isOn; self.action = action }
    public var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if isOn { TideIcon(.check, size: 14) }
                Text(title).tide(.chip)
                if let count { Text(count.formatted()).tide(.count).foregroundStyle(isOn ? Color(.sRGB, red: 0x3A / 255, green: 0x3D / 255, blue: 0x4C / 255, opacity: 1) : Tide.textMuted) }
            }
            .lineLimit(1).fixedSize()
            .padding(.horizontal, 14).frame(height: Tide.Size.chipVisual)
            .foregroundStyle(isOn ? Tide.ink : Tide.text)
            .background(isOn ? Tide.text : Tide.surface1, in: Capsule())
            .overlay(Capsule().stroke(Tide.outline, lineWidth: isOn ? 0 : 1))
            .frame(minHeight: minTouch).contentShape(Rectangle())
        }
        .buttonStyle(TidePress())
        .accessibilityLabel(count.map { "\(title), \($0.formatted())" } ?? title)
        .accessibilityValue(isOn ? "On" : "Off").accessibilityAddTraits(.isToggle)
    }
}

/// A segmented control (the designs' Feed / For you, Owned / Wishlist ...): a 36 pt well, the chosen segment lifted and in weight 500.
public struct SegmentedControl: View {
    let items: [String], selection: Binding<Int>
    public init(_ items: [String], selection: Binding<Int>) { self.items = items; self.selection = selection }
    public var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.offset) { i, name in
                let on = selection.wrappedValue == i
                Button { withAnimation(.spring(duration: 0.3, bounce: 0.15)) { selection.wrappedValue = i } } label: {
                    Text(name).font(TideText.custom(size: 13, weight: on ? 500 : 400, relativeTo: .footnote)).lineLimit(1).minimumScaleFactor(0.8)
                        .foregroundStyle(on ? Tide.text : Tide.textMuted)
                        .frame(maxWidth: .infinity, minHeight: 32)
                        .background(on ? Color(.sRGB, red: 236 / 255, green: 234 / 255, blue: 242 / 255, opacity: 0.18) : .clear, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(name).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(2).frame(minHeight: 36).background(Tide.surface2, in: Capsule())
        .frame(minHeight: minTouch)
        .sensoryFeedback(.selection, trigger: selection.wrappedValue)
        // Four labels do not fit one line beyond this size; the well keeps its 44 pt reach.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .contain)
    }
}

/// The order button (G-14): accent tint, the sort arrow (turned over when reversed) and the order's name.
public struct SortPill: View {
    let label: String, reversed: Bool, spoken: String, action: () -> Void
    public init(_ label: String, reversed: Bool = false, spoken: String = "Change the order", action: @escaping () -> Void) { self.label = label; self.reversed = reversed; self.spoken = spoken; self.action = action }
    public var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                TideIcon(.sort, size: 16).rotationEffect(.degrees(reversed ? 180 : 0)).animation(.spring(duration: 0.3), value: reversed)
                Text(label).tide(.secondary).lineLimit(1)
            }
            .foregroundStyle(Tide.accent).padding(.horizontal, 12).frame(height: Tide.Size.chipVisual)
            .background(Tide.accentTint, in: Capsule())
            .frame(minHeight: minTouch).contentShape(Rectangle())
        }
        .buttonStyle(TidePress())
        .accessibilityLabel("Order: \(label). \(spoken)")
    }
}

/// A section's heading with the count and chevron of its "all" (the designs' Radio and Home).
public struct SectionHead: View {
    let title: String, count: String?, action: (() -> Void)?
    public init(_ title: String, count: String? = nil, action: (() -> Void)? = nil) { self.title = title; self.count = count; self.action = action }
    public var body: some View {
        HStack {
            Text(title).font(TideText.custom(size: 20, weight: 500, relativeTo: .title3)).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let action {
                Button(action: action) {
                    HStack(spacing: 2) {
                        if let count { Text(count).tide(.time).foregroundStyle(Tide.textMuted) }
                        TideIcon(.chevron, size: 18).foregroundStyle(Tide.textMuted)
                    }
                    .frame(minHeight: minTouch).contentShape(Rectangle())
                }
                .buttonStyle(TidePress()).accessibilityLabel("See all \(title)").accessibilityValue(count ?? "")
            }
        }
        .frame(minHeight: minTouch).padding(.horizontal, Tide.Size.screenPad)
    }
}

/// A switch, tinted accent: the system's own toggle.
public struct TideSwitch: View {
    let title: String, isOn: Binding<Bool>
    public init(_ title: String, isOn: Binding<Bool>) { self.title = title; self.isOn = isOn }
    public var body: some View { Toggle(title, isOn: isOn).labelsHidden().tint(Tide.accent).accessibilityLabel(title).sensoryFeedback(.selection, trigger: isOn.wrappedValue) }
}

/// A rounded group of cells (the designs' settings and Home lists): surface1, 24 pt corners.
public struct TideGroup<Content: View>: View {
    let content: Content
    public init(@ViewBuilder _ content: () -> Content) { self.content = content() }
    public var body: some View { VStack(spacing: 0) { content }.background(Tide.surface1, in: RoundedRectangle(cornerRadius: 24, style: .continuous)).padding(.horizontal, Tide.Size.screenPad) }
}

/// One row of a `TideGroup`: a title, a value or a trailing view, an optional accent icon and a hairline under it (`divider: false` on the last).
public struct TideCell<Trailing: View>: View {
    let title: String, icon: TideIcon.Name?, color: Color, divider: Bool, action: (() -> Void)?, trailing: Trailing
    public init(_ title: String, icon: TideIcon.Name? = nil, color: Color = Tide.text, divider: Bool = true, action: (() -> Void)? = nil, @ViewBuilder trailing: () -> Trailing) {
        self.title = title; self.icon = icon; self.color = color; self.divider = divider; self.action = action; self.trailing = trailing()
    }
    public var body: some View {
        let row = HStack(spacing: 12) {
            if let icon { TideIcon(icon, size: 22).foregroundStyle(Tide.accent) }
            Text(title).tide(.body).foregroundStyle(color).frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
        .padding(.horizontal, 16).frame(minHeight: 50)
        .overlay(alignment: .bottom) { if divider { Rectangle().fill(Tide.outline).frame(height: 0.5).padding(.leading, 16) } }
        .contentShape(Rectangle())
        if let action { Button(action: action) { row }.buttonStyle(TidePress()) } else { row.accessibilityElement(children: .combine) }
    }
}

extension TideCell where Trailing == EmptyView {
    public init(_ title: String, icon: TideIcon.Name? = nil, color: Color = Tide.text, divider: Bool = true, action: (() -> Void)? = nil) { self.init(title, icon: icon, color: color, divider: divider, action: action) { EmptyView() } }
}

/// A cell with a switch and the count it keeps (the filter sheet's rows).
public struct SwitchRow: View {
    let title: String, count: Int?, isOn: Binding<Bool>, divider: Bool
    public init(_ title: String, count: Int? = nil, isOn: Binding<Bool>, divider: Bool = true) { self.title = title; self.count = count; self.isOn = isOn; self.divider = divider }
    public var body: some View {
        TideCell(title, divider: divider) {
            HStack(spacing: 10) {
                if let count { Text(count.formatted()).tide(.count).foregroundStyle(Tide.textMuted) }
                TideSwitch(title, isOn: isOn)
            }
        }
        // One spoken label (the title) with the count and state as its value; combined children would say the title twice on iOS 27.
        .accessibilityElement(children: .combine).accessibilityLabel(title)
        .accessibilityValue((count.map { "\($0.formatted()), " } ?? "") + (isOn.wrappedValue ? "On" : "Off"))
    }
}

/// The heard mark on a list row's art corner (G-23): heard is headphones-with-check on ochre and says so; not heard is bare headphones on a dark chip and marks it on press. 44 pt to the touch around a 24 pt chip.
public struct HeardMark: View {
    let title: String, heard: Bool, action: () -> Void
    public init(title: String, heard: Bool, action: @escaping () -> Void) { self.title = title; self.heard = heard; self.action = action }
    public var body: some View {
        let chip = ZStack {
            Circle().fill(heard ? Tide.mark : Color(.sRGB, red: 5 / 255, green: 6 / 255, blue: 12 / 255, opacity: 0.78))
            TideIcon(heard ? .headphonesHeard : .headphones, size: 15).foregroundStyle(heard ? Tide.onAccent : Tide.textMuted)
        }
        .frame(width: 24, height: 24)
        if heard {
            chip.frame(width: minTouch, height: minTouch).accessibilityElement(children: .ignore).accessibilityLabel("\(title), heard")
        } else {
            Button(action: action) { chip.frame(width: minTouch, height: minTouch).contentShape(Rectangle()) }
                .buttonStyle(TidePress()).accessibilityLabel("Mark \(title) as heard")
        }
    }
}

extension View {
    /// The row of what is playing: a wash across it, and "Playing" for VoiceOver (G-08).
    public func playingRow(_ on: Bool) -> some View {
        background(on ? Tide.playingRow : .clear).accessibilityValue(on ? "Playing" : "")
    }
    /// A light tap when a drag-to-reorder moves a row past another: pass the index the row now has.
    public func reorderFeedback<T: Equatable>(trigger: T) -> some View { sensoryFeedback(.impact(weight: .light), trigger: trigger) }
}

/// One muted sentence, centred, and the one action that fixes it when there is one (G-20).
public struct PlaceholderText: View {
    let text: String, action: String?, onAction: () -> Void
    public init(_ text: String, action: String? = nil, onAction: @escaping () -> Void = {}) { self.text = text; self.action = action; self.onAction = onAction }
    public var body: some View {
        VStack(spacing: 8) {
            Text(text).tide(.body).foregroundStyle(Tide.textMuted).multilineTextAlignment(.center)
            if let action { TextAction(action, action: onAction) }
        }
        .frame(maxWidth: .infinity).padding(Tide.Size.screenPad)
    }
}

/// An accent text action, 44 pt tall (Retry, Stop, Read the next 800 ...).
public struct TextAction: View {
    let title: String, action: () -> Void
    public init(_ title: String, action: @escaping () -> Void) { self.title = title; self.action = action }
    public var body: some View { Button(action: action) { Text(title).tide(.body).foregroundStyle(Tide.accent).padding(.horizontal, 8).frame(minHeight: minTouch).contentShape(Rectangle()) }.buttonStyle(TidePress()) }
}

/// A status at the top of a list (G-19): a muted line, announced politely, and Retry when it applies.
public struct StatusLine: View {
    let text: String, onRetry: (() -> Void)?
    public init(_ text: String, onRetry: (() -> Void)? = nil) { self.text = text; self.onRetry = onRetry }
    public var body: some View {
        HStack {
            Text(text).tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
            if let onRetry { TextAction("Retry", action: onRetry) }
        }
        .padding(.horizontal, Tide.Size.screenPad).padding(.vertical, 8)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.updatesFrequently)
    }
}

/// A name that opens its page: drawn as the plain text it was, 44 pt to the touch (G-21).
public struct NameLink: View {
    let text: String, style: TideText, color: Color, action: () -> Void
    public init(_ text: String, style: TideText = .secondary, color: Color = Tide.textMuted, action: @escaping () -> Void) { self.text = text; self.style = style; self.color = color; self.action = action }
    public var body: some View {
        Button(action: action) { Text(text).tide(style).foregroundStyle(color).lineLimit(1).frame(minHeight: minTouch).contentShape(Rectangle()) }.buttonStyle(.plain)
    }
}

/// A slow order's progress (G-18): "Reading 120 of 312", a thin bar, and Stop.
public struct ProgressLine: View {
    let text: String, fraction: Double, onStop: () -> Void
    public init(_ text: String, fraction: Double, onStop: @escaping () -> Void) { self.text = text; self.fraction = fraction; self.onStop = onStop }
    public var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(text).tide(.secondary).foregroundStyle(Tide.textMuted).frame(maxWidth: .infinity, alignment: .leading)
                TextAction("Stop", action: onStop)
            }
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Tide.surfaceSelected)
                    Capsule().fill(Tide.accent).frame(width: g.size.width * min(max(fraction, 0), 1)).animation(.smooth, value: fraction)
                }
            }
            .frame(height: 3).accessibilityHidden(true)
        }
        .padding(.horizontal, Tide.Size.screenPad)
        .accessibilityElement(children: .combine).accessibilityValue("\(Int((min(max(fraction, 0), 1) * 100).rounded())) percent")
    }
}

/// What plays is in here (Android's `Wave`): three bars that move while `playing` and stand still paused or with Reduce Motion. The name beside it says it in words.
public struct Wave: View {
    let playing: Bool, tint: Color
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public init(playing: Bool, tint: Color = Tide.accent) { self.playing = playing; self.tint = tint }

    private static let still: [CGFloat] = [-0.1, 0.3, -0.3]
    public var body: some View {
        TimelineView(.animation(paused: !playing || reduceMotion)) { ctx in
            let at = CGFloat(ctx.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.2) / 1.2)
            Canvas { gc, size in
                let w = size.width / 5
                for i in 0..<3 {
                    let h = size.height * (0.6 + (playing && !reduceMotion ? 0.4 * sin(2 * .pi * (CGFloat(i + 1) * at + CGFloat(i) * 0.3)) : Self.still[i]))
                    gc.fill(Path(roundedRect: CGRect(x: 2 * CGFloat(i) * w, y: size.height - h, width: w, height: h), cornerRadius: w / 2), with: .color(tint))
                }
            }
        }
        .frame(width: 14, height: 14).accessibilityHidden(true)
    }
}
