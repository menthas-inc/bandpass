import BPModel
import Foundation

// The tables as BPSync sees them: BPSync reaches BPData through these ports only (BPModel/Sync.swift). The app builds one of each.

/// The heard table (PlayDao.heard, heardSince).
public struct HeardTable: HeardPort {
    private let db: Database
    public init(_ db: Database) { self.db = db }
    public func since(afterMs: Int64) async -> [Heard] { await db.play.heardSince(afterMs) }
    public func add(_ rows: [Heard]) async { await db.play.heard(rows) }
}

/// The server's nightly list (the rec table) and the fans to follow that came with it (FanPicks).
public struct RecTable: RecPort {
    private let db: Database
    private let picks: FanPicks
    public init(_ db: Database, picks: FanPicks) { self.db = db; self.picks = picks }
    public func replace(_ rows: [RecRow]) async { await db.recs.replace(rows) }
    public func fans(_ list: [FanPick]) async { await picks.replace(list) }
}

public struct ListenLog: ListenPort {
    private let db: Database
    public init(_ db: Database) { self.db = db }
    public func since(afterMs: Int64) async -> [Listen] { await db.play.listensSince(afterMs) }
}

/// Wishlist adds made here (action_queue).
public struct ActionOutbox: Outbox {
    private let db: Database
    public init(_ db: Database) { self.db = db }
    public func waiting() async -> [QueuedAction] { await db.play.actions() }
    public func sent(_ rows: [QueuedAction]) async { await db.play.dropActions(rows) }
}

/// A radio's "Doesn't belong" reports (misfit_queue).
public struct MisfitOutbox: Outbox {
    private let db: Database
    public init(_ db: Database) { self.db = db }
    public func waiting() async -> [QueuedMisfit] { await db.play.misfits() }
    public func sent(_ rows: [QueuedMisfit]) async { await db.play.dropMisfits(rows) }
}

/// PACE-12: the pacing state in one row.
public struct SQLitePacingStore: PacingStore {
    private let db: Database
    public init(_ db: Database) { self.db = db }
    public func load() async -> PacingState {
        await db.pacing.get().map { PacingState(hourKey: $0.hourKey, hourCount: $0.hourCount, dayKey: $0.dayKey, dayCount: $0.dayCount, pausedUntil: $0.pausedUntil, limited: $0.limited) } ?? PacingState()
    }
    public func save(_ state: PacingState) async {
        await db.pacing.put(PacingRow(id: 0, hourKey: state.hourKey, hourCount: state.hourCount, dayKey: state.dayKey, dayCount: state.dayCount, pausedUntil: state.pausedUntil, limited: state.limited))
    }
}
