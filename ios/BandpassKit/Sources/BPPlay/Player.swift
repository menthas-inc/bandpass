import Foundation
import Observation
import BPModel
import BPLogic

/// What the app fills in: everything the player needs of Bandcamp, the database and the sync, as closures.
public struct PlayerPorts {
    /// Resolver.url: a track's stream, asked fresh when `true`.
    public var resolve: @Sendable (TrackRef, Bool) async throws -> String
    /// Spec 036: what `resolve` served in place of a lead's pick, asked right after it, taken once; nil for a track chosen by hand.
    public var served: @Sendable (TrackRef) async -> (Picks.Served, String)?
    public var heard: @Sendable ([Heard]) async -> Void
    public var listen: @Sendable (Listen) async -> Void
    public var dropListens: @Sendable (_ before: Int64) async -> Void
    public var syncNow: @Sendable () async -> Void
    /// The queue saved under a row: the iPhone's is row 0, the Mac keeps one a tab (039).
    public var queue: @Sendable (Int) async -> QueueRow?
    public var putQueue: @Sendable (QueueRow) async -> Void
    public var dropQueue: @Sendable (Int) async -> Void
    public var now: @Sendable () -> Int64
    /// Whether the phone has a connection (the words of a wait differ).
    public var online: @Sendable () -> Bool
    /// Someone is logged in: a guest's track is recorded only then (037 AC-4).
    public var loggedIn: @Sendable () -> Bool
    /// UIApplication.beginBackgroundTask behind a closure; answers the end.
    public var beginBackgroundTask: () -> (() -> Void)
    public var session: any AudioSessionPort
    public init(resolve: @escaping @Sendable (TrackRef, Bool) async throws -> String, served: @escaping @Sendable (TrackRef) async -> (Picks.Served, String)? = { _ in nil },
                heard: @escaping @Sendable ([Heard]) async -> Void, listen: @escaping @Sendable (Listen) async -> Void, dropListens: @escaping @Sendable (Int64) async -> Void,
                syncNow: @escaping @Sendable () async -> Void, queue: @escaping @Sendable (Int) async -> QueueRow?, putQueue: @escaping @Sendable (QueueRow) async -> Void, dropQueue: @escaping @Sendable (Int) async -> Void = { _ in },
                now: @escaping @Sendable () -> Int64 = { Int64(Date().timeIntervalSince1970 * 1000) }, online: @escaping @Sendable () -> Bool = { true }, loggedIn: @escaping @Sendable () -> Bool = { true },
                beginBackgroundTask: @escaping () -> (() -> Void) = { {} }, session: any AudioSessionPort) {
        self.resolve = resolve; self.served = served; self.heard = heard; self.listen = listen; self.dropListens = dropListens; self.syncNow = syncNow
        self.queue = queue; self.putQueue = putQueue; self.dropQueue = dropQueue; self.now = now; self.online = online; self.loggedIn = loggedIn; self.beginBackgroundTask = beginBackgroundTask; self.session = session
    }
}

/// Our own queue of TrackRef is the truth; one engine (an AVQueuePlayer) holds only the current item and the next resolved one or two.
/// A stream is resolved when its turn comes near (3 tracks ahead in front, 10 in the background), one at a time through the pacer,
/// held in memory only, and asked again when older than ten minutes or refused.
@Observable public final class Player {
    /// Where the current track is: redrawn twice a second while it sounds, apart from everything else the screens read.
    @Observable public final class Progress {
        public internal(set) var seconds: Double = 0
        public internal(set) var duration: Double?
    }
    public static let slow = "Slow connection. Loading…"
    public static let noNetYet = "No connection. Still trying…"
    private static let loading: Set<String> = [slow, noNetYet]
    private static let keepMs: Int64 = 10 * 60_000
    private static let listensKeptMs: Int64 = 90 * 86_400_000
    private static let slowSeconds = 5.0
    private static let slowAgainSeconds = 15.0
    private static let engineHolds = 3

    private struct Entry { var uid: Int; var ref: TrackRef }
    private struct Resolution { var url: String; var at: Int64 }

