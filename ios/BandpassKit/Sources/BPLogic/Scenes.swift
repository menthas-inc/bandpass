import Foundation
import BPModel

// Spec 032 to 034: the scenes and radios (K/feed/Scenes.kt, SceneFilter.kt, ui/SceneChips.kt's pure part).

extension SceneOn {
    public func keeps(_ key: String) -> Bool { SceneFilter.keeps(key, cuts, on) }
}

extension SceneEntry {
    /// The words of the name and its search words; the sentence's are `told`.
    public var named: [String] { Scenes.words("\(name) \(aliases.joined(separator: " "))") }
    public var told: [String] { Scenes.words(sentence) }
}

/// Spec 033: the scene filter on one list, the web's rules (`src/scenes/filter.ts`). Pure: the cuts (each taste key's scene,
/// 0 for under none of the fan's scenes) come from a TasteScores asking `POST /scenes/album`; the screen holds what is on,
/// the drawn order and whether More was pressed, for the list on screen and nowhere else.
public enum SceneFilter {
    public static let none = "none"
    public static let drawn = 8

    /// Nothing on keeps all; a key with no answer is kept; an album under none only with Not in your scenes on; a track under none always (its album may be unnamed).
    public static func keeps(_ key: String, _ cuts: [String: Int], _ on: Set<String>) -> Bool {
        if on.isEmpty { return true }
        guard let c = cuts[key] else { return true }
        return c > 0 ? on.contains("s\(c)") : key.hasPrefix("t") || on.contains(none)
    }

    /// The group over `keys`, and the drawn order to keep for the next call: a scene drawn keeps its place as the list grows,
    /// a new one joins after, largest first, ties in the fan's order. Nil when nothing is answered, the fan has no scenes,
    /// or every album is under none.
    public static func rows(_ mine: [MyScene], _ cuts: [String: Int], _ keys: [String], _ on: Set<String>, _ order: [String], expanded: Bool) -> (SceneGroup?, [String]) {
        if mine.isEmpty || !keys.contains(where: { cuts[$0] != nil }) { return (nil, order) }
        var by: [String: Int] = [:]; var none = 0
        for k in keys {
            guard let c = cuts[k] else { continue }
            if c > 0 { by["s\(c)", default: 0] += 1 } else if k.hasPrefix("a") { none += 1 }
        }
        var names: [String: String] = [:]
        for m in mine { names["s\(m.id)"] = m.name }
        let fresh = mine.map { "s\($0.id)" }.filter { by[$0] != nil && !order.contains($0) }.enumerated()
            .sorted { by[$0.element]! != by[$1.element]! ? by[$0.element]! > by[$1.element]! : $0.offset < $1.offset }.map(\.element)
        let next = order + fresh
        if next.isEmpty && !on.contains(Self.none) { return (nil, next) }
        let shown = expanded ? next : next.enumerated().filter { $0.offset < drawn || on.contains($0.element) }.map(\.element)
        var rows = shown.map { SceneRow(id: $0, label: names[$0] ?? "", count: by[$0] ?? 0, on: on.contains($0)) }
        if none > 0 || on.contains(Self.none) { rows.append(SceneRow(id: Self.none, label: "Not in your scenes", count: none, on: on.contains(Self.none))) }
        return (SceneGroup(rows: rows, more: next.count - shown.count), next)
    }

    /// "18 of 60 in Dub techno", or nil with none on (AC-9).
    public static func clause(_ kept: Int, _ of: Int, _ on: Set<String>, _ mine: [MyScene]) -> String? {
        if on.isEmpty { return nil }
        let scenes = on.filter { $0 != none }.sorted()
        let `where`: String
        switch scenes.count {
        case 0: `where` = "not in your scenes"
        case 1: `where` = "in \(mine.first { "s\($0.id)" == scenes[0] }?.name ?? "")"
        default: `where` = "in \(scenes.count) scenes"
        }
        return "\(grouped(kept)) of \(grouped(of)) \(`where`)" + (!scenes.isEmpty && on.contains(none) ? ", or none of yours" : "")
    }
}

