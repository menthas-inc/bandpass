import Foundation
import BPModel

/// src/feed/ranking.ts for items rather than cards: the store already keeps one entry per item.
public enum Ranking {
    /// The comma-separated kinds of a story list, read once: whether it holds `nr`, and whether it holds `fp` or `np`.
    @_optimize(speed)
    private static func kindFlags(_ kinds: String) -> (nr: Bool, fan: Bool) {
        var s = kinds
        var nr = false, fan = false
        s.withUTF8 { b in
            let n = b.count
            var i = 0
            while i < n {
                var j = i
                while j < n && b[j] != 44 { j += 1 }
                if j - i == 2 {
                    let x = b[i], y = b[i + 1]
                    if x == 110 && y == 114 { nr = true }                       // "nr"
                    else if (x == 102 || x == 110) && y == 112 { fan = true }   // "fp", "np"
                }
                i = j + 1
            }
        }
        return (nr, fan)
    }

    /// The positive ids of a comma-separated list, as Kotlin's `split(',').mapNotNull(toLongOrNull).filter { it > 0 }` reads them; `firstOnly`: only the first field.
    @_optimize(speed)
    private static func ids(_ str: String, firstOnly: Bool = false) -> [Int64] {
        var s = str
        var out: [Int64] = []
        s.withUTF8 { b in
            var i = 0
            let n = b.count
            while i <= n {
                var j = i
                while j < n && b[j] != 44 { j += 1 }
                // one field: [i, j)
                var k = i, neg = false, ok = j > i, v: Int64 = 0
                if ok && (b[k] == 45 || b[k] == 43) { neg = b[k] == 45; k += 1; ok = k < j }
                while ok && k < j {
                    let d = Int64(b[k]) - 48
                    if d < 0 || d > 9 { ok = false; break }
                    let (m, o1) = v.multipliedReportingOverflow(by: 10), (a, o2) = m.addingReportingOverflow(d)
                    if o1 || o2 { ok = false; break }
                    v = a; k += 1
                }
                if ok && !neg && v > 0 { out.append(v) }
                if firstOnly { break }
                i = j + 1
            }
        }
        return out
    }

    // shortcut: rows held before v2 have no story fans; their first fan stands in when a fan story brought them; gone once those items age out.
    public static func storyFans(_ i: FeedItem) -> [Int64] {
        if !i.storyFans.isEmpty { return ids(i.storyFans) }
        return kindFlags(i.kinds).fan ? ids(i.fans, firstOnly: true) : []
    }

    /// The shared contract: an item reads heard when it was, or when its album was (another track of it heard, or the album itself).
    public static func heard(_ key: String, _ albumId: Int64, _ heard: Set<String>) -> Bool {
        heard.contains(key) || (albumId > 0 && heard.contains("a\(albumId)"))
    }

