import Foundation
import Observation
import BPModel

/// Spec 038: this device's place among its fan's devices, and the one held connection that tells it. As the player it posts what it plays and does the presses it is sent;
/// as a remote it shows the player's state through `remote` and sends the presses. Every wait runs on the clock it is given, so a test never waits.
@MainActor @Observable public final class RemoteLink {
    public enum Why: Equatable, Sendable { case answering, over }
    public enum Role: Equatable, Sendable { case none, player, remote(String), quiet(String, Why) }
    /// The strip's words (AC-20): what is said, the device's name in it, and the one button.
    public struct Words: Equatable, Sendable { public var words: String, device: String, button: String, quiet = false }

    public var connected: Bool { transport != nil }
    public private(set) var role = Role.none
    /// Switch here is under way: the button's ring.
    public private(set) var moving = false
    /// False from the connection until the first answer (two seconds at most): a start waits for it (AC-5).
    public private(set) var settled = true
    public let remote: RemotePlayer
    /// The app's snack line.
    public var say: (String) -> Void = { _ in }

    private struct Answer { var id: String, no: Bool, moved: Player.Moved? }
    private static let lateMs = 5_000.0, maxTracks = 5_000

    @ObservationIgnored private let player: Player
    @ObservationIgnored private let timers: any Timers
    @ObservationIgnored private let mono: () -> Double
    @ObservationIgnored private var transport: (any RemoteTransport)?
    @ObservationIgnored private var task: Task<Void, Never>?
    @ObservationIgnored private var sending: Task<Void, Never>?
    @ObservationIgnored private var epoch = 0
    /// The smallest (this clock - the server's) seen on this connection: a press far above it is late (AC-8).
    @ObservationIgnored private var skew: Double?
    @ObservationIgnored private var seen: [String] = []
    @ObservationIgnored private var v = 1
    @ObservationIgnored private var lastQueue: [TrackRef] = []
    @ObservationIgnored private var needQueue = true
    /// When the person started sound here (this clock), until the server has it. Past ten seconds it is no claim any more: another device's start may be the later one (AC-2).
    @ObservationIgnored private var claimAt: Double?
    private var claiming: Bool { claimAt.map { mono() - $0 < 10 } ?? false }
    /// The server's clock at this device's last claim and at its last loss: what was said before them may still arrive, on the other connection.
    @ObservationIgnored private var claimedAt: Int64 = 0
    @ObservationIgnored private var lostAt: Int64 = 0
    @ObservationIgnored private var dirty = false
    @ObservationIgnored private var scheduled = false
    @ObservationIgnored private var flushing = false
    @ObservationIgnored private var answers: [Answer] = []
    @ObservationIgnored private var watched = false
    @ObservationIgnored private var beat: TimerToken?
    @ObservationIgnored private var gone: TimerToken?
    @ObservationIgnored private var fresh: TimerToken?
    @ObservationIgnored private var settling: TimerToken?
    /// Ends the wait before the next try of a connection that got nothing: an answered post says the server is there again.
    @ObservationIgnored private var reopen: (() -> Void)?
    @ObservationIgnored private var yielding: (token: TimerToken, was: Bool)?
    @ObservationIgnored private var waiters: [String: CheckedContinuation<RemoteState?, Never>] = [:]

    public init(player: Player, timers: any Timers, mono: @escaping () -> Double) {
        self.player = player; self.timers = timers; self.mono = mono
        remote = RemotePlayer(timers: timers, mono: mono)
        remote.out = { [weak self] id, d in self?.send(id, d) }
        remote.say = { [weak self] in self?.say($0) }
        remote.takeOver = { [weak self] in Task { await self?.takeHere(play: true) } }
        player.onChange { [weak self] in self?.changed() }
        // Only a start by the person claims, and only from a device that is not the player already.
        player.takeOver = { [weak self] in
            guard let self else { return false }
            switch role { case .remote, .quiet: Task { await takeHere(play: true) }; return true; case .none, .player: return false }
        }
        // Its own at once, whatever the server says later: what sounds here is what this device draws (AC-26).
        // With no connection yet (a start in the car, the app behind) the role is what the app connects on, and the claim goes out then.
        player.onStart = { [weak self] in if let self, role != .player { claimAt = mono(); become(.player); remote.reset() } }
    }

