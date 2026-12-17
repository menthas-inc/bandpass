import SwiftUI

/// A notice (G-11, SNACK): one message, an optional action. An error leaves by itself after five seconds; a tap anywhere on it hides it.
public struct TideNote: Identifiable, Equatable {
    public let id = UUID()
    public var message: String, action: String?, seconds: Double, onAction: (() -> Void)?
    public init(_ message: String, action: String? = nil, seconds: Double = 5, onAction: (() -> Void)? = nil) { self.message = message; self.action = action; self.seconds = seconds; self.onAction = onAction }
    public static func == (a: TideNote, b: TideNote) -> Bool { a.id == b.id }
}

/// The toast: a glass capsule with the message and, where there is one, its action.
public struct NoteToast: View {
    let note: TideNote, dismiss: () -> Void
    public init(_ note: TideNote, dismiss: @escaping () -> Void) { self.note = note; self.dismiss = dismiss }
    public var body: some View {
        HStack(spacing: 4) {
            Text(note.message).tide(.secondary).foregroundStyle(Tide.text).frame(maxWidth: .infinity, alignment: .leading)
            if let action = note.action {
                Button { note.onAction?(); dismiss() } label: { Text(action).tide(.secondary).foregroundStyle(Tide.accent).padding(.horizontal, 8).frame(minHeight: Tide.Size.minTouch).contentShape(Rectangle()) }
                    .buttonStyle(TidePress())
            }
        }
        .padding(.leading, 18).padding(.trailing, note.action == nil ? 18 : 6).frame(minHeight: Tide.Size.minTouch + 4)
        .glassEffect(.regular, in: .capsule)
        .onTapGesture(perform: dismiss).accessibilityAddTraits(.isButton).accessibilityHint("Dismiss")
    }
}

extension View {
    /// Shows `note` at an edge of this view, `inset` past it (the mini player, the player's top bar), for five seconds unless it says otherwise, no wider than `width`; says it aloud to VoiceOver as it arrives.
    public func tideNote(_ note: Binding<TideNote?>, edge: VerticalEdge = .bottom, inset: CGFloat = 0, width: CGFloat? = nil) -> some View {
        overlay(alignment: edge == .bottom ? .bottom : .top) {
            if let n = note.wrappedValue {
                NoteToast(n) { note.wrappedValue = nil }
                    .frame(maxWidth: width)
                    .padding(.horizontal, 12).padding(edge == .bottom ? .bottom : .top, inset + 8)
                    .transition(.move(edge: edge == .bottom ? .bottom : .top).combined(with: .opacity))
                    .task(id: n.id) {
                        AccessibilityNotification.Announcement(n.message).post()
                        try? await Task.sleep(for: .seconds(n.seconds))
                        if note.wrappedValue?.id == n.id { note.wrappedValue = nil }
                    }
            }
        }
        .animation(.spring(duration: 0.35, bounce: 0.15), value: note.wrappedValue)
    }
}
