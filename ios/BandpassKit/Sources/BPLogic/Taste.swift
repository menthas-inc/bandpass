import Foundation
import BPModel

/// Spec 026: the order Your taste, the fan's own score for each item of a list, asked of the Bandpass server.
public enum Taste {
    public static let asking = "Sorting by your taste…"
    public static let needsServer = "Your taste needs the Bandpass server."
    public static let notBuilt = "Your taste is built overnight. Nothing to sort by yet."
    /// The line when the server did not answer; with no connection the connection is the cause.
    public static func away(online: Bool = true) -> String { online ? "Your taste: the server did not answer" : "Your taste: no connection" }
    public static let noneScored = "Nothing here has a score yet."
    /// AC-3: a sort over a few of many does not pass for a sort of all.
    public static func sorted(_ scored: Int, of: Int) -> String { "Sorted by your taste, \(grouped(scored)) of \(grouped(of)) scored" }

    /// What an item is asked and sorted by (AC-2): its own key, or its album's when it is a track of one.
    public static func key(_ key: String, _ type: String, _ albumId: Int64) -> String { type == "t" && albumId > 0 ? "a\(albumId)" : key }

    /// A list in taste order: scored first, closest first or furthest first; the rest after, in the list's own order either way, as ties are.
    public static func order<T>(_ items: [T], reversed: Bool, score: (T) -> Int?) -> [T] {
        var scored: [(Int, T)] = [], rest: [T] = []
        for i in items { if let s = score(i) { scored.append((s, i)) } else { rest.append(i) } }
        // Both sorts are stable in Kotlin (sortedBy / sortedByDescending); Swift's `sorted` is, in practice, but is not documented to be: index breaks the tie.
        let ordered = scored.enumerated().sorted { a, b in
            a.element.0 != b.element.0 ? (reversed ? a.element.0 < b.element.0 : a.element.0 > b.element.0) : a.offset < b.offset
        }.map(\.element.1)
        return ordered + rest
    }
}

/// `%,d`: the thousands separated with a comma whatever the locale (the words are the extension's).
func grouped(_ n: Int) -> String {
    let s = String(abs(n)); var out = ""
    for (i, c) in s.reversed().enumerated() { if i > 0 && i % 3 == 0 { out.append(",") }; out.append(c) }
    return (n < 0 ? "-" : "") + String(out.reversed())
}

