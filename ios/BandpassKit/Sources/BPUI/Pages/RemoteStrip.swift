import BPTheme
import SwiftUI

/// 038 AC-20: "Playing on **Pixel 9**" and one button, at the top of the mini player's card and under the player's top bar. `words` holds the device's name where it reads
/// ("Playing on Pixel 9", "Pixel 9 isn't answering"); the name is set in 500 and is what truncates first. At accessibility sizes the button goes under the words.
public struct RemoteStrip: View, Equatable {
    let words: String, device: String, button: String, busy: Bool
    /// The other device does not answer: only Play does anything, and it plays here (AC-17).
    public let quiet: Bool
    let onPress: () -> Void
    public init(words: String, device: String, button: String, busy: Bool, quiet: Bool = false, onPress: @escaping () -> Void) {
        self.words = words; self.device = device; self.button = button; self.busy = busy; self.quiet = quiet; self.onPress = onPress
    }
    @Environment(\.dynamicTypeSize) private var type

    public static func == (a: RemoteStrip, b: RemoteStrip) -> Bool { a.words == b.words && a.device == b.device && a.button == b.button && a.busy == b.busy && a.quiet == b.quiet }
    /// AC-22: the play control says whose music it presses; a quiet player's Play is Carry on here, so it names nobody.
    var controls: String? { quiet ? nil : device }

    private var back: Color { Tide.accent }
    private var ink: Color { Tide.onAccent }
    private var name: Color { Tide.onAccent }
    private var pillBack: Color { Tide.ink }
    private var pillInk: Color { Tide.text }

    public var body: some View {
        let parts = words.components(separatedBy: device)
        let before = parts.first ?? words, after = parts.count > 1 ? parts.dropFirst().joined(separator: device) : ""
        Group {
            if type.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    (Text(before).foregroundColor(ink) + Text(device).font(tf(size: 14, weight: 500, relativeTo: .subheadline)).foregroundColor(name) + Text(after).foregroundColor(ink))
                        .tide(.secondary).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                    pill
                }.padding(.vertical, 8)
            } else {
                HStack(spacing: 12) {
                    HStack(spacing: 0) {
                        Text(before).foregroundStyle(ink).lineLimit(1).layoutPriority(1)
                        Text(device).font(tf(size: 14, weight: 500, relativeTo: .subheadline)).foregroundStyle(name).lineLimit(1).truncationMode(.tail)
                        Text(after).foregroundStyle(ink).lineLimit(1).layoutPriority(1)
                    }.tide(.secondary).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .ignore).accessibilityLabel(words)
                    pill
                }
            }
        }
        .padding(.leading, 16).padding(.trailing, 8).frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).background(back)
        .accessibilityElement(children: .contain)
        // At the largest sizes the strip would take a third of the screen over every page: it stops growing at the first of them, as the tab bar does.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private var pill: some View {
        Button { if !busy { onPress() } } label: {
            ZStack {
                Text(button).tide(.secondary).foregroundStyle(pillInk).lineLimit(1).opacity(busy ? 0 : 1)
                if busy { ProgressView().tint(pillInk) }
            }
            .padding(.horizontal, 16).frame(minHeight: Tide.Size.controlVisual).background(pillBack, in: Capsule())
            .frame(minHeight: 48).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(button).accessibilityValue(busy ? "Working" : "")
    }
}
