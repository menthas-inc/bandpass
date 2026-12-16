import Foundation
import BPModel

/// A list of recommended albums with a reason each: the server's nightly list (021), and any other source that hands over
/// the same rows (020's Like this). The order is the list's own.
public enum Recs {
    /// Each row's lead track, in the list's order; a play started from the list is logged with the list's code `origin` (021 AC-8).
    public static func refs(_ rows: [RecRow], origin: String) -> [TrackRef] {
        rows.map { TrackRef(bandId: $0.bandId, type: $0.type, tralbumId: $0.itemId, trackId: $0.trackId, title: $0.title, artist: $0.artist, artId: $0.artId, lead: true, origin: origin) }
    }

    public static func view(_ rows: [RecRow], _ sel: RecSelection, _ facts: RecFacts) -> RecView {
        let drawable = rows.filter(\.drawable)
        let left = drawable.filter { !facts.mine.contains($0.key) }
        func unheard(_ r: RecRow) -> Bool { !facts.heard.contains(r.key) || r.key == facts.playing }
        func newToMe(_ r: RecRow) -> Bool { !facts.bands.contains(r.bandId) }
        let kept = left.filter { (!sel.unheardOnly || unheard($0)) && (!sel.newToMe || newToMe($0)) && (!sel.newOnly || $0.isNew) && facts.scenes.keeps($0.key) }
        return RecView(rows: kept.map { RecEntry(row: $0, heard: facts.heard.contains($0.key)) }, total: left.count, drawable: drawable.count,
                       counts: RecCounts(unheard: left.filter(unheard).count, newToMe: left.filter(newToMe).count, newOnly: left.filter(\.isNew).count))
    }

    /// Feature spec item 10, in the extension's words. `drawable`: how many of the kept list's albums can be drawn.
    public static func standing(_ state: SyncState, drawable: Int, now: Int64, zone: TimeZone = .current, online: Bool = true) -> RecStanding {
        // Another account's token: its list is never shown.
        if state.error == SyncState.other { return RecStanding(note: SyncLines.statusLine(state, waiting: 0, now: now, online: online), list: false) }
        if state.error == SyncState.refused { return RecStanding(note: SyncLines.statusLine(state, waiting: 0, now: now, online: online), list: drawable > 0) }
        if drawable > 0 { return RecStanding(note: SyncLines.listNote(state.recsBuiltAt, kept: state.recsStanding == SyncState.unreachable, now: now, zone: zone), list: true) }
        if state.recsStanding == SyncState.unreachable { return RecStanding(note: SyncLines.away("The server did not answer", online: online), list: false, retry: true) }
        if state.recsTriedAt == 0 { return RecStanding(note: nil, list: false, loading: true) }
        return RecStanding(note: "No list yet.", list: false)
    }
}
