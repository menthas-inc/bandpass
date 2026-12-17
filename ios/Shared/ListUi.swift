import BPData
import BPHost
import BPLogic
import BPModel
import BPUI
import SwiftUI

/// Your taste on one list (026): the line to draw and the press. A press asks for the scores first and takes the order only when some landed, so a press that
/// cannot be answered changes nothing and says why (AC-4).
@MainActor @Observable final class TasteUi {
    var note = TasteNote()
    @ObservationIgnored private var job: Task<Void, Never>?
    @ObservationIgnored private let g = Bandpass.shared

    private func load(_ fan: Int64?, _ keys: [String]) async -> TasteNote {
        note = TasteNote(line: Taste.asking, asking: true)
        let n = await g.taste.load(fan: fan, keys: keys)
        if !Task.isCancelled { note = n }
        return n
    }
    func choose(_ fan: Int64?, _ keys: [String], _ apply: @escaping @MainActor () -> Void) {
        job?.cancel()
        job = Task { if await load(fan, keys).scored > 0, !Task.isCancelled { apply() } }
    }
    /// A list already in this order asks for what it has gained (AC-11); what is held costs nothing.
    func follow(_ fan: Int64?, _ keys: [String]) async { if !keys.isEmpty { _ = await load(fan, keys) } }
    func clear() { job?.cancel(); note = TasteNote() }
}

/// The fan's scenes over one list (033): its keys asked as the list arrives and as it grows; the choices are this list's alone.
@MainActor @Observable final class ScenesUi {
    private var choice = ScenesChoice()
    @ObservationIgnored private let g = Bandpass.shared

    func load(_ app: AppModel, _ keys: [String]) async {
        guard let fan = app.connected?.fanId, !keys.isEmpty, !choice.off, app.online else { return }
        let n = await g.sceneCuts.load(fan: fan, keys: keys)
        choice.took(n)
    }
    func resolve(_ app: AppModel, _ keys: [String]) -> (on: SceneOn, ui: SceneUi?) {
        var c = choice
        let r = c.resolve(mine: app.radio.mine, cuts: app.sceneCuts, keys: keys)
        let drawn = c.drawn
        let ui = r.group.map { SceneUi(group: $0, press: { id in Task { @MainActor in self.keep(drawn) { $0.press(id) } } },
                                       none: { Task { @MainActor in self.keep(drawn) { $0.none() } } }, expand: { Task { @MainActor in self.keep(drawn) { $0.expand() } } }) }
        return (r.on, ui)
    }
    /// The order the chips were drawn in is kept with the press, so a chip does not move under the finger.
    private func keep(_ drawn: [String], _ f: (inout ScenesChoice) -> Void) { choice.drawn = drawn; f(&choice) }
}

/// A slow order's reads (AC-17): only on the person's choice, 800 a press, at the background pace.
@MainActor @Observable final class SlowUi {
    var reading: Reading?
    var more = 0
    @ObservationIgnored private var job: Task<Void, Never>?
    @ObservationIgnored private var mark = UUID()
    @ObservationIgnored private let g = Bandpass.shared

    /// `after`: the list's own read, waited for and never cut. `status`: how it ended.
    func read(_ app: AppModel, _ rows: [any Rankable], _ order: ListOrder, after: Task<Void, Never>? = nil, status: @escaping @MainActor (Status) -> Void) {
        let missing = SlowOrder.missing(rows, order, known: Set(app.buyers.keys))
        if missing.isEmpty { more = 0; return }
        let of = min(SlowOrder.perPress, missing.count), g = g
        run {
            await after?.value
            if Task.isCancelled { return }
            self.reading = Reading(done: 0, of: of)
            guard let r = try? await SlowOrder.read(g.background, g.db, fetchers: g.fetchers, missing: missing, progress: { self.tell($0, of) }) else { return }
            self.more = r.left; status(app.status(r.failure))
        }
    }
    func run(_ work: @escaping @MainActor () async -> Void) {
        job?.cancel()
        let m = UUID(); mark = m
        job = Task { await work(); if mark == m { reading = nil } }
    }
    nonisolated func tell(_ n: Int, _ of: Int) { Task { @MainActor in if self.reading != nil { self.reading = Reading(done: n, of: of) } } }
    func stop() { job?.cancel(); mark = UUID(); reading = nil }
}

/// The add-to-playlist sheet of a press on any page (a pure move from the phone's RootView, so the Mac's pages open it too).
struct AddSheet: View {
    let adding: AppModel.Adding
    @Bindable private var app = AppModel.shared
    @State private var holding: [String: Int] = [:]
    init(adding: AppModel.Adding) { self.adding = adding }
    var body: some View {
        let lists = app.g.playlists, refs = adding.refs
        AddToPlaylistSheet(what: adding.what, all: app.playlists ?? [], holding: holding, needed: refs.count, onToggle: { app.toggle($0, refs) }, onCreate: { app.createPlaylist($0, refs) }, note: $app.note)
            .task { for await h in await lists.holding(refs.map(\.trackId)) { holding = h } }
    }
}
