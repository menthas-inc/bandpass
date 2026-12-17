import BPModel
import BPTheme
import SwiftUI

/// Every page that can be pushed. The screens hand back closures; the app turns them into these.
public enum Route: Hashable, Sendable, Codable {
    case album(type: String, id: Int64, band: Int64, track: Int64 = 0)
    case band(Int64), fan(Int64), playlist(String)
    case like(String), recent, history, fans, settings
    case scene(Int64), yours, group(String), kind(Int, sub: String?)
}

/// The wishlist hearts, one state an item wherever it is drawn (G-06). A screen draws `ItemHeart(item, name:)` and passes nothing else.
public struct HeartUi {
    public var state: (_ key: String) -> HeartState
    public var press: (_ item: HeartItem, _ name: String) -> Void
    public init(state: @escaping (String) -> HeartState = { _ in .off }, press: @escaping (HeartItem, String) -> Void = { _, _ in }) { self.state = state; self.press = press }
}

extension EnvironmentValues {
    @Entry public var hearts = HeartUi()
    /// Sound is playing or about to (Android's LocalSounding): a playing row says Pause only while this is true.
    @Entry public var sounding = false
    /// Spec 037: nobody is logged in, so a heart, a heard mark and whatever else a guest cannot do are not drawn (AC-3).
    @Entry public var guest = false
    /// The map's frame, set once at the root.
    @Entry public var tideFrames: TideFrames? = nil
}

public struct ItemHeart: View {
    let item: HeartItem, name: String, size: CGFloat
    @Environment(\.hearts) private var hearts
    @Environment(\.guest) private var guest
    public init(_ item: HeartItem, name: String, size: CGFloat = 24) { self.item = item; self.name = name; self.size = size }
    public var body: some View { if !guest { HeartButton(hearts.state(item.key), itemName: name, size: size) { hearts.press(item, name) } } }
}

extension View {
    /// The map behind a page: the root's one frame, so a pushed page covers the one under it and the map never jumps. Every page ends with this.
    public func screenBackground() -> some View { modifier(ScreenBackground()) }
}

private struct ScreenBackground: ViewModifier {
    @Environment(\.tideFrames) private var frames
    func body(content: Content) -> some View {
        content.scrollContentBackground(.hidden)
            .background { TideBackgroundImage(frame: frames?.frame, grainOffset: frames?.grain ?? .zero).ignoresSafeArea() }
    }
}
