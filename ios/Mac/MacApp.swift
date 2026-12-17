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
            .commands { MacCommands() }
    }
}

final class MacDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ note: Notification) {
        Tide.registerFonts(); Typing.shared.start()
        #if DEBUG
        if Bandpass.demo { Session.shared.loggedIn(fanId: Int64(UserDefaults.standard.integer(forKey: "demoFan")).nonZero ?? 1) }
        if Drive.on { NSApp.setActivationPolicy(.accessory); Drive.start() } else { NSApp.setActivationPolicy(.regular); NSApp.activate() }
        #else
        NSApp.setActivationPolicy(.regular); NSApp.activate()
        #endif
        let nav = AppModel.shared.nav, playing = Playing.shared
        // A press plays in the tab it was made in, whichever is in front when the sound starts (AC-4).
        playing.claim = { let tab = nav.front.id; return { nav.queues.turn(to: tab) } }
        playing.elsewhere = { nav.queues.active != nil && nav.queues.active != nav.front.id }
        AppModel.shared.start()
    }

    /// The tabs as they are, at ⌘Q (AC-8).
    func applicationWillTerminate(_ note: Notification) { MainActor.assumeIsolated { TabKeeper.shared.save() } }
    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { false }
    /// AC-8a: a click on the Dock icon with no window open brings it back.
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { true }
}

/// The menu bar (AC-8b): File, View, Controls and Window beside the system's. Space and the arrows are left to a text field that has the focus.
struct MacCommands: Commands {
    private let nav = AppModel.shared.nav, p = Playing.shared
    private var typing: Bool { Typing.shared.on }
    var body: some Commands {
        CommandGroup(replacing: .newItem) { Button("New tab") { nav.newTab() }.keyboardShortcut("t") }
        CommandGroup(replacing: .saveItem) {
            // The last tab at Home closes the window, as a browser's does.
            Button("Close tab") { if nav.tabs.all.count == 1, nav.front.page == .home { NSApp.keyWindow?.performClose(nil) } else { nav.close(nav.front.id) } }.keyboardShortcut("w")
        }
        CommandGroup(before: .toolbar) {
            Button("Back") { nav.back() }.keyboardShortcut("[").disabled(!nav.front.canGoBack)
            Button("Forward") { nav.front.forward() }.keyboardShortcut("]").disabled(!nav.front.canGoForward)
            Divider()
            Button("Playing") { nav.panel = nav.panel == .playing ? nil : .playing }
            Button("Queue") { nav.panel = nav.panel == .queue ? nil : .queue }
            Divider()
        }
        CommandMenu("Controls") {
            Button("Play or pause") { p.toggle() }.keyboardShortcut(.space, modifiers: []).disabled(typing || p.ref == nil)
            Button("Next") { p.shown.next() }.keyboardShortcut(.rightArrow, modifiers: .command).disabled(typing || p.ref == nil)
            Button("Previous") { p.shown.previous() }.keyboardShortcut(.leftArrow, modifiers: .command).disabled(typing || p.ref == nil)
            Button("Next record") { p.shown.albumStep(1) }.keyboardShortcut(.rightArrow, modifiers: [.command, .option]).disabled(typing || p.ref == nil)
            Button("Previous record") { p.shown.albumStep(-1) }.keyboardShortcut(.leftArrow, modifiers: [.command, .option]).disabled(typing || p.ref == nil)
            Divider()
            Button("Volume up") { MacVolume.step(0.1) }.keyboardShortcut(.upArrow, modifiers: .command).disabled(typing || p.remote)
            Button("Volume down") { MacVolume.step(-0.1) }.keyboardShortcut(.downArrow, modifiers: .command).disabled(typing || p.remote)
        }
        CommandGroup(after: .windowArrangement) {
            ForEach(1...9, id: \.self) { n in Button(n == 9 ? "Last tab" : "Tab \(n)") { nav.tabs.select(number: n) }.keyboardShortcut(KeyEquivalent(Character("\(n)")), modifiers: .command) }
        }
    }
}

private extension Int64 { var nonZero: Int64? { self == 0 ? nil : self } }