    // What the screens read.
    public private(set) var index = 0
    public private(set) var source = ""
    /// The person's intent: play is pressed (the ring shows while `starting`), pause is not.
    public private(set) var wantsToPlay = false
    /// Sound is coming out.
    public private(set) var playing = false
    /// Play is wanted and no sound yet: resolving, buffering or stalled.
    public private(set) var starting = false
    /// What the player says that the screens draw: a failed or skipped track, a wait.
    public private(set) var note: String?
    public let progress = Progress()
    /// The row the queue is saved under: the iPhone's is always 0, the Mac's is its playing tab's (039).
    public private(set) var row = 0
    private var entries: [Entry] = []
    public var queue: [TrackRef] { entries.map(\.ref) }
    public var current: TrackRef? { entries.indices.contains(index) ? entries[index].ref : nil }

    // Inside.
    @ObservationIgnored private let ports: PlayerPorts
    @ObservationIgnored private let makeEngine: () -> any PlayerEngine
    @ObservationIgnored private let timers: any Timers
    @ObservationIgnored private var engine: any PlayerEngine
    @ObservationIgnored private var nextUid = 0
    @ObservationIgnored private var resolved: [Int: Resolution] = [:]
    @ObservationIgnored private var askFresh: Set<Int> = []
    @ObservationIgnored private var held: [Int] = []
    @ObservationIgnored private var pendingSeek: Double?
    @ObservationIgnored private var waiting = false
    @ObservationIgnored private var resumeAfterInterruption = false
    @ObservationIgnored private var retried: Set<String> = []
    @ObservationIgnored private var skipped = 0
    @ObservationIgnored private var heardFor: Int64 = -1
    @ObservationIgnored private var playedS = 0
    @ObservationIgnored private var durationS: Int?
    @ObservationIgnored private var inflight: (uid: Int, ticket: Int, task: Task<Void, Never>)?
    @ObservationIgnored private var ticket = 0
    @ObservationIgnored private var aheadHold = false
    @ObservationIgnored private var ahead = 3
    @ObservationIgnored private var inBackground = false
    @ObservationIgnored private var slowToken: TimerToken?
    @ObservationIgnored private var waitToken: TimerToken?
    @ObservationIgnored private var aheadToken: TimerToken?
    @ObservationIgnored private var ticker: TimerToken?
    @ObservationIgnored private var halves = 0
    @ObservationIgnored private var observers: [() -> Void] = []
    @ObservationIgnored private var outbox: Task<Void, Never>?
    @ObservationIgnored private var level: Float = 1
    /// 038: called when the person starts sound here (a press, the lock screen, the car, Siri); never by the system, a restore or a track ending.
    @ObservationIgnored public var onStart: (() -> Void)?
    /// A bare play from outside (the lock screen, the car, Siri) while this device is a remote: 038 AC-17 takes the music here instead. True when it did.
    @ObservationIgnored public var takeOver: (() -> Bool)?

    init(ports: PlayerPorts, makeEngine: @escaping () -> any PlayerEngine, timers: any Timers) {
        self.ports = ports; self.makeEngine = makeEngine; self.timers = timers
        engine = makeEngine()
        attach()
    }

    /// The real engine on the real clock.
    public convenience init(ports: PlayerPorts) { self.init(ports: ports, makeEngine: { AVEngine() }, timers: SystemTimers()) }

    private func attach() { engine.onEvent = { [weak self] e in self?.on(e) } }

    // MARK: Reading

    /// 0 to 1, the Mac's; it outlives a track and a media services reset. The iPhone never sets it.
    public var volume: Float {
        get { access(keyPath: \.volume); return level }
        set { withMutation(keyPath: \.volume) { level = min(max(newValue, 0), 1); engine.volume = level } }
    }

    /// Seconds into the current track, read when asked.
    public func position() -> Double { held.isEmpty ? (pendingSeek ?? 0) : engine.position }
    /// The current track's length, once the engine knows it.
    public func duration() -> Double? { held.isEmpty ? nil : engine.duration }
    /// Called after every change the lock screen or the car draws: the track, the sound, a seek.
    public func onChange(_ f: @escaping () -> Void) { observers.append(f) }
    private func notify() { observers.forEach { $0() } }
    private var currentUid: Int? { entries.indices.contains(index) ? entries[index].uid : nil }

    /// Waits for every resolve and write the player has begun; for tests.
    func idle() async {
        repeat {
            if let t = inflight?.task { await t.value }
            await outbox?.value
            await Task.yield()
        } while inflight != nil
    }

