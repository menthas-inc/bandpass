import Foundation
import Testing
import BPModel
import BPLogic
@testable import BPPlay

/// A log both the test and the @Sendable closures it hands over can use.
nonisolated final class Log<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var items: [T] = []
    func add(_ x: T) { lock.lock(); items.append(x); lock.unlock() }
    var all: [T] { lock.lock(); defer { lock.unlock() }; return items }
    var count: Int { all.count }
}

/// A single value read and written from anywhere.
nonisolated final class Box<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var v: T
    init(_ v: T) { self.v = v }
    var value: T { get { lock.lock(); defer { lock.unlock() }; return v } set { lock.lock(); v = newValue; lock.unlock() } }
}

/// Holds a call until the test lets it go; a cancelled waiter goes too, answering as cancelled.
actor Gate {
    private var open = false
    private var waiters: [UUID: CheckedContinuation<Bool, Never>] = [:]
    /// True when let through, false when cancelled.
    func wait() async -> Bool {
        if open { return true }
        let id = UUID()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
                if open { c.resume(returning: true) } else if Task.isCancelled { c.resume(returning: false) } else { waiters[id] = c }
            }
        } onCancel: { Task { await self.cancel(id) } }
    }
    private func cancel(_ id: UUID) { waiters.removeValue(forKey: id)?.resume(returning: false) }
    func release() { open = true; let w = waiters; waiters = [:]; w.values.forEach { $0.resume(returning: true) } }
    var waiting: Int { waiters.count }
}

/// Lets queued work run: a few turns of the executor.
nonisolated func settle(_ turns: Int = 30) async { for _ in 0..<turns { await Task.yield() } }

/// Polls what a test can observe, with a bound, never a fixed wait.
@MainActor func until(_ what: String = "", timeout: Double = 5, _ cond: () -> Bool) async -> Bool {
    let end = Date().addingTimeInterval(timeout)
    while Date() < end { if cond() { return true }; try? await Task.sleep(for: .milliseconds(10)) }
    return cond()
}

nonisolated struct IOFailure: Error {}

nonisolated func release(_ id: Int64 = 3, type: String = "a", limit: Int = 0, tracks: [Int64] = [5]) -> Release {
    Release(key: "\(type)\(id)", type: type, id: id, albumId: 0, bandId: 7, title: "Album", artist: "Band", label: "", artId: 9, bandImageId: 0, releaseDate: 0,
            tracks: tracks.map { ReleaseTrack(id: $0, title: "t\($0)", duration: 60, num: 1, streamable: true) }, featuredTrackId: tracks.first ?? 0, streamingLimit: limit, price: nil, currency: nil, purchasable: true, preorder: false)
}

nonisolated func ref(_ track: Int64, release: Int64 = 100, type: String = "a", title: String? = nil) -> TrackRef {
    TrackRef(bandId: 7, type: type, tralbumId: release, trackId: track, title: title ?? "Song \(track)", artist: "Artist", artId: 55, album: "Album \(release)")
}

// MARK: - The fakes the player runs on

final class FakeTimers: Timers {
    private struct Job { var due: Double; var id: Int; var f: () -> Void }
    private var jobs: [Job] = []
    private var nextId = 0
    private(set) var now = 0.0
    /// The wall clock the ports read, in ms, moving with this one.
    let clock: Box<Int64>
    init(startMs: Int64 = 1_000_000) { clock = Box(startMs) }
    func after(_ seconds: Double, _ body: @escaping () -> Void) -> TimerToken {
        nextId += 1; let id = nextId
        jobs.append(Job(due: now + seconds, id: id, f: body))
        return TimerToken { [weak self] in self?.jobs.removeAll { $0.id == id } }
    }
    var pending: Int { jobs.count }
    /// Runs what falls due, in order, including what that schedules.
    func advance(_ seconds: Double) {
        let target = now + seconds, base = clock.value, start = now
        while let next = jobs.filter({ $0.due <= target }).min(by: { ($0.due, $0.id) < ($1.due, $1.id) }) {
            jobs.removeAll { $0.id == next.id }
            now = next.due; clock.value = base + Int64((now - start) * 1000)
            next.f()
        }
        now = target; clock.value = base + Int64(seconds * 1000)
    }
}

final class FakeSession: AudioSessionPort {
    var activations = 0
    func activate() { activations += 1 }
}

