import AppKit
import BPHost
import BPTheme
import SwiftUI

@main
struct MacApp: App {
    @NSApplicationDelegateAdaptor(MacDelegate.self) private var delegate
    var body: some Scene {
        // One window, not a group: closing it keeps the app alive and the Dock brings it back.
        Window("Bandpass", id: "main") { MacRoot().frame(minWidth: Mac.minWidth, minHeight: Mac.minHeight) }
            .windowStyle(.hiddenTitleBar)
            .defaultSize(width: 1440, height: 900)
    }
}

final class MacDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ note: Notification) {
        Tide.registerFonts(); NSApp.setActivationPolicy(.regular); NSApp.activate()
        #if DEBUG
        if Bandpass.demo { Session.shared.loggedIn(fanId: Int64(UserDefaults.standard.integer(forKey: "demoFan")).nonZero ?? 1) }
        if let folder = UserDefaults.standard.string(forKey: "shot") { Self.shoot(into: folder) }
        #endif
        let nav = AppModel.shared.nav, playing = Playing.shared
        // A press plays in the tab it was made in, whichever is in front when the sound starts (AC-4).
        playing.claim = { let tab = nav.front.id; return { nav.queues.turn(to: tab) } }
        playing.elsewhere = { nav.queues.active != nil && nav.queues.active != nav.front.id }
        AppModel.shared.start()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }
    /// AC-8a: a click on the Dock icon with no window open brings it back.
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { true }

    #if DEBUG
    /// `-shot <folder>`: three seconds on, a picture of the window goes to window.png there and the app quits.
    private static func shoot(into folder: String) {
        Task {
            try? await Task.sleep(for: .seconds(3))
            // With the display asleep SwiftUI opens no window: the same root is drawn in one that is never shown.
            var v = NSApp.windows.first(where: { $0.contentView != nil && $0.frame.width > 100 })?.contentView
            if v == nil {
                let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900), styleMask: [.borderless], backing: .buffered, defer: false)
                w.contentView = NSHostingView(rootView: MacRoot()); v = w.contentView; w.contentView?.layoutSubtreeIfNeeded()
                try? await Task.sleep(for: .seconds(1))
            }
            if let v, let rep = v.bitmapImageRepForCachingDisplay(in: v.bounds) {
                v.cacheDisplay(in: v.bounds, to: rep)
                do { try rep.representation(using: .png, properties: [:])?.write(to: URL(filePath: folder).appending(path: "window.png")) } catch { NSLog("shot: \(error)") }
            }
            NSApp.terminate(nil)
        }
    }
    #endif
}

private extension Int64 { var nonZero: Int64? { self == 0 ? nil : self } }
