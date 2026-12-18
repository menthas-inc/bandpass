import BPTheme
import BPUI
import SwiftUI

// The Mac's measures and its plain controls, from the settled prototype (design/mac/prototype/app.css). The colours are Tide's.

enum Mac {
    static let bar: CGFloat = 44, player: CGFloat = 104, pad: CGFloat = 30, pageTop: CGFloat = 34
    /// Under this width the sidebar, the panel and the cards are narrower, and the panel lies over the page.
    static let narrow: CGFloat = 1180
    static func side(_ w: CGFloat) -> CGFloat { w < narrow ? 188 : 212 }
    static func panel(_ w: CGFloat) -> CGFloat { w < narrow ? 300 : 324 }
    static func card(_ w: CGFloat) -> CGFloat { w < narrow ? 150 : 168 }
    /// 1024 x 640 points is a 13-inch screen at "Larger" in Displays, less the menu bar and the Dock.
    static let minWidth: CGFloat = 940, minHeight: CGFloat = 520
    /// Under this height the page titles are smaller and sit higher, so a list shows more than its head.
    static let short: CGFloat = 720
    static func pageTop(_ h: CGFloat) -> CGFloat { h < short ? 18 : pageTop }
}

/// A text role at its size: the large ones step down in a short window.
private struct MacType: ViewModifier {
    let t: MacText
    @Environment(\.windowHeight) private var h
    func body(content: Content) -> some View { content.font(t.font(short: h < Mac.short)).tracking(t.tracking) }
}

extension EnvironmentValues {
    /// The window's width, set once at the root.
    @Entry var windowWidth: CGFloat = 1440
    /// The window's height, set once at the root.
    @Entry var windowHeight: CGFloat = 900
}

enum MacText {
    case page, hero, section, title, body, strong, small, tiny, number
    func font(short: Bool = false) -> Font {
        switch self {
        case .page: .tide(short ? 34 : 46, weight: 500); case .hero: .tide(short ? 38 : 52, weight: 500); case .section: .tide(short ? 28 : 36, weight: 500); case .title: .tide(18, weight: 500)
        case .body: .tide(14); case .strong: .tide(14, weight: 500); case .small: .tide(13); case .tiny: .tide(12.5); case .number: .tide(12, mono: true)
        }
    }
    var tracking: CGFloat { switch self { case .page: -0.92; case .hero: -1.04; case .section: -0.54; default: 0 } }
}
extension View {
    func mac(_ t: MacText) -> some View { modifier(MacType(t: t)) }
    /// A finger over whatever can be pressed, as everywhere in the prototype.
    func pressable() -> some View { contentShape(Rectangle()).pointerStyle(.link) }
}

/// The fill under a control: what it is at rest, under the mouse and while on.
private struct MacFill: ButtonStyle {
    let rest: Color, over: Color, radius: CGFloat
    @Environment(\.isEnabled) private var enabled
    @State private var hover = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(hover && enabled ? over : rest, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .opacity(!enabled ? 0.4 : configuration.isPressed ? 0.7 : 1)
            .onHover { hover = $0 }.pointerStyle(enabled ? .link : nil)
    }
}

/// A pill: Play, Wishlist, Follow. `main` is the one the page is for.
struct MacButton: View {
    let title: String, icon: TideIcon.Name?, main: Bool, on: Bool, big: Bool, action: () -> Void
    init(_ title: String, icon: TideIcon.Name? = nil, main: Bool = false, on: Bool = false, big: Bool = false, action: @escaping () -> Void) {
        self.title = title; self.icon = icon; self.main = main; self.on = on; self.big = big; self.action = action
    }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 7) { if let icon { TideIcon(icon, size: 16) }; Text(title).lineLimit(1) }
                .font(.tide(big ? 15 : 14, weight: main ? 500 : 400)).foregroundStyle(main ? Tide.onAccent : on ? Tide.accent : Tide.text)
                .padding(.horizontal, big ? 20 : 14).frame(height: big ? 44 : 34)
        }
        .buttonStyle(MacFill(rest: main ? Tide.accent : on ? Tide.accentTint : Tide.surface2, over: main ? Tide.accent.mix(with: .white, by: 0.2) : on ? Tide.accentTint : Tide.surfaceSelected, radius: big ? 22 : 17))
        .fixedSize()
    }
}

