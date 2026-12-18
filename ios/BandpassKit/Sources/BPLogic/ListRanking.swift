import Foundation
import BPModel

/// src/collection/rank.ts: an unknown value sorts after the known ones in either direction; ties keep the list's own order.
public enum ListRanking {
    public static func rank<T: Rankable>(_ items: [T], _ sel: ListSelection, _ known: Known) -> ListRanked<T> {
        var following: [String: Int] = [:]
        for i in items {
            guard let own = known.buyers[i.key] else { continue }
            // 003's rule: a track's buyers are its own and its album's.
            var all = Set(own)
            if i.type == "t" && i.albumId > 0, let album = known.buyers["a\(i.albumId)"] { all.formUnion(album) }
            following[i.key] = all.reduce(0) { $0 + (known.followedFans.contains($1) ? 1 : 0) }
        }
        // The playing record is never hidden by Unheard only, as on the feed; a track plays under its album's key too.
        func heard(_ i: T) -> Bool {
            Ranking.heard(i.key, i.albumId, known.heard) && !(known.playing.map { $0 == i.key || (i.albumId > 0 && $0 == "a\(i.albumId)") } ?? false)
        }
        func value(_ i: T) -> Int? {
            switch sel.order {
            case .position: return 0
            case .supporters: return i.supporters >= 0 ? i.supporters : known.buyers[i.key]?.count
            case .following: return following[i.key]
            case .taste: return known.taste[Taste.key(i.key, i.type, i.albumId)]
            // A stable mix of the item and the seed: the same shuffle until Random is chosen again (java.util.SplittableRandom, as on Android).
            case .released: return i.releasedAt.map { Int($0) }
            case .random: return Int(splittableFirstInt(Int64(javaHashCode(i.key)) ^ sel.seed))
            }
        }
        let kept = items.enumerated().filter { _, i in
            !(sel.albumsOnly && i.type != "a") && !(sel.purchasable && !i.purchasable) && !(sel.notOwned && known.owned.contains(i.key))
                && !(sel.byFollowed && !known.followedBands.contains(i.bandId)) && !(sel.bothHave && !known.owned.contains(i.key))
                && !(sel.unheardOnly && heard(i)) && !(sel.hiddenOnly && !i.hidden)
                && known.scenes.keeps(Taste.key(i.key, i.type, i.albumId))
        }
        let sorted: [T]
        if sel.order == .position {
            sorted = (sel.reversed ? kept.reversed() : kept).map(\.element)
        } else {
            let vals = kept.map { (idx: $0.offset, v: value($0.element), item: $0.element) }
            let dir = sel.reversed ? -1 : 1
            sorted = vals.sorted { a, b in
                if (a.v == nil) != (b.v == nil) { return a.v != nil }
                let c = dir * ((b.v ?? 0) == (a.v ?? 0) ? 0 : (b.v ?? 0) > (a.v ?? 0) ? 1 : -1)
                return c != 0 ? c < 0 : a.idx < b.idx
            }.map(\.item)
        }
        let counts = ListCounts(albums: items.filter { $0.type == "a" }.count, purchasable: items.filter(\.purchasable).count,
                                notOwned: items.filter { !known.owned.contains($0.key) }.count,
                                unheard: items.filter { !heard($0) }.count, hidden: items.filter(\.hidden).count,
                                byFollowed: items.filter { known.followedBands.contains($0.bandId) }.count, bothHave: items.filter { known.owned.contains($0.key) }.count)
        return ListRanked(items: sorted, total: items.count, counts: counts, following: following, unknown: items.filter { value($0) == nil }.count)
    }
}
