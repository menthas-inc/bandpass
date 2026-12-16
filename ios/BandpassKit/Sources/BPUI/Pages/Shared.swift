import BPLogic
import BPModel
import BPTheme
import SwiftUI

let pad = Tide.Size.screenPad

extension EnvironmentValues {
    /// The gallery draws covers from a seed instead of asking the network: given, it answers the image for an address.
    @Entry var artStub: ArtStub? = nil
    /// The window's width, which the grids follow. The app's root sets it on a Mac only; on an iPhone it stays this.
    @Entry public var pageWidth: CGFloat = 402
}

/// The widest iPhone, in points: up to here every page is the phone's.
private let phoneWidth: CGFloat = 440

/// How many columns a grid has when a phone has `phone` of them: more in a wider window, so a tile keeps about its size.
func columns(_ phone: Int, _ width: CGFloat) -> Int { max(phone, Int(width * CGFloat(phone) / phoneWidth)) }

/// How many of Home's tiles stand in a row: all of them in a window that gives each 180, else the phone's two.
func homeRow(_ tiles: Int, _ width: CGFloat) -> Int { width > phoneWidth && width >= CGFloat(tiles) * 180 ? tiles : 2 }

struct ArtStub: Equatable {
    let id = UUID(), image: @Sendable (String?) -> CGImage?
    init(_ image: @escaping @Sendable (String?) -> CGImage?) { self.image = image }
    static func == (a: ArtStub, b: ArtStub) -> Bool { a.id == b.id }
}

/// A cover or a photo by its address (Bandcamp's image host), or the gallery's stand-in.
struct PageArt: View {
    let url: String?, radius: CGFloat, size: CGFloat
    @Environment(\.artStub) private var stub
    init(_ url: String?, radius: CGFloat, size: CGFloat) { self.url = url; self.radius = radius; self.size = size }
    var body: some View {
        if let stub { Art(image: stub.image(url), radius: radius, size: size) } else { Art(url.flatMap(URL.init(string:)), radius: radius, size: size) }
    }
}

/// The brand's mark in its ochre: the one place the UI shows it (Home and the lapsed screen).
struct BrandMark: View {
    let size: CGFloat
    var body: some View {
        Path { p in
            let k = size / 24
            p.move(to: CGPoint(x: 2 * k, y: 19 * k)); p.addLine(to: CGPoint(x: 7 * k, y: 6 * k)); p.addLine(to: CGPoint(x: 17 * k, y: 6 * k)); p.addLine(to: CGPoint(x: 22 * k, y: 19 * k)); p.closeSubpath()
        }
        .fill(Tide.mark).frame(width: size, height: size).accessibilityHidden(true)
    }
}

extension View {
    /// The page's name for the back stack and VoiceOver; the bar itself stays bare, the heading is drawn in the page (the designs).
    func pageChrome(_ title: String, root: Bool = false) -> some View {
        navigationTitle(title).inlineBar().toolbar { ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) } }
            // A tab's first page has no Back, so the bar's room is the page's.
            .barHidden(root).clockFade(root)
    }

    /// With the bar hidden the rows would run under the clock: they fade out there, as they do under a bar.
    func clockFade(_ on: Bool = true) -> some View {
        overlay(alignment: .top) {
            if on { LinearGradient(stops: [.init(color: Tide.mapBase, location: 0.55), .init(color: Tide.mapBase.opacity(0), location: 1)], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea(edges: .top).frame(height: 12).allowsHitTesting(false).accessibilityHidden(true) }
        }
    }
}

/// A page's heading and the muted line under it.
struct PageTitle: View {
    let title: String, line: String?
    init(_ title: String, line: String? = nil) { self.title = title; self.line = line }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).tide(.screenTitle).accessibilityAddTraits(.isHeader)
            if let line { Text(line).tide(.secondary).foregroundStyle(Tide.textMuted) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, pad).padding(.top, 4)
    }
}

/// A list's section head: muted left, mono count right (History's weeks, Search's kinds).
struct SmallHead: View {
    let left: String, right: String?
    init(_ left: String, right: String? = nil) { self.left = left; self.right = right }
    var body: some View {
        HStack {
            Text(left).tide(.secondary).foregroundStyle(Tide.textMuted)
            Spacer(minLength: 8)
            if let right { Text(right).tide(.time).foregroundStyle(Tide.textMuted) }
        }
        .padding(.horizontal, pad).padding(.top, 20).padding(.bottom, 4)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
    }
}