    /// Writes go one after another, in the order made.
    private func write(_ work: @escaping @Sendable () async -> Void) {
        let before = outbox
        outbox = Task { await before?.value; await work() }
    }

    // MARK: The queue under a row (039)

    /// The queue as it stands with its place, nil when empty.
    public var saved: SavedQueue? {
        entries.isEmpty ? nil : SavedQueue(source: source, items: queue, index: index, positionMs: Int64(position() * 1000))
    }

    /// Gives up the queue it has (saved with its place under the old row, the track's listen written as any leaving of a track is) and holds `q` paused at its place under the new
    /// row: nothing is asked of Bandcamp, no audio session is taken and `onStart` is not called.
    public func swap(to row: Int, _ q: SavedQueue?) {
        logListen(ended: false)
        save(positionMs: Int64(position() * 1000))
        self.row = row
        waiting = false; resumeAfterInterruption = false; waitToken?.cancel(); cancelInflight()
        wantsToPlay = false; note = nil; skipped = 0
        entries = q?.items.map(entry) ?? []
        index = entries.isEmpty ? 0 : min(max(q?.index ?? 0, 0), entries.count - 1)
        source = q?.source ?? ""
        resetTrack()
        pendingSeek = (q?.positionMs ?? 0) > 0 ? Double(q!.positionMs) / 1000 : nil
        progress.seconds = pendingSeek ?? 0
        settleState()
    }

    func readRow(_ r: Int) async -> SavedQueue? {
        await ports.queue(r).flatMap { SavedQueue.decode($0.state) }.flatMap { $0.items.isEmpty ? nil : $0 }
    }
    /// Behind the writes already made, so a late save cannot bring the row back.
    func dropRow(_ r: Int) { let drop = ports.dropQueue; write { await drop(r) } }

    // MARK: Presses

    /// The saved queue, back and paused at its place; nothing is asked of Bandcamp and the audio session is left alone until play.
    public func restore() async {
        guard let saved = await ports.queue(row), entries.isEmpty, let q = SavedQueue.decode(saved.state), !q.items.isEmpty else { return }
        guard entries.isEmpty else { return }
        entries = q.items.map(entry)
        index = min(max(q.index, 0), entries.count - 1)
        source = q.source
        pendingSeek = q.positionMs > 0 ? Double(q.positionMs) / 1000 : nil
        progress.seconds = pendingSeek ?? 0
        notify()
    }

    public func play(_ refs: [TrackRef], source: String, start: Int = 0) {
        guard !refs.isEmpty else { return }
        onStart?()
        logListen(ended: false)
        entries = refs.map(entry)
        index = min(max(start, 0), refs.count - 1)
        self.source = source
        begin()
    }

    /// What a move to another device takes along (038 AC-11): the seconds really played and whether it was heard.
    public struct Moved: Sendable, Equatable {
        public var playedS: Int, heard: Bool
        public init(playedS: Int, heard: Bool) { self.playedS = playedS; self.heard = heard }
    }

    /// What this device gives up with the track it plays: read once it is paused.
    public func carry() async -> Moved {
        guard let ref = current else { return Moved(playedS: 0, heard: false) }
        return Moved(playedS: playedS, heard: heardFor == ref.trackId)
    }

    /// Given up to another device: what it played goes with the track, so no listen row is written here (038 AC-11).
    public func handedOver() { playedS = 0; heardFor = -1 }

    /// 038 AC-15: a queue at its place, from another device or the last one known. `moved` (Switch here) puts the other's play in place of a new one: the seconds and the heard
    /// mark carried, so the track is not logged twice. `paused` moves music that was paused and leaves it so.
    public func start(_ q: SavedQueue, moved: Moved? = nil, paused: Bool = false) {
        guard !q.items.isEmpty else { return }
        onStart?()
        logListen(ended: false)
        entries = q.items.map(entry)
        index = min(max(q.index, 0), entries.count - 1)
        source = q.source
        if paused { waiting = false; waitToken?.cancel(); cancelInflight(); setWants(false); resetTrack(); settleState() } else { begin() }
        // After begin() has cleared them.
        pendingSeek = q.positionMs > 0 ? Double(q.positionMs) / 1000 : nil
        progress.seconds = pendingSeek ?? 0
        if let m = moved, let id = current?.trackId {
            playedS = m.playedS
            if m.heard { heardFor = id }
        }
        save(positionMs: q.positionMs)
        notify()
    }