/// A list's scene choices (ui/SceneChips.kt's rememberScenes, without the screen): what is on, whether More was pressed, the drawn order,
/// and whether the filter is off for good on this screen (the server has no atlas, or the phone is not connected).
public struct ScenesChoice: Sendable, Equatable {
    public var on: Set<String> = []
    public var expanded = false
    public var drawn: [String] = []
    public var off = false
    public init() {}
    public mutating func press(_ id: String) { if on.contains(id) { on.remove(id) } else { on.insert(id) } }
    public mutating func none() { on = [] }
    public mutating func expand() { expanded = true }
    /// What a taste load said: no atlas and no connection end the filter on this screen.
    public mutating func took(_ note: TasteNote) { if note.line == Taste.needsServer || note.line == Taste.notBuilt { off = true } }
    /// What the ranker keeps, and the group to draw (nil: none).
    public mutating func resolve(mine: [MyScene]?, cuts: [String: Int], keys: [String]) -> (on: SceneOn, group: SceneGroup?) {
        guard !off, let mine, !mine.isEmpty else { return (SceneOn(), nil) }
        let (group, next) = SceneFilter.rows(mine, cuts, keys, on, drawn, expanded: expanded)
        drawn = next
        // With nothing on the ranker keeps all: no map to compare on every draw.
        return (on.isEmpty ? SceneOn() : SceneOn(cuts: cuts, on: on), group)
    }
}

public enum Scenes {
    public static let max = 50
    public static let play = 200

    public static func words(_ s: String) -> [String] {
        var out: [String] = [], cur = ""
        for u in s.unicodeScalars {
            let v = u.properties.lowercaseMapping.unicodeScalars
            for c in v {
                if (c.value >= 97 && c.value <= 122) || (c.value >= 48 && c.value <= 57) { cur.unicodeScalars.append(c) }
                else if !cur.isEmpty { out.append(cur); cur = "" }
            }
        }
        if !cur.isEmpty { out.append(cur) }
        return out
    }

    /// AC-2 to AC-4: with no words, the fan's own scenes in the night's order. Otherwise every query word must start some word
    /// of the scene's name, sentence or search words, in any order; the fan's own first, then name-or-alias matches before
    /// sentence-only ones, then ordinary before one-label and catch-all scenes, then the larger; at most `max`.
    public static func search(_ index: [SceneEntry], _ mine: [MyScene], _ query: String) -> [SceneHit] {
        let q = words(query)
        var byId: [Int64: SceneEntry] = [:]
        for e in index { byId[e.id] = e }
        func matches(_ of: [String]) -> Bool { q.allSatisfy { w in of.contains { $0.hasPrefix(w) } } }
        let ownRows = own(index, mine.filter { m in q.isEmpty || matches(byId[m.id].map { $0.named + $0.told + words(m.name) } ?? words(m.name)) })
        if q.isEmpty { return Array(ownRows.prefix(max)) }
        let ownIds = Set(mine.map(\.id))
        var others: [(SceneEntry, Int)] = []
        for e in index where !ownIds.contains(e.id) {
            let n = e.named
            if matches(n) { others.append((e, 0)) } else if matches(n + e.told) { others.append((e, 1)) }
        }
        others.sort { a, b in
            if a.1 != b.1 { return a.1 < b.1 }
            if a.0.tier != b.0.tier { return a.0.tier < b.0.tier }
            if a.0.size != b.0.size { return a.0.size > b.0.size }
            return a.0.id < b.0.id
        }
        return Array((ownRows + others.map { $0.0.hit(nil) }).prefix(max))
    }

    /// Spec 034 AC-1: whether a press on `key` starts a play, which counts, or only pauses or resumes the release already `playing`. `waiting`: a press still waits for its sound.
    public static func starts(_ key: String, _ playing: String?, _ waiting: Bool) -> Bool { key != playing || waiting }

