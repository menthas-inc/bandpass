import Foundation
import Observation
import BPModel

/// Spec 038: the player of another device, with the face of this one's (`PlayerControls`): what the server last said, and every press sent to the wire.
/// It resolves and loads nothing (AC-14); the queue it shows is the other's, and the device's own is untouched (AC-19).
@MainActor @Observable public final class RemotePlayer: PlayerControls {
    public private(set) var index = 0
    public private(set) var queue: [TrackRef] = []
    public private(set) var note: String?
    public let progress = Player.Progress()
    public private(set) var name = ""
    private var sounding = false
    /// The line the player says its queue came from; it moves with the music (AC-15).
    public private(set) var source = ""
    private var reported = false
    /// A start or a step is out and not yet answered: its ring (AC-8).
    private var waiting = false

    /// The same line as a remote draws it (AC-20); nothing when this is no remote.
    public var line: String { name.isEmpty ? "" : source.isEmpty ? "Playing on \(name)" : "\(source) · on \(name)" }
    public var wantsToPlay: Bool { live && (sounding || reported) }
    public var playing: Bool { live && sounding }
    public var starting: Bool { live && ((reported && !sounding) || waiting) }
    public var current: TrackRef? { queue.indices.contains(index) ? queue[index] : nil }

    private struct Pending { var rings: Bool, quiet: Bool, edit: Bool, token: TimerToken, undo: (() -> Void)? }
    @ObservationIgnored private let timers: any Timers
    @ObservationIgnored private let mono: () -> Double
    @ObservationIgnored private var pending: [String: Pending] = [:]
    @ObservationIgnored private var v = 0
    @ObservationIgnored private var baseMs = 0.0
    @ObservationIgnored private var cameAt = 0.0
    @ObservationIgnored private var durationMs = 0.0
    @ObservationIgnored private var ticker: TimerToken?
    /// False while the player is quiet: its place stands still, and only Play (Carry on here) does anything.
    var live = true
    @ObservationIgnored var out: (String, RemoteDo) -> Void = { _, _ in }
    @ObservationIgnored var say: (String) -> Void = { _ in }
    @ObservationIgnored var takeOver: () -> Void = {}

    init(timers: any Timers, mono: @escaping () -> Double) { self.timers = timers; self.mono = mono }

    // MARK: What the server says

    func apply(_ s: RemoteState) {
        if let n = s.player { name = n }
        if let q = s.queue { queue = q; source = s.source }
        index = queue.indices.contains(s.index) ? s.index : 0
        v = s.v; sounding = s.sounding; reported = s.starting; note = s.note.isEmpty ? nil : s.note
        baseMs = Double(s.positionMs + (s.sounding ? s.ageMs : 0)); cameAt = mono(); durationMs = Double(s.durationMs)
        progress.duration = s.durationMs > 0 ? durationMs / 1000 : nil
        live = !s.quiet
        if let did = s.did, let p = pending.removeValue(forKey: did) {
            p.token.cancel(); refresh()
            if s.no && !p.quiet { say(p.edit ? "The queue changed on \(name). Try again." : "\(name) didn't take that. Nothing changed.") }
        }
        place(); tick(again: true)
    }

    /// The role ended or changed: nothing of the other's is kept.
    func reset() {
        for p in pending.values { p.token.cancel() }
        pending = [:]; waiting = false; ticker?.cancel(); ticker = nil
        queue = []; index = 0; source = ""; note = nil; name = ""; sounding = false; reported = false; v = 0; live = true
        progress.seconds = 0; progress.duration = nil
    }

    /// The place as of now: where the player said it was, and while it sounds the time since.
    private func place() {
        let moved = sounding && live ? (mono() - cameAt) * 1000 : 0
        let at = baseMs + moved
        progress.seconds = (durationMs > 0 ? min(at, durationMs) : at) / 1000
    }
    private func tick(again: Bool = false) {
        if !again { ticker = nil; place() }
        ticker?.cancel(); ticker = nil
        if sounding && live { ticker = timers.after(0.5) { [weak self] in self?.tick() } }
    }
    private func refresh() { waiting = pending.values.contains { $0.rings } }

    // MARK: Presses

    /// One press, answered by its `did` or given up on after five seconds (AC-8). `undo` puts back what was drawn at once.
    @discardableResult func ask(_ d: RemoteDo, rings: Bool = false, quiet: Bool = false, edit: Bool = false, undo: (() -> Void)? = nil) -> String {
        let id = UUID().uuidString.lowercased()
        pending[id] = Pending(rings: rings, quiet: quiet, edit: edit, token: timers.after(5) { [weak self] in self?.refused(id) }, undo: undo)
        refresh(); out(id, d)
        return id
    }

    /// Still waited for: not yet answered nor given up on.
    func waits(_ id: String) -> Bool { pending[id] != nil }

    /// Not taken: the five seconds, or a server that said no.
    func refused(_ id: String) {
        guard let p = pending.removeValue(forKey: id) else { return }
        p.token.cancel(); p.undo?(); refresh()
        if !p.quiet { say("\(name) didn't take that. Nothing changed.") }
    }

    public func play(_ refs: [TrackRef], source: String, start: Int) {
        guard !refs.isEmpty else { return }
        ask(.start(SavedQueue(source: source, items: refs, index: min(max(start, 0), refs.count - 1), positionMs: 0)), rings: true)
    }
    public func insertAlbum(_ refs: [TrackRef], source: String) { if !refs.isEmpty { ask(.album(refs, source: source), rings: true) } }
    public func add(_ refs: [TrackRef]) { if !refs.isEmpty { ask(.add(refs, next: true)) } }
    public func append(_ refs: [TrackRef]) { if !refs.isEmpty { ask(.add(refs, next: false)) } }
    public func remove(at i: Int) { if live { ask(.remove(v: v, at: i), edit: true) } }
    public func move(from: Int, to: Int) { if live { ask(.move(v: v, from: from, to: to), edit: true) } }
    public func clear() { if live { ask(.clear(v: v), edit: true) } }
    public func jump(to i: Int) { if live { ask(.jump(v: v, at: i), rings: true, edit: true) } }
    /// Drawn at once, and put back when it was not taken.
    public func seek(to seconds: Double) {
        guard live else { return }
        let was = (baseMs, cameAt)
        baseMs = max(0, seconds) * 1000; cameAt = mono(); place()
        ask(.seek(ms: Int(baseMs)), undo: { [weak self] in self?.baseMs = was.0; self?.cameAt = was.1; self?.place() })
    }
    public func play() { if live { ask(.play, rings: true) } else { takeOver() } }
    public func pause() { if live { ask(.pause) } }
    public func toggle() { if wantsToPlay { pause() } else { play() } }
    public func next() { if live { ask(.next, rings: true) } }
    public func previous() { if live { ask(.previous, rings: true) } }
    public func albumStep(_ delta: Int) { if live { ask(.albumStep(delta), rings: true) } }
    public func retry() { if live { ask(.retry, rings: true) } }
}