/// The fan's scores, in memory for as long as the app runs and nowhere else (AC-11): no table, no file. One holder for every
/// list, so a key scored for one costs nothing on another. Only one night's scores are ever held: an answer from another
/// night empties the map before it is taken. `ask`: the server, 2,000 keys at most a call.
public actor TasteScores {
    private let ask: @Sendable ([String]) async -> Tasted
    private let online: @Sendable () -> Bool
    private let gate = AsyncMutex()
    private var fan: Int64 = 0
    private var builtAt: Int64 = 0
    /// Asked this night, scored or not: a key with no score is not asked for again.
    private var asked = Set<String>()
    private var held: [String: Int] = [:]
    private var listeners: [UUID: AsyncStream<[String: Int]>.Continuation] = [:]
    /// What a list sorts by, by taste key; replaced whole as scores land.
    public private(set) var scores: [String: Int] = [:]

    public init(_ ask: @escaping @Sendable ([String]) async -> Tasted, online: @escaping @Sendable () -> Bool = { true }) { self.ask = ask; self.online = online }

    /// Each time the scores change, the whole map; the current one first.
    public func updates() -> AsyncStream<[String: Int]> {
        let id = UUID()
        return AsyncStream { c in
            c.yield(scores); listeners[id] = c
            c.onTermination = { [weak self] _ in Task { await self?.drop(id) } }
        }
    }
    private func drop(_ id: UUID) { listeners[id] = nil }
    private func publish() { scores = held; for c in listeners.values { c.yield(held) } }
    private func forget() { asked.removeAll(); held.removeAll(); builtAt = 0; publish() }

    /// The scores for a list's `keys`, asked for in runs of 2,000, one at a time, for the keys not asked yet; then what the list says.
    /// `fan`: who is connected, or nil, and nobody is asked. A run that fails keeps what the runs before it gave.
    public func load(fan: Int64?, keys: [String]) async -> TasteNote {
        await gate.withLock { await self.loadLocked(fan, keys) }
    }

    private func loadLocked(_ fan: Int64?, _ keys: [String]) async -> TasteNote {
        guard let fan else { return TasteNote(line: Taste.needsServer) }
        if fan != self.fan { forget(); self.fan = fan }
        var seen = Set<String>(); var want: [String] = []
        for k in keys where Self.isKey(k) && seen.insert(k).inserted { want.append(k) }
        var failed: TasteNote?
        var nights = 0
        while failed == nil {
            let run = Array(want.lazy.filter { !self.asked.contains($0) }.prefix(WireLimits.maxTaste))
            if run.isEmpty { break }
            switch await ask(run) {
            case .ok(let page):
                // Another night than the one held: nothing of the old one is kept, and what was asked of it is asked again. Once:
                // a night that changes again inside one sort is the server's trouble, said as that.
                if builtAt != 0 && page.builtAt != builtAt {
                    nights += 1
                    if nights > 1 { failed = TasteNote(line: Taste.away(online: online()), retry: true); continue }
                    forget()
                }
                builtAt = page.builtAt; asked.formUnion(run); held.merge(page.scores) { $1 }
                publish()
            case .refused: failed = TasteNote(line: Taste.needsServer)
            case .none: failed = TasteNote(line: Taste.notBuilt)
            case .tooMany, .away: failed = TasteNote(line: Taste.away(online: online()), retry: true)
            }
        }
        let scored = want.filter { held[$0] != nil }.count
        if var f = failed { f.scored = scored; return f }
        return scored == 0 ? TasteNote(line: Taste.noneScored) : TasteNote(line: Taste.sorted(scored, of: want.count), scored: scored)
    }

    /// `[at]\d{1,16}` as a whole.
    static func isKey(_ s: String) -> Bool {
        let u = Array(s.utf8)
        guard u.count >= 2, u.count <= 17, u[0] == UInt8(ascii: "a") || u[0] == UInt8(ascii: "t") else { return false }
        return u.dropFirst().allSatisfy { $0 >= 48 && $0 <= 57 }
    }
}

/// Your taste on one list (K/ui/TasteOrder.kt, without the screen): the line to draw, the press, and what any other order's press does.
/// `switchTo(owner:)` is the list that took the screen's place (My collection's tabs): the note goes, and a press still asking is
/// dropped, so its answer orders neither list (live pass, 2026-12-03).
public actor TasteOrder {
    private let holder: TasteScores
    private var owner = ""
    private var generation = 0
    private var job: Task<Void, Never>?
    public private(set) var note = TasteNote()

    public init(_ holder: TasteScores) { self.holder = holder }

    public func switchTo(owner: String) {
        guard owner != self.owner else { return }
        self.owner = owner; generation += 1; job?.cancel(); job = nil; note = TasteNote()
    }

    /// A press: asks for the scores first and takes the order (`apply`) only when some landed: a press that cannot be answered changes nothing and says why.
    @discardableResult
    public func choose(fan: Int64?, keys: [String], apply: @escaping @Sendable () async -> Void) -> Task<Void, Never> {
        job?.cancel(); generation += 1
        let g = generation
        note = TasteNote(line: Taste.asking, asking: true)
        let t = Task { [holder] in
            let n = await holder.load(fan: fan, keys: keys)
            await self.finish(g, n, apply)
        }
        job = t
        return t
    }

    /// A list already in this order asks for what it has gained (AC-11); what is held costs nothing.
    @discardableResult
    public func refresh(fan: Int64?, keys: [String]) -> Task<Void, Never> { choose(fan: fan, keys: keys, apply: {}) }

    /// Any other order's press.
    public func clear() { generation += 1; job?.cancel(); job = nil; note = TasteNote() }

    private func finish(_ g: Int, _ n: TasteNote, _ apply: @Sendable () async -> Void) async {
        guard g == generation else { return }
        note = n
        if n.scored > 0 { await apply() }
    }
}
