import AppKit
import BPPlay
import BPUI
import Observation

/// Where the person is on the Mac: tabs, each with its own history, choices and queue. The phone's twin is ios/App/Nav.swift.
@MainActor @Observable final class Nav {
    private(set) var tabs = Tabs(nil, kept: Choices())
    /// What the pages call themselves, for the tabs' labels; a page says it once it knows.
    var names: [Page: PageName] = [:]
    struct PageName: Equatable { var title: String, art: URL? }

    @ObservationIgnored private(set) lazy var queues = TabQueues(Playing.shared.player)
    var front: TabState { tabs.front }
    var choices: Choices? { front.choices }

    func go(_ r: Route) { show(Page(r)) }
    /// Every link of every page comes through here, so ⌘ opens a tab behind and ⇧⌘ one in front wherever a place is pressed (AC-2).
    func show(_ p: Page) {
        let keys = Self.pressed
        if keys.contains(.command) { tabs.open(p, behind: !keys.contains(.shift)) } else { front.go(p) }
    }
    func back() { front.back() }
    /// Logged in or out: one tab at Home.
    func startOver(guest: Bool) { restore(nil) }
    func showLike(_ id: String, from: String?) { show(.at(.like(id))) }

    /// The tabs as they were, once the kept choices are read (AC-8).
    func restore(_ saved: Data?) { tabs = Tabs(saved, kept: AppModel.shared.kept) }
    func close(_ id: Int) { tabs.close(id); queues.close(id) }

    /// The keys held by the click being handled; none for anything but a click, so a menu's own ⌘ opens nothing.
    private static var pressed: NSEvent.ModifierFlags {
        guard let e = NSApp.currentEvent, e.type == .leftMouseUp || e.type == .leftMouseDown else { return [] }
        return e.modifierFlags
    }
}