    /// The app's: the real clock and timers, the monotonic one in seconds.
    public convenience init(player: Player) {
        let c = ContinuousClock(), t0 = c.now
        self.init(player: player, timers: SystemTimers(), mono: { let d = t0.duration(to: c.now); return Double(d.components.seconds) + Double(d.components.attoseconds) / 1e18 })
    }

    /// What a screen reader is told when the role changes (AC-22): whether it plays is not known in the moment of a loss, so it is not said.
    public var spoken: String? { switch role { case .remote(let n): "Now controlling \(n)"; case .quiet: strip(sounding: false)?.words; case .none, .player: nil } }

    public func strip(sounding: Bool) -> Words? {
        switch role {
        case .remote(let n): Words(words: "\(sounding ? "Playing" : "Paused") on \(n)", device: n, button: "Switch here")
        case .quiet(let n, .answering): Words(words: "\(n) isn't answering", device: n, button: "Carry on here", quiet: true)
        case .quiet(let n, .over): Words(words: "Was playing on \(n)", device: n, button: "Carry on here", quiet: true)
        case .none, .player: nil
        }
    }

    // MARK: The connection

    public func connect(_ t: any RemoteTransport) {
        let started = player.wantsToPlay ? claimAt : nil
        disconnect()
        if let started { claimAt = started; role = .player }
        transport = t; settled = false
        settling = timers.after(2) { [weak self] in self?.settled = true }
        let mine = epoch
        task = Task { [weak self] in await self?.run(t, mine) }
    }

    /// Off, or out of reach for good: the player says it is closing (AC-3), a remote gets its own queue back (AC-19).
    public func disconnect() {
        epoch += 1; task?.cancel(); task = nil
        for t in [beat, gone, fresh, settling] { t?.cancel() }
        beat = nil; gone = nil; fresh = nil; settling = nil; reopen = nil
        if role == .player, let t = transport { var p = RemotePost(); p.end = true; Task { _ = await t.post(p) } }
        transport = nil; role = .none; settled = true; moving = false
        claimAt = nil; claimedAt = 0; lostAt = 0; dirty = false; answers = []; watched = false; yielding?.token.cancel(); yielding = nil; needQueue = true; seen = []
        for c in waiters.values { c.resume(returning: nil) }
        waiters = [:]
        remote.reset()
    }

