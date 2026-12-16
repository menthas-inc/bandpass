import Foundation
import BPModel

/// Spec 036: the track an album starts on (K/feed/Picks.kt).
public enum Picks {
    public static let noneYet = PickNote.noneYet

    /// What a play is: a track in the release it reads, and the word for how it was chosen.
    public struct Served: Sendable, Equatable, Hashable {
        public var id: Int64, how: String
        public init(id: Int64, how: String) { self.id = id; self.how = how }
    }

    /// The player's words for how a lead track was chosen, from the choice's own labels.
    public static func leadLabel(_ how: String) -> String {
        switch how {
        case "first": "\(Start.first.label) track"
        case "taste": Start.taste.label
        case "fit": Start.fit.label
        case "bought": RadioStart.popular.label
        case "close": RadioStart.close.label
        default: "\(Start.featured.label) track"
        }
    }

    /// AC-3: the tracks to try for a lead, in order: the pick if it streams, else the featured track, else the first that streams.
    /// A ref with no pick is today's play: its own track and nothing else.
    public static func candidates(_ ref: TrackRef, _ tracks: [ReleaseTrack], _ streams: Set<Int64>) -> [Served] {
        if ref.pick == 0 { return [Served(id: ref.trackId, how: ref.how)] }
        let first = tracks.filter { streams.contains($0.id) }.min { $0.num < $1.num }?.id ?? streams.min()
        var out: [Served] = []
        if ref.pick == TrackRef.first { if let first { out.append(Served(id: first, how: "first")) } }
        else if streams.contains(ref.pick) { out.append(Served(id: ref.pick, how: ref.how)) }
        if streams.contains(ref.trackId) { out.append(Served(id: ref.trackId, how: "featured")) }
        if let first { out.append(Served(id: first, how: "first")) }
        var seen = Set<Int64>()
        return out.filter { seen.insert($0.id).inserted }
    }

    /// AC-4, AC-7: the lead of an album is given its start, `how` being the word of the choice; a track sold on its own, or chosen by hand, never is.
    public static func lead(_ ref: TrackRef, _ how: String, _ picks: [String: Int64]?) -> TrackRef {
        guard ref.lead, ref.type == "a" else { return ref }
        var r = ref
        switch how {
        case "first": r.pick = TrackRef.first; r.how = "first"
        case "featured": r.how = "featured"
        default:
            if let p = picks?["a\(ref.tralbumId)"], p > 0 { r.pick = p; r.how = how } else { r.how = "featured" }
        }
        return r
    }

    /// The first release of an artist's Play all: from the pick once the choice was made, from its first track until then (AC-8).
    public static func playFrom(_ tracks: [TrackRef], _ lead: TrackRef, chosen: Bool) -> [TrackRef] { chosen ? from(tracks, lead) : tracks }

    /// AC-5: where a surface that plays the rest of an album starts it, the tracks before the start not played.
    public static func from(_ tracks: [TrackRef], _ lead: TrackRef) -> [TrackRef] {
        guard !tracks.isEmpty else { return tracks }
        let at: Int64
        if lead.pick > 0, tracks.contains(where: { $0.trackId == lead.pick }) { at = lead.pick }
        else if lead.pick == TrackRef.first { var t = tracks; t[0].how = "first"; return t }
        else { at = lead.trackId }
        let tail = Array(tracks.drop { $0.trackId != at })
        let rest = tail.isEmpty ? tracks : tail
        var head = rest[0]
        head.how = !tracks.contains { $0.trackId == at } ? "first" : at == lead.pick ? lead.how : "featured"
        return [head] + rest.dropFirst()
    }

    /// The queue entry takes the track that was served: its id and title in, the album's own name kept as the album, once. No title, no change of words.
    public static func adopt(_ ref: TrackRef, _ s: Served, title: String) -> TrackRef {
        var r = ref
        if !title.isEmpty {
            if r.lead && r.album.isEmpty { r.album = r.title }
            r.title = title
        }
        r.trackId = s.id; r.pick = 0; r.how = s.how
        return r
    }
}

