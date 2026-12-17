import BPData
import BPModel
import BPPlay
import Foundation
import Observation

/// The tabs, their places and the playing tab, kept in `tabs.json` beside the database and brought back at the next start, paused (AC-8).
@MainActor final class TabKeeper {
    static let shared = TabKeeper()
    private let folder = URL.applicationSupportDirectory.appending(path: "Bandpass", directoryHint: .isDirectory)
    private var file: URL { folder.appending(path: "tabs.json") }
    private var job: Task<Void, Never>?

    /// At the start, once: the kept choices are read first (a new tab copies them), then the file, then the queues. Nothing of the window is drawn before the file is in.
    func start() async {
        let app = AppModel.shared, g = app.g, nav = app.nav
        // The window closed and opened again: the tabs are as they were left, not as the file has them (AC-8a).
        guard !nav.ready else { return }
        if let v = await current(g.settings.volume()) { Playing.shared.player.volume = v }
        if let s = await current(g.settings.selection()) { app.kept.selection = s }
        if let s = await current(g.settings.recSelection()) { app.kept.recSelection = s }
        if let s = await current(g.settings.starts()) { app.kept.starts = s }
        // The model starting the session over (a first run) makes the file stale.
        let saved = nav.startedOver ? nil : Files.read(file).map { Data($0.utf8) }
        if !nav.startedOver { nav.restore(saved) }
        if nav.tabs.unreadable {
            // A file that cannot be read is kept aside, not written over.
            let bad = folder.appending(path: "tabs.bad.json")
            try? FileManager.default.removeItem(at: bad); try? FileManager.default.moveItem(at: file, to: bad)
        }
        let was = nav.tabs.active, ids = nav.tabs.all.map(\.id)
        #if DEBUG
        // `-panel queue|playing`: for the pictures.
        switch UserDefaults.standard.string(forKey: "panel") { case "queue": nav.panel = .queue; case "playing": nav.panel = .playing; default: break }
        #endif
        nav.ready = true
        watch()
        await nav.queues.restore(active: was, tabs: ids)
    }

    /// A moment after tabs, places, the front tab or the playing tab change.
    private func watch() {
        let nav = AppModel.shared.nav
        withObservationTracking {
            _ = nav.tabs.frontId; _ = nav.queues.active
            for t in nav.tabs.all { _ = (t.id, t.place, t.history.count) }
        } onChange: { [weak self] in
            Task { @MainActor in
                self?.job?.cancel()
                self?.job = Task { try? await Task.sleep(for: .milliseconds(400)); if !Task.isCancelled { self?.save() } }
                self?.watch()
            }
        }
    }

    /// Also at quit. Nothing is written before the file was read, or the tabs of the last run would be lost.
    func save() {
        let nav = AppModel.shared.nav
        guard nav.ready else { return }
        _ = Files.write(String(decoding: nav.tabs.saved(active: nav.queues.active), as: UTF8.self), to: file)
    }
}
