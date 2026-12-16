import Foundation
import BPModel

/// One sync at a time across awaits, which an actor alone does not give (it is re-entered at every await): Kotlin's Mutex.
final class AsyncMutex: @unchecked Sendable {
    private let l = NSLock(); private var held = false; private var waiters: [CheckedContinuation<Void, Never>] = []
    func lock() async {
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            l.lock()
            if held { waiters.append(c); l.unlock() } else { held = true; l.unlock(); c.resume() }
        }
    }
    func unlock() {
        l.lock()
        if waiters.isEmpty { held = false; l.unlock() } else { let c = waiters.removeFirst(); l.unlock(); c.resume() }
    }
}

/// Port of K/sync/Sync.kt's HeardSync: the heard record, the playlists, the plays, Not for me, the wishlist and misfit outboxes and the nightly list, synced with the server.
public actor HeardSync {
    private let server: (any Server)?
    private let store: any SyncStore
    private let heard: any HeardPort
    private let lists: (any PlaylistPort)?, listens: (any ListenPort)?, negatives: (any NegativePort)?, recs: (any RecPort)?
    private let actions: (any Outbox<QueuedAction>)?, misfits: (any Outbox<QueuedMisfit>)?
    private let now: @Sendable () -> Int64
    private let lock = AsyncMutex()
    /// A refused token is not tried again before the app next starts (AC-10): this object lives as long as the process.
    private var quiet = false
    private var lastTry: Int64 = 0
    public nonisolated let hasServer: Bool

    private static let token = Pattern("bp_[A-Za-z0-9_-]{20,100}")
    private static let minute: Int64 = 60_000, hour: Int64 = 3_600_000, day: Int64 = 86_400_000
    private static let maxPulled = 50_000
    private static let maxRounds = 50   // a quarter of a million marks in one sync, past the server's ceiling for a fan
    private static let negRounds = 10   // 20,000 adds and 20,000 removes, 5,000 a request, and two to spare

    public init(server: (any Server)?, store: any SyncStore, heard: any HeardPort, lists: (any PlaylistPort)? = nil, listens: (any ListenPort)? = nil, negatives: (any NegativePort)? = nil,
                recs: (any RecPort)? = nil, actions: (any Outbox<QueuedAction>)? = nil, misfits: (any Outbox<QueuedMisfit>)? = nil,
                now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }) {
        self.server = server; self.store = store; self.heard = heard; self.lists = lists; self.listens = listens; self.negatives = negatives
        self.recs = recs; self.actions = actions; self.misfits = misfits; self.now = now; hasServer = server != nil
    }

    /// The pasted token (AC-9): checked with the server, kept only if it answers, then the first sync.
    public func connect(_ token: String) async -> Outcome {
        await lock.lock(); defer { lock.unlock() }
        guard let s = server else { return .unreachable }
        let clean = token.trimmingCharacters(in: .whitespacesAndNewlines)
        if !Self.token.matches(clean) { return .refused }
        switch await s.me(token: clean) {
        case .ok(let fan):
            if !(await store.connect(token: clean, state: SyncState(fanId: fan))) { return .unreachable }
            // A list kept under the token before this one is not this connection's to show, whoever it was built for (spec 021 AC-15).
            await recs?.replace([]); await recs?.fans([])
            quiet = false
            return await once(nil)
        case .refused: return .refused
        case .unreachable: return .unreachable
        }
    }

    /// Disconnect this device (AC-19): the token and the cursor go, every mark stays.
    public func disconnect() async {
        await lock.lock(); defer { lock.unlock() }
        await store.clear(); await recs?.replace([]); await recs?.fans([])
    }

    /// Spec 021: the list asked for by the screen that shows it (its open, its Retry), at most once a minute. It takes the sync's own lock, so a sync that is running cannot save
    /// an older "last asked" over this one. `force`: a Retry, asked now whatever the minute's limit says (the audit, 2026-12-14).
    public func list(force: Bool = false) async {
        await lock.lock(); defer { lock.unlock() }
        guard let s = server, let state = await store.state() else { return }
        if quiet || state.error == SyncState.other { return }
        guard let token = await store.token() else { return }
        switch await listed(s, token, state, force ? 0 : Self.minute) {
        case .ok(let next): await store.save(next)
        case .refused: quiet = true; var x = state; x.error = SyncState.refused; await store.save(x)
        case .unreachable: break
        }
    }

    /// Spec 020: music like a seed, asked on the person's press. Not under the sync's lock: a press does not wait for a sync. Never asked with no token, with another account's,
    /// or while the token stands refused; a 401 is the sync's own refusal, quiet until the next start or paste (006 AC-10). An answer that lands after a disconnect is dropped.
    public func like(_ seeds: [LikeSeed.SeedKey], buyers: [Int64] = []) async -> Liked {
        guard let s = server else { return .away }
        guard let state = await store.state() else { return .refused }
        if quiet || state.error == SyncState.refused || state.error == SyncState.other { return .refused }
        guard let token = await store.token() else { return .refused }
        let r = await s.like(token: token, seeds: seeds, buyers: buyers)
        if r == .refused { await refuse() }
        return await store.state()?.fanId == state.fanId ? r : .refused
    }

    /// Spec 026: the fan's scores for a list's keys, asked when the person chooses the order or a list in it gains items. The standing is `like`'s: never asked with no token,
    /// with another account's, or while the token stands refused; a 401 is the sync's own refusal; an answer that lands after a disconnect is dropped. A build with no server has no such order.
    public func taste(_ keys: [String]) async -> Tasted { await tasted { s, t in await s.taste(token: t, keys: keys) } }
    /// Spec 033: the scene cuts of a list's keys, asked as the list arrives, with `taste`'s standing.
    public func sceneAlbum(_ keys: [String]) async -> Tasted { await tasted { s, t in await s.sceneAlbum(token: t, keys: keys) } }
    /// Spec 036: the track each album of a list starts on, with `taste`'s standing.
    public func picks(_ ask: PickAsk, _ keys: [String]) async -> Picked {
        let r = await standing { s, t in await s.picks(token: t, ask: ask, keys: keys) }
        return r ?? .refused
    }
    private func tasted(_ ask: (any Server, String) async -> Tasted) async -> Tasted { await standing(ask) ?? .refused }
    /// The ask with the sync's standing: nil when it may not be asked or the account changed under it; a 401 is the sync's own refusal.
    private func standing<R: Sendable & Equatable>(_ ask: (any Server, String) async -> R) async -> R? where R: Refusable {
        guard let s = server else { return nil }
        guard let state = await store.state() else { return nil }
        if quiet || state.error == SyncState.refused || state.error == SyncState.other { return nil }
        guard let token = await store.token() else { return nil }
        let r = await ask(s, token)
        if r.isRefused { await refuse() }
        return await store.state()?.fanId == state.fanId ? r : nil
    }

    /// Spec 032: a scenes read or ask on the person's press, with `like`'s standing.
    public func scenes<T: Sendable>(_ ask: @Sendable (any Server, String) async -> Answer<T>) async -> Answer<T> {
        guard let s = server else { return .refused }
        guard let state = await store.state() else { return .refused }
        if quiet || state.error == SyncState.refused || state.error == SyncState.other { return .refused }
        guard let token = await store.token() else { return .refused }
        let r = await ask(s, token)
        if case .refused = r { await refuse() }
        return await store.state()?.fanId == state.fanId ? r : .refused
    }

    /// Spec 037: the radios and one radio's albums: the fan's own asks while connected, the open ones for a `guest` or with no connection (AC-7).
    public func radios<T: Sendable>(guest: Bool, _ ask: @Sendable (any Server, String?) async -> Answer<T>) async -> Answer<T> {
        guard let s = server else { return .unreachable }
        let state = await store.state()
        if guest || state == nil { return await ask(s, nil) }
        return await scenes { s, t in await ask(s, t) }
    }

    /// A 401 on a press: the sync goes quiet and the standing says so.
    private func refuse() async {
        await lock.lock(); defer { lock.unlock() }
        quiet = true
        if var st = await store.state() { st.error = SyncState.refused; await store.save(st) }
    }

    /// One sync, never two at once, and at most one a minute. `fan`: the fan logged in to Bandcamp on this phone, when known.
    public func run(fan: Int64? = nil) async -> Outcome {
        await lock.lock(); defer { lock.unlock() }
        if now() - lastTry < Self.minute { return .none }
        return await once(fan)
    }

    private func once(_ fan: Int64?) async -> Outcome {
        guard let s = server, let state = await store.state() else { return .none }
        lastTry = now()
        // The standing is there and the token cannot be opened (the Keychain's key is gone after a restore, say): ask for it again, as for a replaced one, where a silent stop
        // would leave "Synced 3 h ago" on the screen for good.
        guard let token = await store.token() else { var x = state; x.error = SyncState.refused; await store.save(x); return .refused }
        if quiet { return .quiet }
        // The stores are the logged-in fan's: a token for another account pushes and pulls nothing (AC-11).
        if let fan, fan != state.fanId { var x = state; x.error = SyncState.other; await store.save(x); return .otherAccount }
        let startedAt = now()
        // A mark is stamped when it is written, so "since the last push" is a time on this phone's own clock; the second of overlap is for a write racing the read, and sending a
        // mark twice is harmless (the server keeps the first).
        let mine = await heard.since(afterMs: state.pushedAt - 1000)
        var seq = state.heardSeq
        var pulled: [Heard] = []
        var i = 0, round = 0
        while true {
            let r: Answer<HeardPage>
            if round < Self.maxRounds { r = await s.heard(token: token, since: seq, add: Array(mine[min(i, mine.count)..<min(i + Wire.maxMarks, mine.count)]), now: startedAt) } else { r = .unreachable }
            switch r {
            case .ok(let page):
                pulled += page.add; seq = page.seq; i += Wire.maxMarks; round += 1
                if i >= mine.count && !page.more { break }
                continue
            case .refused: quiet = true; var x = state; x.error = SyncState.refused; await store.save(x); return .refused
            case .unreachable: var x = state; x.error = SyncState.unreachable; await store.save(x); return .unreachable
            }
            break
        }
        // Written only now, with every mark of this phone's sent (the same order of things as the extension).
        if !pulled.isEmpty { await heard.add(pulled) }
        var next = state; next.heardSeq = seq; next.pushedAt = startedAt; next.syncedAt = now(); next.error = nil
        await store.save(next)
        // After the heard record and apart from it, and from each other (spec 021): a part that fails costs none of what is saved and holds back no part after it. Only a refused
        // token stops the run, since every part would be refused.
        var failed = false
        for part in 0..<6 {
            let r: Answer<SyncState>
            switch part {
            case 0: r = await hidden(s, token, next)
            case 1: r = await playlists(s, token, next, startedAt)
            case 2: r = await plays(s, token, next, startedAt)
            case 3: r = await send(actions, next, { Wire.sendable($0, now: startedAt) }) { await s.actions(token: token, rows: $0) }
            case 4: r = await send(misfits, next, { Wire.sendable($0, now: startedAt) }) { await s.misfits(token: token, rows: $0) }
            default: r = await listed(s, token, next, Self.hour)
            }
            switch r {
            case .ok(let v): next = v; await store.save(next)
            case .refused: quiet = true; var x = next; x.error = SyncState.refused; await store.save(x); return .refused
            case .unreachable: failed = true
            }
        }
        if failed { var x = next; x.error = SyncState.unreachable; await store.save(x) }
        return failed ? .unreachable : .ok
    }

    /// Not for me (spec 021 AC-11 to AC-15): what was hidden here and what was restored or cleared here go up, 5,000 entries a request (the server's limit), and the whole set comes
    /// back and is merged, until nothing waits. The store reads what waits off its own rows each round, so what the person does while a request is out goes up in the next one.
    private func hidden(_ s: any Server, _ token: String, _ state: SyncState) async -> Answer<SyncState> {
        guard let port = negatives else { return .ok(state) }
        if !(await port.belongsTo(state.fanId)) { var x = state; x.negOther = true; return .ok(x) }
        var seq = state.negSeq
        for round in 0..<Self.negRounds {
            let w = await port.waiting()
            let adds = w.hidden.filter { Wire.sendable($0) }, removes = w.restored.filter { Wire.sendable($0) }
            if round > 0 && adds.isEmpty && removes.isEmpty { break }
            let add = Array(adds.prefix(Wire.maxMarks))
            switch await s.negatives(token: token, since: seq, add: add, remove: Array(removes.prefix(Wire.maxMarks - add.count))) {
            case .ok(let page): if let set = page.set { await port.merge(set) }; seq = page.seq
            case .refused: return .refused
            case .unreachable: return .unreachable
            }
        }
        var x = state; x.negSeq = seq; x.negOther = false
        return .ok(x)
    }

    /// The server's nightly list (spec 021 AC-4, AC-5), asked for with the kept copy's tag and no more often than `every`. When it was asked is saved before the request, so the
    /// limit holds across a restart. A list that did not come is the list's own standing, shown where the list is, and never the sync's error.
    private func listed(_ s: any Server, _ token: String, _ state: SyncState, _ every: Int64) async -> Answer<SyncState> {
        guard let port = recs else { return .ok(state) }
        if now() - state.recsTriedAt < every { return .ok(state) }
        var tried = state; tried.recsTriedAt = now(); await store.save(tried)
        switch await s.recs(token: token, tag: state.recsTag, fan: state.fanId) {
        case .ok(let a):
            switch a {
            case .fresh(let tag, let page): await port.replace(page.rows); await port.fans(page.fans); tried.recsTag = tag; tried.recsBuiltAt = page.builtAt; tried.recsStanding = nil
            case .same: tried.recsStanding = nil
            case .none: await port.replace([]); await port.fans([]); tried.recsTag = ""; tried.recsBuiltAt = 0; tried.recsStanding = SyncState.none
            }
            return .ok(tried)
        case .refused: return .refused
        case .unreachable: tried.recsStanding = SyncState.unreachable; return .ok(tried)
        }
    }

    /// Playlists (AC-27): the rows changed here since the last push go up, marks included, and what other devices changed comes back. The server keeps the last version it
    /// received, so a row sent in this sync is not overwritten by an older one read in it; a delete is the exception and always lands (data/Playlists.merge).
    private func playlists(_ s: any Server, _ token: String, _ state: SyncState, _ startedAt: Int64) async -> Answer<SyncState> {
        guard let port = lists else { return .ok(state) }
        let changed = await port.changedSince(afterMs: state.listPushedAt - 1000)
        let mine = changed.lists.filter { Wire.sendable($0) }, mineTracks = changed.tracks.filter { Wire.sendable($0) }
        var seq = state.listSeq
        var got: [Playlist] = [], gotTracks: [PlaylistTrack] = []
        var round = 0
        while true {
            if round >= Self.maxRounds { return .unreachable }
            switch await s.playlists(token: token, since: seq, lists: Array(mine.dropFirst(round * Wire.maxLists).prefix(Wire.maxLists)), tracks: Array(mineTracks.dropFirst(round * Wire.maxTracks).prefix(Wire.maxTracks))) {
            case .ok(let page):
                got += page.playlists; gotTracks += page.tracks; seq = page.seq; round += 1
                // shortcut: a fan with more rows than this cannot sync playlists on the phone (they are held in memory until the merge); merge page by page if anyone gets there.
                if got.count + gotTracks.count > Self.maxPulled { return .unreachable }
                if round * Wire.maxLists >= mine.count && round * Wire.maxTracks >= mineTracks.count && !page.more { break }
                continue
            case .refused: return .refused
            case .unreachable: return .unreachable
            }
            break
        }
        struct PT: Hashable { let list: String, track: Int64 }
        let sent = Set(mine.map(\.id)), sentTracks = Set(mineTracks.map { PT(list: $0.playlistId, track: $0.trackId) })
        await port.merge(lists: got.filter { $0.deleted || !sent.contains($0.id) }, tracks: gotTracks.filter { !sentTracks.contains(PT(list: $0.playlistId, track: $0.trackId)) }, startedAt: startedAt)
        var x = state; x.listSeq = seq; x.listPushedAt = startedAt
        return .ok(x)
    }

    /// The plays (AC-30), as the extension sends them: the last day's whenever one is newer than the newest sent, since the server keeps a play once. A play dated ahead of now is
    /// left out: the server refuses a body that holds one.
    private func plays(_ s: any Server, _ token: String, _ state: SyncState, _ startedAt: Int64) async -> Answer<SyncState> {
        guard let port = listens else { return .ok(state) }
        let rows = await port.since(afterMs: state.listensResent ? state.listenAt - Self.day : 0).filter { Wire.sendable($0, now: startedAt) }
        if state.listensResent && !rows.contains(where: { $0.at > state.listenAt }) { return .ok(state) }
        var i = 0
        while i < rows.count {
            switch await s.listens(token: token, rows: Array(rows[i..<min(i + Wire.maxMarks, rows.count)])) {
            case .ok: break
            case .refused: return .refused
            case .unreachable: return .unreachable
            }
            i += Wire.maxMarks
        }
        var x = state; x.listenAt = max(state.listenAt, rows.map(\.at).max() ?? 0); x.listensResent = true
        return .ok(x)
    }

    /// An outbox's rows, sent until the server took them, and only then dropped here. One the server would refuse stays here, unsent.
    private func send<T: Sendable>(_ port: (any Outbox<T>)?, _ state: SyncState, _ sound: (T) -> Bool, _ ask: ([T]) async -> Answer<Int64>) async -> Answer<SyncState> {
        guard let port else { return .ok(state) }
        let rows = await port.waiting().filter(sound)
        var i = 0
        while i < rows.count {
            let chunk = Array(rows[i..<min(i + Wire.maxMarks, rows.count)])
            switch await ask(chunk) {
            case .ok: await port.sent(chunk)
            case .refused: return .refused
            case .unreachable: return .unreachable
            }
            i += Wire.maxMarks
        }
        return .ok(state)
    }

    /// The admin screen's one line, the extension's words (src/sync/client.ts statusLine). `waiting`: marks made here since the last push. `online`: Net.away's flag, whose
    /// "No connection" says the connection, not the server, is the cause (the audit, 2026-12-14).
    public static func statusLine(_ state: SyncState?, waiting: Int, now: Int64, online: Bool = true) -> String {
        guard let state else { return "Not connected" }
        if state.error == SyncState.refused { return "Not connected. That token no longer works." }
        if state.error == SyncState.other { return "This token belongs to another Bandcamp account." }
        if state.error == SyncState.unreachable { return (waiting > 0 ? "\(waiting) change\(waiting == 1 ? "" : "s") waiting. " : "") + (online ? "Cannot reach the server" : "No connection") + "." }
        if state.negOther { return "This phone's Not for me list belongs to another Bandcamp account." }
        if state.syncedAt == 0 { return "First sync running" }
        let s = max(0, (now - state.syncedAt + 500) / 1000)
        return s < 60 ? "Synced just now" : s < 3_600 ? "Synced \((s + 30) / 60) min ago" : "Synced \((s + 1_800) / 3_600) h ago"
    }
}

protocol Refusable { var isRefused: Bool { get } }
extension Tasted: Refusable { var isRefused: Bool { self == .refused } }
extension Picked: Refusable { var isRefused: Bool { self == .refused } }
