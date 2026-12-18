import AppKit
import BPHost
import BPPlay
import BPTheme
import SwiftUI

@main
struct MacApp: App {
    @NSApplicationDelegateAdaptor(MacDelegate.self) private var delegate
    // The scrubber's wave follows the sound: every item gets the tap, before the first is made.
    init() { Listening.on = true }
    var body: some Scene {
        // One window, not a group: closing it keeps the app alive and the Dock brings it back.
        Window("Bandpass", id: "main") { MacRoot().frame(minWidth: Mac.minWidth, minHeight: Mac.minHeight) }
            .windowStyle(.hiddenTitleBar)
            .defaultSize(width: 1440, height: 900)
            .commands { MacCommands() }
    }
}

final class MacDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ note: Notification) {
        Tide.registerFonts(); PlayerKey.listen()
        #if DEBUG
        if Bandpass.demo, !Drive.logsIn { Session.shared.loggedIn(fanId: Int64(UserDefaults.standard.integer(forKey: "demoFan")).nonZero ?? 1) }
        if Drive.on { NSApp.setActivationPolicy(.accessory); Drive.start() } else { NSApp.setActivationPolicy(.regular); NSApp.activate() }
        #else
        NSApp.setActivationPolicy(.regular); NSApp.activate()
        #endif
        let nav = AppModel.shared.nav, playing = Playing.shared
        // A press plays in the tab it was made in, whichever is in front when the sound starts (AC-4).
        playing.claim = { let tab = nav.front.id; return { nav.queues.turn(to: tab) } }
        playing.elsewhere = { nav.queues.active != nil && nav.queues.active != nav.front.id }
        AppModel.shared.start(); DownloadStore.shared.start()
        Task { for await on in await Bandpass.shared.settings.mediaKeys() { Playing.shared.mediaKeys(on) } }
    }

    /// The tabs as they are, at ⌘Q (AC-8).
    func applicationWillTerminate(_ note: Notification) { MainActor.assumeIsolated { TabKeeper.shared.save() } }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }
    /// AC-8a: a click on the Dock icon with no window open brings it back.
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { true }
}

/// The menu bar (AC-8b): File, View, Controls, Window and Help beside the system's. An item with a key is never off here, see `PlayerKey`.
struct MacCommands: Commands {
    var body: some Commands {
        CommandGroup(replacing: .newItem) { Button("New tab") { AppModel.shared.nav.newTab() }.keyboardShortcut("t") }
        CommandGroup(replacing: .saveItem) { CloseItem() }
        CommandGroup(replacing: .appSettings) { Button("Settings…") { AppModel.shared.nav.go(.settings) }.keyboardShortcut(","); LogOutItem() }
        CommandGroup(before: .toolbar) { ViewItems() }
        CommandMenu("Controls") { ControlItems() }
        CommandGroup(replacing: .help) { Button("Keyboard shortcuts") { AppModel.shared.nav.keys = true }.keyboardShortcut("/") }
        CommandGroup(after: .windowArrangement) {
            ForEach(1...9, id: \.self) { n in Button(n == 9 ? "Last tab" : "Tab \(n)") { AppModel.shared.nav.tabs.select(number: n) }.keyboardShortcut(KeyEquivalent(Character("\(n)")), modifiers: .command) }
        }
    }
}

private struct CloseItem: View {
    private let nav = AppModel.shared.nav
    var body: some View {
        // The last tab at Home closes the window, as a browser's does.
        Button("Close tab") { if nav.tabs.all.count == 1, nav.front.page == .home { NSApp.keyWindow?.performClose(nil) } else { nav.close(nav.front.id) } }.keyboardShortcut("w")
    }
}

private struct LogOutItem: View {
    private let app = AppModel.shared
    var body: some View {
        Button("Log out of Bandcamp…") {
            let a = NSAlert(); a.messageText = "Log out of Bandcamp?"; a.informativeText = "Your tabs and their queues close. Playlists and settings stay."
            a.addButton(withTitle: "Log out"); a.addButton(withTitle: "Cancel")
            if a.runModal() == .alertFirstButtonReturn { app.nav.logOut() }
        }.disabled(app.shows == .guest)
    }
}

private struct ViewItems: View {
    private let nav = AppModel.shared.nav
    var body: some View {
        Button("Back") { nav.back() }.keyboardShortcut("[")
        Button("Forward") { nav.front.forward() }.keyboardShortcut("]")
        Divider()
        Button("Playing") { nav.panel = nav.panel == .playing ? nil : .playing }
        Button("Queue") { nav.panel = nav.panel == .queue ? nil : .queue }
        Button("Cart") { nav.panel = nav.panel == .cart ? nil : .cart }
        Button("Downloads") { nav.panel = nav.panel == .downloads ? nil : .downloads }
        Divider()
    }
}

/// `PlayerKey` takes these keys before the menu sees them; here they are to read and to press.
private struct ControlItems: View {
    var body: some View {
        item("Play or pause", .toggle, .space)
        item("Next", .next, .rightArrow, .command)
        item("Previous", .previous, .leftArrow, .command)
        item("Next record", .nextRecord, .rightArrow, [.command, .option])
        item("Previous record", .previousRecord, .leftArrow, [.command, .option])
        Divider()
        item("Back 15 seconds", .back, .leftArrow)
        item("Ahead 15 seconds", .ahead, .rightArrow)
        Menu("Jump to") { ForEach(1...9, id: \.self) { n in item("\(n)0 %", .jump(n), KeyEquivalent(Character("\(n)"))) } }
        Divider()
        item("Wishlist what is playing", .heart, "h")
        item("Add what is playing to a playlist", .playlist, "p")
        Divider()
        item("Volume up", .louder, .upArrow, .command)
        item("Volume down", .quieter, .downArrow, .command)
    }
    private func item(_ name: String, _ key: PlayerKey, _ k: KeyEquivalent, _ m: EventModifiers = []) -> some View {
        Button(name) { key.press() }.keyboardShortcut(k, modifiers: m).disabled(!key.on)
    }
}

private extension Int64 { var nonZero: Int64? { self == 0 ? nil : self } }