    /// Spec 034 AC-1: the radios started most, most first, with how often. One the atlas no longer has is left out.
    public static func usual(_ index: [SceneEntry], _ mine: [MyScene], _ plays: [ScenePlay], most: Int = 12) -> [(SceneHit, Int)] {
        var byId: [Int64: SceneEntry] = [:], own: [Int64: MyScene] = [:]
        for e in index { byId[e.id] = e }
        for m in mine { own[m.id] = m }
        let sorted = plays.enumerated().sorted { a, b in
            if a.element.plays != b.element.plays { return a.element.plays > b.element.plays }
            if a.element.lastAt != b.element.lastAt { return a.element.lastAt > b.element.lastAt }
            return a.offset < b.offset
        }.map(\.element)
        return Array(sorted.compactMap { p in byId[p.sceneId].map { ($0.hit(own[$0.id]), p.plays) } }.prefix(most))
    }

    /// Every one of the fan's own, in the night's order: most of their albums first.
    public static func own(_ index: [SceneEntry], _ mine: [MyScene]) -> [SceneHit] {
        var byId: [Int64: SceneEntry] = [:]
        for e in index { byId[e.id] = e }
        return mine.map { m in
            if var h = byId[m.id]?.hit(m) { h.name = m.name; return h }
            return SceneHit(id: m.id, name: m.name, sentence: "", mine: true, count: m.count)
        }
    }

    /// The names are here and the fan's own radios are not.
    public static let ownAway = "Your own radios couldn't load"
    public static let loading = "Finding radios…"
    public static let notYet = "Radios are being built. They arrive after the next night."
    public static let noneOwn = "Your own radios arrive after the night that reads your purchases."
    public static let away = "Couldn't load radios"
    public static let nothing = "Nothing in this radio to play."

    /// AC-9: the Radio screen's one line. `atlas`: false when the server has none, nil while asked; `mine` nil while asked.
    /// Nothing matching is the list's own placeholder, not this line.
    public static func line(atlas: Bool?, mine: [MyScene]?, query: String, hits: Int) -> String? {
        if atlas == false { return notYet }
        if atlas == nil { return loading }
        if !words(query).isEmpty || mine == nil { return nil }
        return mine!.isEmpty ? noneOwn : nil
    }

    /// AC-7, AC-9: a scene's list as the list screen stands it. `list`: nil while asked; `drawable`: its rows that can play.
    public static func standing(_ list: SceneRadio?, failed: Bool, sentence: String, drawable: Int) -> RecStanding {
        if failed { return RecStanding(note: away, list: drawable > 0, retry: true) }
        if list == nil { return RecStanding(note: nil, list: false) }
        if drawable == 0 { return RecStanding(note: nothing, list: false) }
        return RecStanding(note: sentence.isEmpty ? nil : sentence, list: true)
    }

    /// A scene's list sorted on the phone. `seed`: one order a press of Random; the same seed gives the same order, so the list does not reshuffle as it redraws.
    public static func order(_ rows: [RecRow], _ order: SceneOrder, _ released: [String: Int64], _ seed: Int) -> [RecRow] {
        switch order {
        case .supporters: return rows
        // Stable: undated keep the server's order, last.
        case .newest:
            return rows.enumerated().sorted { a, b in
                let x = released[a.element.key] ?? Int64.min, y = released[b.element.key] ?? Int64.min
                return x != y ? x > y : a.offset < b.offset
            }.map(\.element)
        case .random:
            var g = SplitMix64(seed: UInt64(bitPattern: Int64(seed)))
            return rows.shuffled(using: &g)
        }
    }

    /// AC-6: what Play on a scene plays: rows that can play, shuffled, at most `play`. Owned stay in, after the rest: a scene's
    /// most bought are the ones the fan most likely has (the lead review).
    public static func playable<G: RandomNumberGenerator>(_ rows: [RecRow], owned: Set<String> = [], random: inout G) -> [RecRow] {
        let drawable = rows.filter(\.drawable)
        let have = drawable.filter { owned.contains($0.key) }, rest = drawable.filter { !owned.contains($0.key) }
        return Array((rest.shuffled(using: &random) + have.shuffled(using: &random)).prefix(play))
    }
    public static func playable(_ rows: [RecRow], owned: Set<String> = []) -> [RecRow] {
        var g = SystemRandomNumberGenerator(); return playable(rows, owned: owned, random: &g)
    }
}