/// AC-6: the picks, in memory for as long as the app runs. Asked as a list is drawn; a press never waits on this, and one before the answer plays what
/// `of` says then (nothing). One holder for every list; a key held for an ask is not asked again.
public actor PickBook {
    private let ask: @Sendable (PickAsk, [String]) async -> Picked
    private let gate = AsyncMutex()
    private var fan: Int64 = 0
    private var asked: [String: Set<String>] = [:]
    private var held: [String: [String: Int64]] = [:]
    private var listeners: [UUID: AsyncStream<[String: [String: Int64]]>.Continuation] = [:]
    /// Every ask's picks by its id; replaced whole as answers land.
    public private(set) var picks: [String: [String: Int64]] = [:]

    public init(_ ask: @escaping @Sendable (PickAsk, [String]) async -> Picked) { self.ask = ask }

    public func updates() -> AsyncStream<[String: [String: Int64]]> {
        let id = UUID()
        return AsyncStream { c in
            c.yield(picks); listeners[id] = c
            c.onTermination = { [weak self] _ in Task { await self?.drop(id) } }
        }
    }
    private func drop(_ id: UUID) { listeners[id] = nil }
    private func publish() { picks = held; for c in listeners.values { c.yield(held) } }
    private func clear() { asked.removeAll(); held.removeAll(); publish() }

    public func of(_ a: PickAsk?) -> [String: Int64]? { a.flatMap { picks[$0.id] } }

    /// Asks for the album keys of `keys` not asked yet, 2,000 at most a call. The line to say where a pick was chosen: empty when picks came.
    public func load(fan: Int64?, ask a: PickAsk, keys: [String]) async -> PickNote {
        await gate.withLock { await self.loadLocked(fan, a, keys) }
    }

    private func loadLocked(_ fan: Int64?, _ a: PickAsk, _ keys: [String]) async -> PickNote {
        guard let fan else { clear(); self.fan = 0; return PickNote(PickNote.noneYet) }
        if fan != self.fan { clear(); self.fan = fan }
        var seen = Set<String>(); var want: [String] = []
        for k in keys where Self.isKey(k) && seen.insert(k).inserted { want.append(k) }
        while true {
            let done = asked[a.id] ?? []
            let run = Array(want.lazy.filter { !done.contains($0) }.prefix(WireLimits.maxTaste))
            if run.isEmpty { break }
            guard case .ok(let page) = await ask(a, run) else { break }
            asked[a.id, default: []].formUnion(run); held[a.id, default: [:]].merge(page.picks) { $1 }
            publish()
        }
        // Picks held and in use: no "none yet" when a later page failed.
        return (held[a.id] ?? [:]).isEmpty ? PickNote(PickNote.noneYet) : PickNote()
    }

    /// AC-6: asks as `load` does, but a caller waits at most `ms`: the answer that comes later still lands, for the next press. Nil when it did not come in time.
    public func loadWithin(ms: Int64, fan: Int64?, ask a: PickAsk, keys: [String],
                           sleep: @escaping @Sendable (Int64) async throws -> Void = { try await Task.sleep(for: .milliseconds($0)) }) async -> PickNote? {
        let job = Task { await self.load(fan: fan, ask: a, keys: keys) }
        // A race of two unstructured tasks: a group would wait for the load, which is the one thing a late answer must not make the press do.
        let once = Once<PickNote?>()
        return await withCheckedContinuation { (c: CheckedContinuation<PickNote?, Never>) in
            once.set(c)
            Task { once.finish(await job.value) }
            Task { try? await sleep(ms); once.finish(nil) }
        }
    }

    /// `a\d{1,16}` as a whole.
    static func isKey(_ s: String) -> Bool {
        let u = Array(s.utf8)
        guard u.count >= 2, u.count <= 17, u[0] == UInt8(ascii: "a") else { return false }
        return u.dropFirst().allSatisfy { $0 >= 48 && $0 <= 57 }
    }
}

/// Resumes its continuation with whichever finish comes first.
private final class Once<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var c: CheckedContinuation<T, Never>?
    private var early: T??
    func set(_ c: CheckedContinuation<T, Never>) { lock.lock(); defer { lock.unlock() }; if let e = early { c.resume(returning: e!) } else { self.c = c } }
    func finish(_ v: T) {
        lock.lock(); let c = self.c; self.c = nil; if c == nil { early = early ?? .some(v) }; lock.unlock()
        c?.resume(returning: v)
    }
}