    @_optimize(speed)
    public static func rank(_ items: [FeedItem], _ sel: Selection, _ facts: Facts, fanCut: Int = 20) -> Ranked {
        // Not for me teaches the lists and hides nothing (the person, 2026-12-13). Everything an item says is read once.
        struct Info { var nr: Bool; var fans: [Int64]; var heard: Bool; var buyers: Int?; var released: Int64?; var follow: Int? }
        var infos: [Info] = []; infos.reserveCapacity(items.count)
        var following: [String: Int] = [:]
        var counted: [Int64: Int] = Dictionary(minimumCapacity: 1 << 12)
        var unheard = 0, releases = 0, notOwned = 0, purchasable = 0, albums = 0, unknownLists = 0, unknownDates = 0
        for i in items {
            let f = kindFlags(i.kinds)
            let fans: [Int64] = !i.storyFans.isEmpty ? ids(i.storyFans) : f.fan ? ids(i.fans, firstOnly: true) : []
            for n in 0..<fans.count {
                var dup = false
                for m in 0..<n where fans[m] == fans[n] { dup = true; break }
                if !dup { counted[fans[n], default: 0] += 1 }
            }
            let wasHeard = heard(i.key, i.albumId, facts.heard)
            let own = facts.buyers[i.key]
            var follow: Int?
            if let own {
                var all = Set(own)
                if i.type == "t" && i.albumId > 0, let album = facts.buyers["a\(i.albumId)"] { all.formUnion(album) }
                let c = all.reduce(0) { $0 + (facts.followedFans.contains($1) ? 1 : 0) }
                following[i.key] = c; follow = c
            }
            var rel = facts.releaseDates[i.key]
            if rel == nil && i.type == "t" && i.albumId > 0 { rel = facts.releaseDates["a\(i.albumId)"] }
            infos.append(Info(nr: f.nr, fans: fans, heard: wasHeard, buyers: own?.count, released: rel, follow: follow))
            if !wasHeard || i.key == facts.playing { unheard += 1 }
            if f.nr { releases += 1 }
            if !facts.owned.contains(i.key) { notOwned += 1 }
            if i.purchasable { purchasable += 1 }
            if i.type == "a" { albums += 1 }
            if own == nil { unknownLists += 1 }
            if rel == nil { unknownDates += 1 }
        }
        // Who bought: the fans whose stories brought the items, ranked by how many.
        let rankedFans = counted.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }
        let top = rankedFans.prefix(fanCut), tail = rankedFans.dropFirst(fanCut)
        let topIds = Set(top.map(\.key))

        let floor: Int64? = sel.range == .all ? nil : facts.nowSeconds - sel.range.seconds
        var older = 0
        var kept: [Int] = []
        for (n, i) in items.enumerated() {
            let wasHeard = infos[n].heard && i.key != facts.playing
            let fans = infos[n].fans
            // A fan's switch hides an item only when every fan whose story brought it is off; a release story is no fan's.
            let fansHide = !fans.isEmpty && fans.allSatisfy { sel.fansOff.contains($0) || (sel.otherOff && !topIds.contains($0)) }
            let tooOld = floor.map { i.newestStoryDate < $0 } ?? false
            if tooOld { older += 1 }
            if tooOld || (sel.unheardOnly && wasHeard) || (sel.releasesOnly && !infos[n].nr) || (sel.notOwned && facts.owned.contains(i.key))
                || (sel.purchasable && !i.purchasable) || (sel.albumsOnly && i.type != "a") || fansHide { continue }
            if !facts.scenes.keeps(Taste.key(i.key, i.type, i.albumId)) { continue }
            kept.append(n)
        }

        // The sort value of each kept item, once.
        struct Row { var has: Bool; var v: Int64; var at: Int }
        var rows: [Row] = []; rows.reserveCapacity(kept.count)
        for n in kept {
            let i = items[n]
            let v: Int64?
            switch sel.order {
            case .newest: v = i.newestStoryDate
            case .supporters: v = Int64(max(i.supporters, infos[n].buyers ?? 0))
            case .following: v = infos[n].follow.map(Int64.init)
            case .released: v = infos[n].released
            case .taste: v = facts.taste[Taste.key(i.key, i.type, i.albumId)].map(Int64.init)
            // Drawn per item, not by shuffling the list: a story arriving leaves the rest where they are.
            case .random: v = feedRandom(seed: sel.seed, key: i.key)
            }
            rows.append(Row(has: v != nil, v: v ?? 0, at: n))
        }
        // dir reverses the term alone: what is unknown stays last and ties stay by position (the desktop, 2026-10-07).
        let reversed = sel.reversed
        rows.sort { a, b in
            if a.has != b.has { return a.has }
            if a.has && a.v != b.v { return reversed ? a.v < b.v : a.v > b.v }
            return a.at < b.at
        }
        return Ranked(
            items: rows.map { items[$0.at] }, total: items.count, counts: Counts(unheard: unheard, releases: releases, notOwned: notOwned, purchasable: purchasable, albums: albums),
            fans: top.map { FanRow(id: $0.key, count: $0.value, on: !sel.fansOff.contains($0.key)) }, otherFans: tail.count, otherCount: tail.reduce(0) { $0 + $1.value },
            following: following, unknownLists: unknownLists, unknownDates: unknownDates, olderHidden: older)
    }
}
