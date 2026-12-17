import SwiftUI

/// What only the phone has. The Mac's twin, by the same names, is ios/Mac/Native.swift; ios/Shared calls these.
@MainActor enum Native {
    /// This device among the fan's others (038).
    static var kind: String { ProcessInfo.processInfo.isiOSAppOnMac ? "Mac" : UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }
    /// The phone's first open reads the feed to find out whether a login is there; the Mac waits for the login page.
    static let asksBeforeLogin = true
    static func announce(_ words: String) { UIAccessibility.post(notification: .announcement, argument: words) }
    static func open(_ url: URL) { UIApplication.shared.open(url, options: [:], completionHandler: nil) }
    static func share(_ text: String) { ShareSheet.show(text) }
    static func refreshInBackground(_ on: Bool) { FeedSchedule.apply(on) }
    static func backgroundTask() -> () -> Void {
        let id = UIApplication.shared.beginBackgroundTask()
        return { UIApplication.shared.endBackgroundTask(id) }
    }
}

extension AppModel {
    /// What the share sheet left for the app, taken once.
    func takeHandoff() {
        if let h = Handoff.take() { playerOpen = false; queueOpen = false; switch h.ask { case .open: openShared(h.text); case .like: likeShared(h.text) } }
    }
}

/// The system's share sheet over whatever is on top.
@MainActor enum ShareSheet {
    static func show(_ text: String) {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState == .foregroundActive }
        guard var top = scene?.keyWindow?.rootViewController else { return }
        while let p = top.presentedViewController { top = p }
        top.present(UIActivityViewController(activityItems: [text], applicationActivities: nil), animated: true)
    }
}
