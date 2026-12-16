#if DEBUG
import BPTheme
import SwiftUI

/// Every screen with made-up content and no login: `simctl launch <device> dev.bandpass -gallery <name>`. For pictures and for trying a screen by hand.
public struct Gallery: View {
    let name: String
    @State private var frames = TideFrames()
    public init(_ name: String) { self.name = name }
    public static var screens: [String: () -> AnyView] { listScreens.merging(pageScreens) { a, _ in a } }

    public var body: some View {
        ZStack {
            TideBackground(into: frames)
            if let make = Self.screens[name] { make() } else {
                NavigationStack { List(Self.screens.keys.sorted(), id: \.self) { k in NavigationLink(k) { Self.screens[k]!() } }.screenBackground() }
            }
        }
        .environment(\.tideFrames, frames)
        .tideTheme()
    }
}
#endif