    /// PLAY-21: a press inside an album: its tracks go after the playing item and the list it came from carries on.
    public func insertAlbum(_ refs: [TrackRef], source: String) {
        guard !refs.isEmpty else { return }
        guard !entries.isEmpty else { play(refs, source: source); return }
        let (queue, at) = Tracks.insertAlbum(self.queue, index, refs)
        onStart?()
        logListen(ended: false)
        var old = entries[...]
        entries = queue.map { r in
            if let e = old.first, e.ref == r { old = old.dropFirst(); return e }
            return entry(r)
        }
        index = at
        self.source = source
        begin()
    }

    /// A new queue or a new current track by a press: the person wants sound.
    private func begin() {
        waiting = false; resumeAfterInterruption = false; waitToken?.cancel(); skipped = 0
        cancelInflight()
        setWants(true)
        finishTransition(keepNote: false)
    }

    /// Adds go behind what was added before them (`queued`), after the playing item.
    public func playNext(_ refs: [TrackRef]) {
        let at = Tracks.queueAt(queue, index)
        insert(refs.map { var r = $0; r.queued = true; return r }, at: at)
    }
    public func append(_ refs: [TrackRef]) { insert(refs, at: entries.count) }
    public func insert(_ refs: [TrackRef], at: Int) {
        guard !refs.isEmpty else { return }
        let at = min(max(at, 0), entries.count)
        if entries.isEmpty { entries = refs.map(entry); index = 0; return afterEdit() }
        entries.insert(contentsOf: refs.map(entry), at: at)
        if at <= index { index += refs.count }
        afterEdit()
    }

    public func remove(at i: Int) {
        guard entries.indices.contains(i) else { return }
        if i != index {
            entries.remove(at: i)
            if i < index { index -= 1 }
            return afterEdit()
        }
        logListen(ended: false)
        entries.remove(at: i)
        if entries.isEmpty { index = 0; wantsToPlay = false; cancelInflight(); resetTrack(); return afterEdit() }
        if index >= entries.count { index = entries.count - 1; wantsToPlay = false }
        finishTransition(keepNote: false)
    }

    /// The playing track stays, with its place and its sound; what is before and after it goes.
    public func clear() {
        guard let uid = currentUid else { return }
        entries = entries.filter { $0.uid == uid }
        index = 0
        afterEdit()
    }

    public func move(from: Int, to: Int) {
        guard entries.indices.contains(from), entries.indices.contains(to), let uid = currentUid else { return }
        let e = entries.remove(at: from)
        entries.insert(e, at: to)
        index = entries.firstIndex { $0.uid == uid } ?? index
        afterEdit()
    }

    /// A press on a queue row: that track plays.
    public func jump(to i: Int) {
        guard entries.indices.contains(i) else { return }
        onStart?()
        setWants(true); waiting = false; resumeAfterInterruption = false
        transition(to: i, ended: false)
    }

    public func seek(to seconds: Double) {
        let s = max(0, seconds)
        if held.isEmpty { pendingSeek = s } else { engine.seek(s) }
        progress.seconds = s
        notify()
    }

    public func play() { if takeOver?() == true || entries.isEmpty { return }; onStart?(); resume() }

    private func resume() {
        guard !entries.isEmpty else { return }
        resumeAfterInterruption = false; waiting = false; waitToken?.cancel()
        if !wantsToPlay { note = nil }
        setWants(true)
        settleState()
    }

    public func pause() {
        resumeAfterInterruption = false; waiting = false; waitToken?.cancel()
        wantsToPlay = false
        settleState()
    }

    public func toggle() { if wantsToPlay { pause() } else { play() } }

    public func next() { if index + 1 < entries.count { transition(to: index + 1, ended: false) } }

    /// As Media3's: past three seconds it goes back to the start of the track, else to the track before.
    public func previous() {
        if position() > 3 || index == 0 { seek(to: 0) } else { transition(to: index - 1, ended: false) }
    }

    public func albumStep(_ delta: Int) {
        if let i = Tracks.albumStep(queue, index, delta) { transition(to: i, ended: false) }
    }

