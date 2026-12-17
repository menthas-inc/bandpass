import BPData
import BPLogic
import BPModel
import BPUI
import SwiftUI

/// Spec 036: the track an album starts on, as MainActivity wires it. A choice a list, kept on the device; the picks are asked as a list is drawn and never at a press (AC-6).
extension AppModel {
    func startOf(_ l: PickList) -> Start { starts[l] ?? l.default }

    /// What a list's choice is asked of the server by; nil for First and Featured, which ask nothing. `seeds`: Like this's, as item keys.
    func askOf(_ l: PickList, seeds: [String] = []) -> PickAsk? {
        switch startOf(l).by {
        case "taste": PickAsk("taste")
        case "like": seeds.isEmpty ? nil : PickAsk("like", seeds: Array(seeds.prefix(10)))
        default: nil
        }
    }
    /// Decision 6: one setting for every radio; a guest has the default (037 AC-11). A radio's id starts at 0.
    var radiosStart: RadioStart { guest ? .default : radioStart }
    func radioAsk(_ id: Int64) -> PickAsk? { radiosStart.by.map { PickAsk($0, radio: id) } }

    /// The lead refs of a list given their start, from the picks held now: with none yet, the featured track.
    func started(_ refs: [TrackRef], how: String, ask: PickAsk?) -> [TrackRef] {
        let held = ask.flatMap { pickMap[$0.id] }
        return refs.map { Picks.lead($0, how, held) }
    }
    func started(_ refs: [TrackRef], _ l: PickList, seeds: [String] = []) -> [TrackRef] { started(refs, how: startOf(l).how, ask: askOf(l, seeds: seeds)) }

    /// Albums start on for one list, with the line under it from the page's own `PicksUi`.
    func startUi(_ l: PickList, _ note: PickNote) -> StartUi {
        let g = g
        return StartUi(list: l, chosen: startOf(l), connected: connected != nil, note: note, onPick: { s in Task { @MainActor in self.choices.starts[l] = s; await g.settings.start(l, s) } })
    }
}

/// What a page asks for its picks by: the ask, the albums and the fan, so a change of any asks again.
struct PicksKey: Equatable {
    let ask: String?
    let keys: [String]
    let fan: Int64?
}

/// One page's line under "Albums start on" (AC-11): where its picks stand.
@MainActor @Observable final class PicksUi {
    var note = PickNote()
    @ObservationIgnored private let g = Bandpass.shared

    func load(_ app: AppModel, _ list: PickList, _ keys: [String], seeds: [String] = []) async { await load(app, app.askOf(list, seeds: seeds), keys) }
    func load(_ app: AppModel, _ ask: PickAsk?, _ keys: [String]) async {
        guard let ask, !keys.isEmpty else { note = PickNote(); return }
        let n = await g.picks.load(fan: app.connected?.fanId, ask: ask, keys: keys)
        if !Task.isCancelled { note = n }
    }
}

extension View {
    /// Asks the picks of a list's albums as the list is drawn, and again when the choice, the albums or the account change.
    func picks(_ ui: PicksUi, _ list: PickList, _ keys: [String], seeds: [String] = []) -> some View {
        let app = AppModel.shared
        return task(id: PicksKey(ask: app.askOf(list, seeds: seeds)?.id, keys: keys, fan: app.connected?.fanId)) { await ui.load(app, list, keys, seeds: seeds) }
    }
}

extension View {
    /// Decision 6: a radio's picks, asked as its list is drawn; its own sheet has no group, so there is no line to draw.
    func radioPicks(_ ui: PicksUi, _ id: Int64, _ keys: [String]) -> some View {
        let app = AppModel.shared, ask = app.radioAsk(id)
        return task(id: PicksKey(ask: ask?.id, keys: keys, fan: app.connected?.fanId)) { await ui.load(app, ask, keys) }
    }
}

func albumKeys(_ keys: [String]) -> [String] { keys.filter { $0.hasPrefix("a") } }
