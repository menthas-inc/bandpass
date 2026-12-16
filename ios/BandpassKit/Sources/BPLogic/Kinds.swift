import Foundation
import BPModel

/// Spec 034: Radio as a tree: group, kind, subgroup, radio. The server's sort says where each radio sits; one it does not know
/// (the atlas rebuilt) is in Experimental until it is sorted (AC-3). Catch-alls are found by search and in Your radios, never here.
public enum Kinds {
    public static let groups = ["Dance", "Listening"]
    public static let all: [Kind] = [
        Kind(name: "House", group: "Dance", hue: 35), Kind(name: "Minimal", group: "Dance", hue: 245), Kind(name: "Techno & electro", group: "Dance", hue: 270), Kind(name: "Disco & funk", group: "Dance", hue: 85),
        Kind(name: "Trance & rave", group: "Dance", hue: 355), Kind(name: "Jungle & D&B", group: "Dance", hue: 135), Kind(name: "Bass & garage", group: "Dance", hue: 200), Kind(name: "Club", group: "Dance", hue: 313),
        Kind(name: "Chill", group: "Listening", hue: 180), Kind(name: "Ambient", group: "Listening", hue: 222), Kind(name: "Jazz & soul", group: "Listening", hue: 60), Kind(name: "Hip-hop & beats", group: "Listening", hue: 108),
        Kind(name: "Rock, indie & folk", group: "Listening", hue: 10), Kind(name: "Global & reggae", group: "Listening", hue: 158), Kind(name: "Synth & vapor", group: "Listening", hue: 335), Kind(name: "Experimental", group: "Listening", hue: 292),
    ]
    private static let byName: [String: Kind] = Dictionary(uniqueKeysWithValues: all.map { ($0.name, $0) })

    public static func place(_ kind: String, _ sub: String) -> Place { byName[kind].map { Place(kind: $0, sub: sub) } ?? .unsorted }

    /// The order radios are listed in: ordinary before one-label ones, then the larger.
    private static func before(_ a: SceneEntry, _ b: SceneEntry) -> Bool {
        if a.tier != b.tier { return a.tier < b.tier }
        if a.size != b.size { return a.size > b.size }
        return a.id < b.id
    }

    /// The fan's own radios of a kind, as a chip beside its subgroups. No subgroup has this name.
    public static let yours = "Yours"

    /// A kind's page, whole or narrowed to one `sub` or to `yours`: two radios a section, or all of the one chosen. The fan's own stand apart, first.
    public static func page(_ index: [SceneEntry], _ mine: [MyScene], _ kind: Kind, _ sub: String?, each: Int = 2) -> KindView {
        let here = index.filter { !$0.mixed && $0.place.kind == kind }
        var bySub: [String: [SceneEntry]] = [:]
        for e in here { bySub[e.place.sub, default: []].append(e) }
        let subs = bySub.map { ($0.key, $0.value.count) }.sorted { $0.1 != $1.1 ? $0.1 > $1.1 : $0.0 < $1.0 }
        var own: [Int64: MyScene] = [:], ids: [Int64: SceneEntry] = [:]
        for m in mine { own[m.id] = m }
        for e in here { ids[e.id] = e }
        let yours = mine.compactMap { m in ids[m.id]?.hit(m) }
        let sections = subs.filter { sub == nil || $0.0 == sub }.map { name, n -> SubView in
            let rest = bySub[name]!.filter { own[$0.id] == nil }.sorted(by: before)
            return SubView(name: name, count: n, hits: (sub == nil ? Array(rest.prefix(each)) : rest).map { $0.hit(nil) })
        }.filter { !$0.hits.isEmpty }
        let shown: [SceneHit]
        if sub == nil { shown = Array(yours.prefix(each)) } else if sub == Self.yours { shown = yours } else { shown = yours.filter { $0.place.sub == sub } }
        return KindView(count: here.count, own: yours.count, subs: subs, yours: shown, sections: sections)
    }

    /// Every kind of `group` with its count and its first `each` radios, the fan's own first.
    public static func rows(_ index: [SceneEntry], _ mine: [MyScene], _ group: String, each: Int = 8) -> [KindRow] {
        var own: [Int64: MyScene] = [:]
        for m in mine { own[m.id] = m }
        var by: [Kind: [SceneEntry]] = [:]
        for e in index where !e.mixed { by[e.place.kind, default: []].append(e) }
        return all.filter { $0.group == group }.map { k in
            let here = by[k] ?? []
            let sorted = here.sorted { a, b in
                let x = own[a.id]?.count ?? 0, y = own[b.id]?.count ?? 0
                return x != y ? x > y : before(a, b)
            }
            return KindRow(kind: k, count: here.count, hits: sorted.prefix(each).map { $0.hit(own[$0.id]) })
        }
    }

    public static let discover = 3

    /// AC-2: three at random, a kind each, none the fan's own, none `played`, no catch-all and no single label's.
    public static func discover<G: RandomNumberGenerator>(_ index: [SceneEntry], _ mine: [MyScene], played: Set<Int64>, random: inout G) -> [Int64] {
        let own = Set(mine.map(\.id))
        var seen = Set<Kind>(), out: [Int64] = []
        for e in index.filter({ !$0.mixed && $0.tier == 0 && !own.contains($0.id) && !played.contains($0.id) }).shuffled(using: &random) where seen.insert(e.place.kind).inserted {
            out.append(e.id); if out.count == discover { break }
        }
        return out
    }
    public static func discover(_ index: [SceneEntry], _ mine: [MyScene], played: Set<Int64>) -> [Int64] {
        var g = SystemRandomNumberGenerator(); return discover(index, mine, played: played, random: &g)
    }
}