/// An icon on its own, 30 points, named for VoiceOver and on rest.
struct MacIcon: View {
    let icon: TideIcon.Name, label: String, size: CGFloat, on: Bool, action: () -> Void
    @State private var hover = false
    init(_ icon: TideIcon.Name, _ label: String, size: CGFloat = 18, on: Bool = false, action: @escaping () -> Void) { self.icon = icon; self.label = label; self.size = size; self.on = on; self.action = action }
    var body: some View {
        Button(action: action) { TideIcon(icon, size: size).foregroundStyle(on ? Tide.accent : hover ? Tide.text : Tide.textMuted).frame(width: max(30, size + 12), height: max(30, size + 12)) }
            .buttonStyle(MacFill(rest: .clear, over: Tide.surface2, radius: 8)).onHover { hover = $0 }.accessibilityLabel(label).accessibilityAddTraits(on ? .isSelected : []).help(label)
    }
}

/// A filter over a list: ink on light while on, with how many it alone keeps.
struct MacChip: View {
    let title: String, count: Int?, icon: TideIcon.Name?, on: Bool, action: () -> Void
    init(_ title: String, count: Int? = nil, icon: TideIcon.Name? = nil, on: Bool = false, action: @escaping () -> Void) { self.title = title; self.count = count; self.icon = icon; self.on = on; self.action = action }
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { TideIcon(icon, size: 16) }
                Text(title).mac(.body)
                if let count { Text(count.formatted()).mac(.number).foregroundStyle(on ? Tide.ink.opacity(0.7) : Tide.textMuted) }
            }
            .foregroundStyle(on ? Tide.ink : Tide.text).lineLimit(1).padding(.horizontal, 11).frame(height: 30)
        }
        .buttonStyle(MacFill(rest: on ? Tide.text : Tide.surface1, over: on ? Tide.text : Tide.surfaceSelected, radius: 15)).accessibilityAddTraits(on ? .isSelected : []).fixedSize()
    }
}

/// One of a few: a range, grid or table.
struct MacSegments<T: Hashable>: View {
    let items: [(value: T, title: String, icon: TideIcon.Name?)], selection: T, pick: (T) -> Void
    var body: some View {
        HStack(spacing: 0) {
            ForEach(items, id: \.value) { i in
                let on = i.value == selection
                Button { pick(i.value) } label: {
                    Group { if let icon = i.icon { TideIcon(icon, size: 16) } else { Text(i.title).mac(.body) } }
                        .foregroundStyle(on ? Tide.text : Tide.textMuted).padding(.horizontal, 11).frame(height: 26)
                }
                .buttonStyle(MacFill(rest: on ? Tide.surfaceSelected : .clear, over: on ? Tide.surfaceSelected : Tide.surface1, radius: 13))
                .accessibilityLabel(i.title).accessibilityAddTraits(on ? .isSelected : []).help(i.icon == nil ? "" : i.title)
            }
        }
        .padding(2).background(Tide.surface1, in: Capsule()).fixedSize()
    }
}

/// A name that leads somewhere: underlined under the mouse. Goes through `Nav`, so ⌘ opens a tab.
struct MacLink: View {
    let text: String, style: MacText, color: Color, to: Page
    @State private var hover = false
    init(_ text: String, _ style: MacText = .body, color: Color = Tide.text, to: Page) { self.text = text; self.style = style; self.color = color; self.to = to }
    var body: some View {
        Button { AppModel.shared.nav.show(to) } label: { Text(text).underline(hover).mac(style).foregroundStyle(color).lineLimit(1) }
            .buttonStyle(.plain).onHover { hover = $0 }.pressable().accessibilityAddTraits(.isLink)
    }
}

/// The field over a list and in the sidebar.
struct MacField: View {
    let prompt: String, radius: CGFloat
    @Binding var text: String
    var focus: FocusState<Bool>.Binding
    var body: some View {
        HStack(spacing: 7) {
            TideIcon(.search, size: 15).foregroundStyle(Tide.textMuted)
            TextField(prompt, text: $text, prompt: Text(prompt).foregroundStyle(Tide.textMuted)).textFieldStyle(.plain).mac(.body).focused(focus)
            if !text.isEmpty { Button { text = "" } label: { TideIcon(.close, size: 13).foregroundStyle(Tide.textMuted) }.buttonStyle(.plain).pressable().accessibilityLabel("Clear") }
        }
        .padding(.horizontal, 9).frame(height: 30).background(Tide.surface2, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
        .overlay { if focus.wrappedValue { RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(Tide.accent, lineWidth: 2) } }
    }
}