    /// Pressing Play after a failure loads the track again: asked fresh.
    public func retry() {
        guard let uid = currentUid else { return }
        onStart?()
        waiting = false; waitToken?.cancel(); resumeAfterInterruption = false; note = nil
        invalidate(uid)
        setWants(true)
        settleState()
    }

    // MARK: The system

    /// 3 ahead in front, 10 once the app goes to the background; each resolve there runs inside a background task.
    public func appMoved(toBackground: Bool) {
        inBackground = toBackground
        ahead = toBackground ? 10 : 3
        pump()
    }

    /// The network came or went (Net.online): a wait for it ends when it is back.
    public func networkChanged(online: Bool) {
        if online && waiting { resumeFromWait() }
    }

    /// A call pauses; it plays again only when the system says so, and only if the person has not touched it since.
    public func interruption(began: Bool, shouldResume: Bool) {
        if began {
            resumeAfterInterruption = wantsToPlay
            if wantsToPlay { wantsToPlay = false; settleState() }
        } else {
            let again = resumeAfterInterruption && shouldResume
            resumeAfterInterruption = false
            if again { resume() }
        }
    }

    /// Headphones unplugged: pause, and nothing starts again behind the person's back.
    public func routeLost() {
        resumeAfterInterruption = false
        if wantsToPlay { wantsToPlay = false; settleState() }
    }

    /// The system's audio services were reset: a new engine, the same place.
    public func mediaServicesReset() {
        let place = held.isEmpty ? pendingSeek : engine.position
        engine.onEvent = nil
        engine = makeEngine()
        engine.volume = level
        attach()
        held = []; playing = false
        pendingSeek = place
        if wantsToPlay { ports.session.activate() }
        settleState()
    }

    // MARK: The queue and the engine

    private func entry(_ ref: TrackRef) -> Entry { nextUid += 1; return Entry(uid: nextUid, ref: ref) }

    private func fresh(_ uid: Int) -> Resolution? {
        resolved[uid].flatMap { ports.now() - $0.at < Self.keepMs ? $0 : nil }
    }

    private func setWants(_ on: Bool) {
        wantsToPlay = on
        if on { ports.session.activate(); ensureTicker() }
    }

    private func cancelInflight() { inflight?.task.cancel(); inflight = nil }

    private func resetTrack() { heardFor = -1; playedS = 0; durationS = nil; progress.seconds = 0; progress.duration = nil }

    /// The queue changed under the playing item: the engine, the asks and the saved queue follow.
    private func afterEdit() {
        if let f = inflight, !entries.contains(where: { $0.uid == f.uid }) { cancelInflight() }
        settleState()
    }

    /// Every path that sets the current item ends here: the old play was logged, the new track starts from nothing.
    private func finishTransition(keepNote: Bool) {
        resetTrack()
        if !keepNote { note = nil }
        pendingSeek = nil
        save(positionMs: 0)
        settleState()
        rearmSlow()
    }

    private func transition(to i: Int, ended: Bool, keepNote: Bool = false) {
        logListen(ended: ended)
        index = i
        finishTransition(keepNote: keepNote)
    }

    /// The engine holds the current item if it is resolved, and the next ones that are, in order, at most three.
    private func reconcile() {
        var want: [EngineItem] = []
        var i = index
        while i < entries.count, want.count < Self.engineHolds {
            let e = entries[i]
            let holds = i == index && held.first == e.uid
            guard holds || fresh(e.uid) != nil, let r = resolved[e.uid], let url = URL(string: r.url) else { break }
            want.append(EngineItem(uid: e.uid, url: url, startAt: i == index && !holds ? (pendingSeek ?? 0) : 0))
            i += 1
        }
        let uids = want.map(\.uid)
        if uids != held {
            if want.first?.uid != held.first { playing = false }
            if let first = want.first, first.uid != held.first { pendingSeek = nil }
            engine.sync(want)
            held = uids
        }
        let keep = Set(entries.map(\.uid))
        resolved = resolved.filter { keep.contains($0.key) }
    }

    private func applyIntent() { if wantsToPlay && !held.isEmpty { engine.play() } else { engine.pause() } }

    private func settleState() {
        reconcile(); applyIntent(); pump(); updateStarting(); notify()
    }

    private func updateStarting() {
        let s = wantsToPlay && !playing && !entries.isEmpty && !waiting
        guard s != starting else { return }
        starting = s
        rearmSlow()
    }

