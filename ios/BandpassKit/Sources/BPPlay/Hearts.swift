import Foundation
import BPModel

/// The wishlist heart: one state for every surface that draws an item. It fills on press, is pending until Bandcamp answers, settles, or reverts.
/// An album heart is the album, a track heart the track.
public actor Hearts {
    public nonisolated struct Ports: Sendable {
        /// The row of `mine` for a key, as it changes (db.mine().one).
        public var mine: @Sendable (String) async -> AsyncStream<Mine?>
        public var putMine: @Sendable (Mine) async -> Void
        public var removeMine: @Sendable (String) async -> Void
        public var queueAction: @Sendable (QueuedAction) async -> Void
        /// Who the person is, through the press's own call (Who.fanId).
        public var fanId: @Sendable (Call) async -> Got<Int64>
        /// Wishlist.set: the answer is the state it asked for.
        public var set: @Sendable (_ call: Call, _ fan: Int64, _ type: String, _ id: Int64, _ bandId: Int64, _ on: Bool) async -> Got<Bool>
        public var now: @Sendable () -> Int64
        public init(mine: @escaping @Sendable (String) async -> AsyncStream<Mine?>, putMine: @escaping @Sendable (Mine) async -> Void, removeMine: @escaping @Sendable (String) async -> Void,
                    queueAction: @escaping @Sendable (QueuedAction) async -> Void, fanId: @escaping @Sendable (Call) async -> Got<Int64>,
                    set: @escaping @Sendable (Call, Int64, String, Int64, Int64, Bool) async -> Got<Bool>, now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }) {
            self.mine = mine; self.putMine = putMine; self.removeMine = removeMine; self.queueAction = queueAction; self.fanId = fanId; self.set = set; self.now = now
        }
    }

    private struct Sub { var key: String; var mine: Mine?; var seen: Bool; var out: AsyncStream<HeartState>.Continuation }
    private let ports: Ports
    private var pending: [String: Bool] = [:]
    /// Keys whose press is reading the store to decide: a second press then is the same press.
    private var deciding: Set<String> = []
    private var subs: [Int: Sub] = [:]
    private var nextSub = 0

    public init(_ ports: Ports) { self.ports = ports }

    /// The item's state as it changes: Pending while a toggle is in flight, else On when it is wished (an owned item is not a heart).
    public nonisolated func state(_ key: String) -> AsyncStream<HeartState> {
        AsyncStream { out in
            let t = Task { await self.watch(key, out) }
            out.onTermination = { _ in t.cancel() }
        }
    }

    private func watch(_ key: String, _ out: AsyncStream<HeartState>.Continuation) async {
        let id = nextSub; nextSub += 1
        subs[id] = Sub(key: key, mine: nil, seen: false, out: out)
        defer { subs[id] = nil }
        for await m in await ports.mine(key) {
            subs[id]?.mine = m; subs[id]?.seen = true
            tell(id)
        }
    }

    private func tell(_ id: Int) {
        guard let s = subs[id], s.seen else { return }
        s.out.yield(pending[s.key].map { .pending(on: $0) } ?? (s.mine.map { !$0.owned } == true ? .on : .off))
    }
    private func setPending(_ key: String, _ on: Bool?) {
        pending[key] = on
        for id in subs.keys where subs[id]?.key == key { tell(id) }
    }

    /// The state it asked for, or why not. Two surfaces pressing at once (the player and the car) make one call.
    public func toggle(_ call: @escaping Call, _ item: HeartItem) async -> Got<Bool> {
        let fan: Int64
        switch await ports.fanId(call) { case .ok(let f): fan = f; case .fail(let f): return .fail(f) }
        if let p = pending[item.key] { return .ok(p) }
        if deciding.contains(item.key) { return .ok(true) }
        deciding.insert(item.key)
        var row: Mine?
        for await m in await ports.mine(item.key) { row = m; break }
        deciding.remove(item.key)
        let on = row.map { $0.owned } != false
        setPending(item.key, on)
        // A press cancelled mid-call (the screen recreated) still frees the heart.
        defer { setPending(item.key, nil) }
        let r = await ports.set(call, fan, item.type, item.id, item.bandId, on)
        // An add goes to the server's action log with the next sync (the shared contract); a removal is not logged.
        if case .ok = r, !Task.isCancelled {
            if on { await ports.putMine(Mine(key: item.key, owned: false, bandId: item.bandId)); await ports.queueAction(QueuedAction(key: item.key, kind: "wishlist", at: ports.now())) }
            else { await ports.removeMine(item.key) }
        }
        return r
    }
}
