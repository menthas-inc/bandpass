import AppKit
import BPUI

/// What only the Mac has. The phone's twin, by the same names, is ios/App/Native.swift; ios/Shared calls these.
@MainActor enum Native {
    static var kind: String { "Mac" }
    /// The Mac waits for the login page: nothing of the app calls Bandcamp before it (039 AC-46).
    static let asksBeforeLogin = false
    static func announce(_ words: String) { NSAccessibility.post(element: NSApp as Any, notification: .announcementRequested, userInfo: [.announcement: words]) }
    static func open(_ url: URL) { NSWorkspace.shared.open(url) }
    /// The link goes to the pasteboard and the model says so.
    static func share(_ text: String) {
        NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string)
        AppModel.shared.say("Link copied")
    }
    /// The Mac refreshes while it is open.
    static func refreshInBackground(_ on: Bool) {}
    static func backgroundTask() -> () -> Void {
        let activity = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "Bandpass is finishing a job")
        return { ProcessInfo.processInfo.endActivity(activity) }
    }
}
