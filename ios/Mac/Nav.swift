import AppKit
import BPHost
import BPPlay
import BPUI
import Observation

/// Where the person is on the Mac: tabs, each with its own history, choices and queue. The phone's twin is ios/App/Nav.swift.
@MainActor @Observable final class Nav {
    private(set) var tabs = Tabs(nil, kept: Choices())
    /// What the pages call themselves, for the tabs' labels; a page says it once it knows.
    var names: [Page: PageName] = [:]
    struct PageName: Equatable { var title: String, art: URL? }

    /// The side panel, kept while the app runs (AC-1).
    enum Panel: Hashable { case playing, queue, cart, downloads }
    var panel: Panel?
    /// The sheet of shortcuts (AC-44).
    var keys = false
    /// The playing record's tracks in the window's corner, while there is room (the person, 2026-12-18).
    var glance = true
    /// What up and down do on the page in front; only the wishlist has it.
    @ObservationIgnored var arrows: ((Int) -> Void)?
    /// Nothing but the background is drawn until the saved tabs are read (AC-8), so no page reads twice.
    var ready = false
    /// A new tab flashes once.
    var fresh: Int?
    /// The model already started over this run: a file read after it is stale.
    @ObservationIgnored private(set) var startedOver = false

    @ObservationIgnored private(set) lazy var queues = TabQueues(Playing.shared.player)
    var front: TabState { tabs.front }
    var choices: Choices? { front.choices }

    func go(_ r: Route) { show(Page(r)) }
    /// Every link of every page comes through here, so ⌘ opens a tab behind and ⇧⌘ one in front wherever a place is pressed (AC-2).
    func show(_ p: Page) {
        let keys = Self.pressed
        if keys.contains(.command) { open(p, behind: !keys.contains(.shift)) } else { front.go(p) }
    }
    func open(_ p: Page, behind: Bool = true) { fresh = tabs.open(p, behind: behind).id }
    func back() { front.back() }
    /// Logged in or out: one tab at Home, every old queue dropped (AC-52). A new tab first, so no old id comes back for a new queue.
    func startOver(guest: Bool) {
        startedOver = true
        // A log out has just done it, and the model asks again when the login page comes.
        if tabs.all.count == 1, front.history == [.home] { return }
        let old = tabs.all.map(\.id)
        tabs.open(.home, behind: false)
        for id in old { close(id) }
    }
    /// Out of Bandcamp: the music, the tabs and their queues go, then the login in every web view, then what was read with it (AC-50). Playlists, marks and settings stay.
    func logOut() {
        let app = AppModel.shared, g = app.g
        app.stopWalk()
        startOver(guest: true); queues.turn(to: front.id)
        names = [:]; panel = nil
        CartStore.shared.clear(); DownloadStore.shared.logOut()
        Task {
            // First, so the login page follows at once: a login that only lapsed would leave the window and a band over it.
            await g.settings.refreshed(0)
            #if DEBUG
            // The made-up session has no page to clear.
            if Bandpass.demo { Session.shared.lapsed() } else { await g.engine.logOut(session: .shared) }
            #else
            await g.engine.logOut(session: .shared)
            #endif
            await g.db.forgetRead()
            await g.settings.following([]); await g.sceneMine.forget()
        }
    }
    func newTab() { open(.home, behind: false) }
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