/// The pill field Radio and the in-page searches draw: icon, text, a clear control. `enabled: false` is the greyed one.
struct PillField: View {
    let text: Binding<String>, hint: String, enabled: Bool, focused: Bool
    @FocusState private var focus: Bool
    init(_ text: Binding<String>, hint: String, enabled: Bool = true, focused: Bool = false) { self.text = text; self.hint = hint; self.enabled = enabled; self.focused = focused }
    var body: some View {
        HStack(spacing: 12) {
            TideIcon(.search, size: 22).foregroundStyle(enabled ? Tide.textMuted : Tide.textDisabled)
            TextField("", text: text, prompt: Text(hint).foregroundStyle(enabled ? Tide.textMuted : Tide.textDisabled))
                .tide(.body).foregroundStyle(Tide.text).tint(Tide.accent).disabled(!enabled).focused($focus)
                .submitLabel(.search).autocorrectionDisabled()
                // A description would be read over what was typed (Android's rule).
                .accessibilityLabel(text.wrappedValue.isEmpty ? hint : "")
            if !text.wrappedValue.isEmpty { IconButton(.close, label: "Clear the search", size: 20) { text.wrappedValue = "" }.padding(.trailing, -8) }
        }
        .padding(.horizontal, 18).frame(minHeight: Tide.Size.search)
        .background(Tide.surface1, in: Capsule())
        .padding(.horizontal, pad)
        .onAppear { if focused { focus = true } }
    }
}

/// A cover that is as wide as the room it is given, square: `content` is handed the side once it is known.
struct SquareCover<Content: View>: View {
    let content: (CGFloat) -> Content
    @State private var side: CGFloat = 0
    init(@ViewBuilder _ content: @escaping (CGFloat) -> Content) { self.content = content }
    var body: some View {
        Color.clear.aspectRatio(1, contentMode: .fit)
            .overlay(alignment: .topLeading) { if side > 0 { content(side) } }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { side = $0 }
    }
}

/// A row that presses: the whole width, at least `Tide.Size.row` tall.
struct RowButton<Label: View>: View {
    let action: () -> Void, label: Label
    init(action: @escaping () -> Void, @ViewBuilder label: () -> Label) { self.action = action; self.label = label() }
    var body: some View {
        Button(action: action) { label.frame(maxWidth: .infinity, alignment: .leading).frame(minHeight: Tide.Size.row).contentShape(Rectangle()) }.buttonStyle(TidePress2())
    }
}

/// Dims while pressed.
struct TidePress2: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { configuration.label.opacity(configuration.isPressed ? 0.6 : 1) }
}

/// Whole numbers as the app writes them: "1,204".
func num(_ v: Int) -> String { v.formatted() }
func radios(_ v: Int) -> String { v == 1 ? "1 radio" : "\(num(v)) radios" }
func ofYours(_ h: SceneHit) -> String { h.count == 1 ? "1 of your albums" : "\(h.count) of your albums" }

/// m:ss for a track's seconds, or "–" when the release gives none.
func trackTime(_ seconds: Double) -> String { seconds > 0 ? Tide.clock(seconds) : "–" }

/// The wish for a status line: the status words, with Retry where it applies (G-19).
struct Standing: View {
    let status: Status, failed: String, onRetry: () -> Void
    init(_ status: Status, failed: String = "Couldn't refresh", onRetry: @escaping () -> Void) { self.status = status; self.failed = failed; self.onRetry = onRetry }
    @State private var slow = false
    var body: some View {
        let text = slow && status == .loading ? BPLogic.StatusLine.slow : statusText(status, failed)
        if let text {
            BPTheme.StatusLine(text, onRetry: status == .failed || { if case .noConnection = status { return true } else { return false } }() ? onRetry : nil)
                .task(id: status) {
                    slow = false
                    guard status == .loading else { return }
                    try? await Task.sleep(for: .milliseconds(BPLogic.StatusLine.slowMs)); slow = true
                }
        }
    }
}

/// A size the scale does not list, in the theme's faces (BPTheme keeps its own `custom` internal).
func tf(size: CGFloat, weight: Int = 400, mono: Bool = false, relativeTo: Font.TextStyle) -> Font {
    _ = TideText.body.font   // registers the faces
    return .custom(mono ? "IBMPlexMono-Regular" : weight >= 500 ? "BricolageGrotesque-96ptExtraBold_Medium" : "BricolageGrotesque-96ptExtraBold_Regular", size: size, relativeTo: relativeTo)
}

extension View {
    /// The navigation bar out of the way (iOS only: the package also builds for macOS, for its tests).
    func barHidden(_ hidden: Bool = true) -> some View {
        #if os(iOS)
        toolbar(hidden ? .hidden : .automatic, for: .navigationBar)
        #else
        self
        #endif
    }
}

extension View {
    func noCapitals() -> some View {
        #if os(iOS)
        textInputAutocapitalization(.never)
        #else
        self
        #endif
    }
}

extension View {
    func inlineBar() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }
}