    /// Waiting on the network for a while says so, and the line goes when sound comes back.
    private func rearmSlow() {
        slowToken?.cancel(); slowToken = nil
        if starting {
            slowToken = timers.after(Self.slowSeconds) { [weak self] in
                guard let self, self.starting else { return }
                self.note = self.ports.online() ? Self.slow : Self.noNetYet
                self.notify()
            }
        } else if let n = note, Self.loading.contains(n) { note = nil }
    }

    // MARK: Resolving

    /// One resolve at a time: the current track first, then the ones ahead, none while calls are held back.
    private func pump() {
        guard wantsToPlay, !waiting, entries.indices.contains(index) else { return }
        let cur = entries[index]
        let needsCurrent = held.first != cur.uid && fresh(cur.uid) == nil
        if let f = inflight {
            guard needsCurrent && f.uid != cur.uid else { return }
            cancelInflight()
        }
        if needsCurrent { return start(cur) }
        for i in (index + 1)..<max(index + 1, min(entries.count, index + ahead + 1)) {
            let e = entries[i]
            if fresh(e.uid) != nil { continue }
            if aheadHold { return }
            return start(e)
        }
    }

    private func start(_ e: Entry) {
        ticket += 1
        let mine = ticket, uid = e.uid, ref = e.ref
        let again = askFresh.remove(uid) != nil
        let resolve = ports.resolve, served = ports.served
        let begin: (() -> (() -> Void))? = inBackground ? ports.beginBackgroundTask : nil
        let task = Task { [weak self] in
            let end = begin?()
            let out: Result<String, Error>
            var took: (Picks.Served, String)?
            do { out = .success(try await resolve(ref, again)); if ref.pick != 0 { took = await served(ref) } } catch { out = .failure(error) }
            end?()
            self?.landed(uid, mine, out, took)
        }
        inflight = (uid, mine, task)
    }

    private func landed(_ uid: Int, _ mine: Int, _ out: Result<String, Error>, _ took: (Picks.Served, String)? = nil) {
        guard inflight?.ticket == mine else { return }
        inflight = nil
        guard let at = entries.firstIndex(where: { $0.uid == uid }) else { return pump() }
        switch out {
        case .success(let url):
            // 036: the entry is the track that was served from now on (its title, its heard mark, its listen row, the saved queue), and opening it again is that track.
            if let (s, title) = took { entries[at].ref = Picks.adopt(entries[at].ref, s, title: title); save(positionMs: Int64(position() * 1000)) }
            resolved[uid] = Resolution(url: url, at: ports.now())
            settleState()
        case .failure(let e):
            if e is CancellationError { return pump() }
            if at == index { fail([e]); return }
            // Ahead: tried again in a while, never in a burst.
            aheadHold = true
            aheadToken?.cancel()
            aheadToken = timers.after(Self.slowAgainSeconds) { [weak self] in self?.aheadHold = false; self?.pump() }
        }
    }

    private func invalidate(_ uid: Int) {
        resolved[uid] = nil; askFresh.insert(uid)
        if held.first == uid { held = []; engine.sync([]) }
        else if held.contains(uid) { held.removeAll { $0 == uid }; reconcile() }
    }

    // MARK: Failures (PlayRules.onError)

    private func fail(_ causes: [Error]) {
        guard let ref = current, let uid = currentUid else { return }
        switch PlayRules.onError(causes, retried: retried.contains(ref.uri), skipped: skipped) {
        case .retry:
            retried.insert(ref.uri); invalidate(uid); settleState()
        case .hold:
            let p = causes.compactMap { $0 as? CallsPaused }.first
            hold(uid)
            let until = p?.until ?? 0
            note = until > 0 ? statusText(.paused(until: until, why: p!.why), "") : "Paused by Bandcamp's limit"
            if until > 0 { again(after: until - ports.now()) }
            settleState()
        case .wait:
            hold(uid)
            let up = ports.online()
            note = up ? "The connection is too slow. Trying again shortly" : "No connection. Plays again when it's back"
            if up { again(after: Int64(Self.slowAgainSeconds * 1000)) }
            settleState()
        case .stop:
            skipped = 0; invalidate(uid); wantsToPlay = false
            note = "Couldn't play these tracks"
            settleState()
        case .skip:
            skipped += 1
            invalidate(uid)
            let text = "Couldn't play this track"
            if index + 1 < entries.count { transition(to: index + 1, ended: false, keepNote: true); note = text; rearmSlow() }
            else { wantsToPlay = false; note = text; settleState() }
        }
    }

