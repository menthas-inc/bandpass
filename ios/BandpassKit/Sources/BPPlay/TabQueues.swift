import Foundation
import Observation
import BPModel

/// 039 AC-4 to AC-7: a queue a tab over the one player. A tab's queue is a row of the `queue` table by the tab's id; the player saves to the row of the tab that plays.
@Observable public final class TabQueues {
    /// The tab whose queue the player holds.
    public private(set) var active: Int?
    private var rests: [Int: SavedQueue] = [:]
    /// The active tab was closed: its queue goes, row too, once something else plays.
    @ObservationIgnored private var closed: Set<Int> = []
    @ObservationIgnored private let player: Player
    public init(_ player: Player) { self.player = player }

    /// What a tab that is not active keeps.
    public func rest(_ tab: Int) -> SavedQueue? { rests[tab] }

    /// Called just before a play press in `tab`.
    public func turn(to tab: Int) {
        guard active != tab else { return }
        let left = active.map { ($0, player.saved) }
        player.swap(to: tab, rests.removeValue(forKey: tab))
        active = tab
        guard let (was, queue) = left else { return }
        if closed.remove(was) != nil { player.dropRow(was) } else { rests[was] = queue }
    }

    /// The tab's own play button: the active tab's toggles, another's goes on from its place.
    public func resume(_ tab: Int) {
        if active == tab { return player.toggle() }
        guard rests[tab] != nil else { return }
        turn(to: tab)
        player.play()
    }

    public func close(_ tab: Int) {
        if tab == active { closed.insert(tab); return }
        rests[tab] = nil
        player.dropRow(tab)
    }

    /// At start: every tab's queue is read from its row, the active one goes into the player, all paused. A play pressed before they are read stands.
    public func restore(active was: Int?, tabs: [Int]) async {
        var read: [Int: SavedQueue] = [:]
        for tab in tabs { read[tab] = await player.readRow(tab) }
        for (tab, q) in read where tab != active && (tab != was || active != nil) { rests[tab] = q }
        guard let was, active != was else { return }
        // Closed while it played, then the app quit.
        if !tabs.contains(was) { return player.dropRow(was) }
        if active == nil { player.swap(to: was, read[was]); active = was }
    }
}