    /// Opens the stream, reads it, and opens it again: at once after a long one, else after 1, 2, 4 seconds up to 30 (impl-spec, the wire).
    private func run(_ t: any RemoteTransport, _ mine: Int) async {
        var wait = 1.0
        while !Task.isCancelled, epoch == mine {
            skew = nil; needQueue = true
            let opened = mono()
            var got = false
            for await e in t.live() {
                if epoch != mine { return }
                got = true; handle(e)
            }
            if epoch != mine { return }
            needQueue = true
            if case .remote(let n) = role, gone == nil { gone = timers.after(15) { [weak self] in self?.gone = nil; self?.become(.quiet(n, .answering)); self?.remote.live = false } }
            // One that ends at once each time (two devices restored from one backup share an id) is opened less and less.
            if got && mono() - opened > 10 { wait = 1; continue }
            await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
                var waiting = true
                let go = { if waiting { waiting = false; c.resume() } }
                timers.after(wait, go)
                reopen = got ? nil : go
            }
            if epoch == mine { reopen = nil }
            wait = min(wait * 2, 30)
        }
    }

    // MARK: What the server says

    private func handle(_ e: RemoteEvent) {
        let diff = mono() * 1000 - Double(e.now)
        skew = min(skew ?? diff, diff)
        settling?.cancel(); settled = true; gone?.cancel(); gone = nil
        switch e.body {
        case .state(let s): state(s, e.now)
        case .press(let id, let from, let d): pressed(id, from, d, late: diff - (skew ?? diff) > Self.lateMs)
        case .watched(let on): watched = on; if on { dirty = true; kick() }; rearm()
        case .lost(let to): if e.now >= claimedAt { lostAt = e.now; lost(to) }
        case .beat: break
        }
    }

    private func state(_ s: RemoteState, _ now: Int64) {
        fresh?.cancel(); fresh = nil
        if s.you { become(.player); remote.reset(); needQueue = true; dirty = true; kick(); return }
        // The person has just started sound here: the server has yet to read that, and says who it was before.
        if claiming { needQueue = true; dirty = true; kick(); return }
        if let name = s.player {
            guard now > claimedAt else { return }
            // Silent already when this device came: it was no remote of it, so there is no offer (AC-18). The queue comes once and is kept for when it answers.
            if s.quiet, role == .none { remote.apply(s); return }
            stop(for: name)
            become(s.quiet ? .quiet(name, .answering) : .remote(name))
            remote.apply(s)
            if let did = s.did { waiters.removeValue(forKey: did)?.resume(returning: s) }
            return
        }
        // A deploy forgot a paused player, and a paused post alone takes no role.
        if s.fresh, role == .player, !player.wantsToPlay { claimAt = mono(); needQueue = true; dirty = true; kick(); return }
        switch role {
        case .remote(let n) where s.fresh:
            // A deploy: what is shown stays a little, as the player reconnects and posts again.
            fresh = timers.after(15) { [weak self] in self?.fresh = nil; self?.become(.quiet(n, .over)); self?.remote.live = false }
        case .remote(let n), .quiet(let n, _):
            become(.quiet(s.was ?? n, .over)); remote.live = false
        case .player, .none:
            become(.none)
            if player.playing || player.wantsToPlay { needQueue = true; dirty = true; kick() }
        }
    }

    private func become(_ r: Role) { role = r; rearm() }

    /// While a remote watches, the player posts every ten seconds, so the server knows it is there (impl-spec, is the player there).
    private func rearm() {
        beat?.cancel(); beat = nil
        guard watched, role == .player else { return }
        beat = timers.after(10) { [weak self] in self?.dirty = true; self?.kick(); self?.rearm() }
    }

    /// Another device has the music: this one is paused, a call's later resume included.
    private func stop(for name: String) {
        let was = player.playing || player.wantsToPlay
        if was || role == .player || role == .none { player.pause() }
        if was { say("Paused · now playing on \(name)") }
    }

    private func lost(_ to: String) {
        if let y = yielding { y.token.cancel(); yielding = nil; player.handedOver() }      // what it played went along: no listen row here (AC-11)
        else { stop(for: to) }
        become(.remote(to)); remote.reset()
    }

    // MARK: The presses it is sent (the player)

    private func pressed(_ id: String, _ from: String, _ d: RemoteDo, late: Bool) {
        guard !seen.contains(id) else { return }
        seen.append(id); if seen.count > 50 { seen.removeFirst() }
        guard !late else { return }
        var no = false
        func edit(_ v: Int, _ f: () -> Void) { if v == currentV() { f() } else { no = true } }
        switch d {
        case .play: player.play(); say("Playing from \(from)")
        case .pause: player.pause(); say("Paused from \(from)")
        case .next: player.next()
        case .previous: player.previous()
        case .retry: player.retry()
        case .albumStep(let by): player.albumStep(by)
        case .seek(let ms): player.seek(to: Double(ms) / 1000)
        case .jump(let v, let at): edit(v) { player.jump(to: at) }
        case .remove(let v, let at): edit(v) { player.remove(at: at) }
        case .move(let v, let from, let to): edit(v) { player.move(from: from, to: to) }
        case .clear(let v): edit(v) { player.clear() }
        case .start(let q): player.start(q); say("Playing from \(from)")
        // The list it goes into is the player's own, and so is that list's line.
        case .album(let refs, let source): player.insertAlbum(refs, source: player.queue.isEmpty ? source : player.source); say("Playing from \(from)")
        case .add(let refs, let next): if next { player.add(refs) } else { player.append(refs) }
        case .yield:
            let was = player.wantsToPlay
            player.pause()
            Task { [weak self] in
                guard let self else { return }
                let moved = await player.carry()
                answers.append(Answer(id: id, no: false, moved: moved))
                // Nobody claimed in five seconds: nothing moved, and what played plays on (AC-15).
                yielding = (timers.after(5) { [weak self] in self?.yielding = nil; if was { self?.player.play() } }, was)
                kick()
            }
            return
        }
        answers.append(Answer(id: id, no: no, moved: nil)); kick()
    }

    // MARK: What it posts (the player)

    private func changed() { if transport != nil { dirty = true; kick() } }

    /// Changes in one turn of the run loop are one post.
    private func kick() {
        guard !scheduled else { return }
        scheduled = true
        Task { [weak self] in await self?.flush() }
    }

    /// One post in flight at a time, in order; what is posted is the state as it is when its turn comes, so the newest wins.
    private func flush() async {
        scheduled = false
        guard !flushing else { return }
        flushing = true; defer { flushing = false }
        let mine = epoch
        while let t = transport {
            let p: RemotePost?
            if !answers.isEmpty { dirty = false; p = build(answers.removeFirst()) } else if dirty { dirty = false; p = build(nil) } else { break }
            guard let p else { continue }
            let r = await t.post(p)
            guard epoch == mine else { dirty = true; kick(); return }
            reply(r, p)
        }
    }

    private func currentV() -> Int {
        let q = player.queue
        if q != lastQueue { v += 1; lastQueue = q; needQueue = true }
        return v
    }

    private func build(_ a: Answer?) -> RemotePost? {
        var p = RemotePost()
        let q = player.queue
        if q.isEmpty { guard role == .player else { return nil }; p.end = true; return p }
        // shortcut: past 5,000 tracks the server would refuse the queue; such a device is not offered to its others, page the queue if anyone has one.
        guard q.count <= Self.maxTracks else { return nil }
        p.v = currentV()
        p.sounding = player.playing && player.wantsToPlay; p.starting = player.starting
        // A device that is not the player and not sounding says nothing (the server would refuse it, and a remote's paused queue is its own).
        guard a != nil || claiming || role == .player || p.sounding || p.starting else { return nil }
        p.claim = claiming
        p.index = player.index; p.positionMs = Int(player.position() * 1000); p.durationMs = Int((player.duration() ?? 0) * 1000); p.note = player.note ?? ""
        if needQueue || p.claim { p.queue = q; p.source = player.source }
        if let a { p.did = a.id; p.no = a.no; p.plays = a.moved?.plays ?? 0; p.playedS = a.moved?.playedS ?? 0; p.heard = a.moved?.heard ?? false }
        return p
    }

    private func reply(_ r: RemoteReply, _ p: RemotePost) {
        if case .failed = r {} else { reopen?() }
        switch r {
        case .ok(let now):
            if p.claim { claimAt = nil; claimedAt = now } else if now < lostAt { return }
            if p.end { become(.none); return }
            // A queue that changed while this one was on its way is still to be sent.
            if p.queue != nil, p.v == v { needQueue = false }
            if p.claim || p.sounding || role == .player { become(.player) }
        case .conflict(let who):
            claimAt = nil
            let name = who ?? "another device"
            stop(for: name)
            // The server sends the player's state with this, and the stream may have brought it first.
            if case .remote = role { return }
            become(.remote(name)); remote.reset()
        case .failed:
            if claiming { timers.after(2) { [weak self] in self?.dirty = true; self?.kick() } }
        }
    }

    // MARK: The presses it sends (a remote)

    /// Presses go one after another, in the order pressed: a jump after a remove must not overtake it.
    private func send(_ id: String, _ d: RemoteDo) {
        guard let t = transport else { remote.refused(id); return }
        let before = sending
        sending = Task { [weak self] in
            await before?.value
            // Given up on while it waited behind another: it must not be done after all (AC-8).
            guard self?.remote.waits(id) ?? false else { return }
            if case .ok = await t.press(id: id, d) { return }
            guard let self else { return }
            remote.refused(id); waiters.removeValue(forKey: id)?.resume(returning: nil)
        }
    }

    /// Switch here (a remote) and Carry on here (the player went quiet): the queue this device holds starts here at the place, and this device claims before the track has loaded (AC-15, AC-17).
    /// `play`: a Play pressed on this device's own controls plays, where Switch here leaves paused music paused (AC-12).
    public func takeHere(play: Bool = false) async {
        switch role {
        case .remote(let name):
            guard !moving, !remote.queue.isEmpty else { return }
            moving = true; defer { moving = false }
            let was = remote.wantsToPlay
            let id = remote.ask(.yield, quiet: true)
            let answered: RemoteState? = await withCheckedContinuation { c in
                waiters[id] = c
                timers.after(5) { [weak self] in self?.waiters.removeValue(forKey: id)?.resume(returning: nil) }
            }
            guard let a = answered, !a.no, !remote.queue.isEmpty else { say("Couldn't move the music here. It's still on \(name)."); return }
            player.start(SavedQueue(source: remote.source, items: remote.queue, index: a.index, positionMs: Int64(a.positionMs)), moved: Player.Moved(plays: a.plays, playedS: a.playedS, heard: a.heard), paused: !was && !play)
        case .quiet:
            guard !remote.queue.isEmpty else { return }
            player.start(SavedQueue(source: remote.source, items: remote.queue, index: remote.index, positionMs: Int64(remote.progress.seconds * 1000)), moved: nil, paused: false)
        case .none, .player: return
        }
    }
}