final class FakeEngine: PlayerEngine {
    var onEvent: ((EngineEvent) -> Void)?
    var items: [EngineItem] = []
    var playRequested = false
    var syncs: [[EngineItem]] = []
    var seeks: [Double] = []
    var position = 0.0
    var duration: Double? = 180
    func sync(_ items: [EngineItem]) { self.items = items; syncs.append(items) }
    func play() { playRequested = true }
    func pause() { playRequested = false }
    func seek(_ seconds: Double) { seeks.append(seconds); position = seconds }
    /// Every stream the engine was ever given, by the track it names (the last path part).
    var everLoaded: [Int64] { syncs.flatMap { $0 }.compactMap { Int64($0.url.lastPathComponent) } }
    var loaded: [Int64] { items.compactMap { Int64($0.url.lastPathComponent) } }
    // What the real engine would tell.
    func sound(_ on: Bool) { onEvent?(.playing(on)) }
    /// The current item ends; the next, if held, starts by itself.
    func end() {
        guard let first = items.first else { return }
        items.removeFirst()
        if let next = items.first { onEvent?(.advanced(next.uid)) } else { onEvent?(.finished(first.uid)) }
    }
    func fail(_ causes: [Error]) { if let f = items.first { onEvent?(.failed(f.uid, causes)) } }
}

/// A player on fakes, and the logs of what it wrote.
@MainActor final class Rig {
    let timers = FakeTimers()
    let session = FakeSession()
    var engine = FakeEngine()
    var engines = 0
    let asked = Log<String>()           // "track" or "track!" when asked fresh
    let askedTracks = Log<Int64>()
    let listens = Log<Listen>(), heard = Log<[Heard]>(), plays = Log<Plays>(), queues = Log<QueueRow>(), drops = Log<Int64>()
    let synced = Box(0), backgroundBegun = Box(0), backgroundEnded = Box(0)
    let online = Box(true), loggedIn = Box(true)
    let inflight = Box(0), peak = Box(0)
    let gates = Box<[Int64: Gate]>([:])
    let failures = Box<[Int64: Error]>([:])
    let savedQueue = Box<QueueRow?>(nil)
    let playCounts = Box<[Int64: Int]>([:])
    let version = Box(0)
    /// 036: what the resolver served in place of a lead's pick, by the lead's track: the track and its title.
    let serve = Box<[Int64: (Picks.Served, String)]>([:])
    var player: Player!

    init(restoring: QueueRow? = nil) {
        savedQueue.value = restoring
        let clock = timers.clock
        let ports = PlayerPorts(
            resolve: { [asked, askedTracks, gates, failures, inflight, peak, version, serve] ref, fresh in
                asked.add("\(ref.trackId)\(fresh ? "!" : "")"); askedTracks.add(ref.trackId)
                inflight.value += 1; peak.value = max(peak.value, inflight.value)
                defer { inflight.value -= 1 }
                if let g = gates.value[ref.trackId] { _ = await g.wait() } else { await Task.yield() }
                if let e = failures.value[ref.trackId] { throw e }
                version.value += 1
                return "https://t4.bcbits.com/stream/\(version.value)/\(ref.pick != 0 ? serve.value[ref.trackId]?.0.id ?? ref.trackId : ref.trackId)"
            },
            served: { [serve] ref in ref.pick != 0 ? serve.value[ref.trackId] : nil },
            plays: { [playCounts] id in playCounts.value[id] ?? 0 },
            putPlays: { [plays, playCounts] p in plays.add(p); playCounts.value[p.trackId] = p.count },
            heard: { [heard] in heard.add($0) },
            listen: { [listens] in listens.add($0) },
            dropListens: { [drops] in drops.add($0) },
            syncNow: { [synced] in synced.value += 1 },
            queue: { [savedQueue] in savedQueue.value },
            putQueue: { [queues, savedQueue] in queues.add($0); savedQueue.value = $0 },
            now: { clock.value },
            online: { [online] in online.value }, loggedIn: { [loggedIn] in loggedIn.value },
            beginBackgroundTask: { [backgroundBegun, backgroundEnded] in backgroundBegun.value += 1; return { backgroundEnded.value += 1 } },
            session: session)
        player = Player(ports: ports, makeEngine: { [unowned self] in self.engines += 1; return self.engines == 1 ? self.engine : self.makeNext() }, timers: timers)
    }
    private func makeNext() -> FakeEngine { engine = FakeEngine(); return engine }

    /// Plays these and lets the first resolve land.
    func start(_ refs: [TrackRef], source: String = "Playing from your feed", at: Int = 0) async {
        player.play(refs, source: source, start: at)
        await player.idle()
    }
    func idle() async { await player.idle(); await settle(); await player.idle() }
    func sounding() { engine.sound(true) }
}

/// Waits, bounded, until a resolve is held at this gate.
nonisolated func blocked(_ g: Gate) async {
    for _ in 0..<5000 { if await g.waiting > 0 { return }; try? await Task.sleep(for: .milliseconds(1)) }
}