    /// Stays on this track, paused, waiting for the network, the end of a pause or a later try.
    private func hold(_ uid: Int) {
        invalidate(uid)
        waiting = true; wantsToPlay = false
    }

    private func again(after ms: Int64) {
        let uid = currentUid
        waitToken?.cancel()
        waitToken = timers.after(Double(max(ms, 0)) / 1000) { [weak self] in
            guard let self, self.waiting, self.currentUid == uid else { return }
            self.resumeFromWait()
        }
    }

    private func resumeFromWait() {
        waiting = false; waitToken?.cancel(); note = nil
        setWants(true)
        settleState()
    }

    // MARK: What the engine tells

    private func on(_ e: EngineEvent) {
        switch e {
        case .playing(let sound):
            playing = sound
            if sound { onSound() } else { save(positionMs: Int64(position() * 1000)) }
            updateStarting(); notify()
        case .advanced(let uid):
            guard let at = entries.firstIndex(where: { $0.uid == uid }) else { held = []; engine.sync([]); settleState(); return }
            held = Array(held.drop { $0 != uid })
            transition(to: at, ended: true)
        case .finished:
            logListen(ended: true)
            held = []; playing = false
            if index + 1 < entries.count { transition(to: index + 1, ended: true) }
            else { wantsToPlay = false; resetTrack(); pendingSeek = nil; settleState() }
        case .failed(let uid, let causes):
            if uid == currentUid { fail(causes) }
            else if held.contains(uid) { resolved[uid] = nil; askFresh.insert(uid); settleState() }
        }
    }

    /// Sound started: the failures in a row are over.
    private func onSound() {
        skipped = 0; waiting = false
    }

    // MARK: Time really played

    private func ensureTicker() {
        guard ticker == nil else { return }
        ticker = timers.after(0.5) { [weak self] in self?.tick() }
    }

    private func tick() {
        ticker = nil
        halves += 1
        if playing { progress.seconds = position() }
        if let d = engine.duration, d.isFinite, progress.duration != d { progress.duration = d; notify() }
        if halves % 2 == 0 { second() }
        if wantsToPlay || playing { ensureTicker() }
    }

    /// 037 AC-4: what a guest queued is written nowhere while nobody is logged in; a fan's own queue is, a lapse in the middle included.
    func kept(_ ref: TrackRef) -> Bool { !ref.guest || ports.loggedIn() }

    /// Heard at three seconds of sound, the same count the play is logged with: a seek is not a listen.
    private func second() {
        guard let ref = current else { return }
        if let d = engine.duration, d.isFinite, d >= 0 { durationS = Int(d) }
        // A next item that went stale while waiting is dropped and asked again before its turn.
        if held.dropFirst().contains(where: { fresh($0) == nil }) { settleState() }
        guard playing else { return }
        playedS += 1
        guard kept(ref), heardFor != ref.trackId, PlayRules.heard(Int64(playedS) * 1_000) else { return }
        heardFor = ref.trackId
        let at = ports.now(), keys = PlayRules.heardKeys(ref), heard = ports.heard, sync = ports.syncNow
        write { await heard(keys.map { Heard(key: $0, at: at) }); await sync() }
    }

    /// The play of the current track, written once when it is over. Ids and numbers only.
    private func logListen(ended: Bool) {
        guard let ref = current else { return }
        guard kept(ref), let row = PlayRules.listen(ref, heard: heardFor == ref.trackId, seconds: playedS, ended: ended, at: ports.now(), duration: durationS) else { return }
        heardFor = -1; playedS = 0; durationS = nil
        let listen = ports.listen, drop = ports.dropListens, sync = ports.syncNow
        write { await listen(row); await drop(row.at - Self.listensKeptMs); await sync() }
    }

    private func save(positionMs: Int64) {
        guard !entries.isEmpty else { return }
        let q = SavedQueue(source: source, items: queue, index: index, positionMs: positionMs), put = ports.putQueue
        let row = row
        write { await put(QueueRow(id: row, state: q.encode())) }
    }
}
