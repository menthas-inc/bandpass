import BPModel
import Foundation

/// The Collection's shelves (039 AC-38): keys only, so a shelf is drawn from the rows the page already holds.
public struct CollectionShelves: Equatable, Sendable {
    public struct Artist: Equatable, Sendable { public var bandId: Int64, name: String, count: Int }
    public var recent: [String] = [], never: [String] = [], whole: [String] = []
    public var years: [(year: Int, keys: [String])] = []
    public var artists: [Artist] = []
    public init() {}
    public static func == (a: Self, b: Self) -> Bool {
        a.recent == b.recent && a.never == b.never && a.whole == b.whole && a.artists == b.artists && a.years.map(\.year) == b.years.map(\.year) && a.years.map(\.keys) == b.years.map(\.keys)
    }
    public static let shelf = 30

    /// `rows` in purchase order, newest first. A shelf holds thirty; `artists` is all of them, most bought first.
    public static func make(_ rows: [CollectionRow], heard: Set<String>, calendar: Calendar = .current) -> CollectionShelves {
        var s = CollectionShelves()
        s.recent = rows.prefix(shelf).map(\.key)
        s.never = Array(stable(rows.filter { !Ranking.heard($0.key, $0.albumId, heard) }.map(\.key), salt: "").prefix(shelf))
        s.whole = rows.filter { $0.type == "a" }.prefix(shelf).map(\.key)
        var byYear: [Int: [String]] = [:], order: [Int] = []
        for r in rows where r.added > 0 {
            let y = calendar.component(.year, from: Date(timeIntervalSince1970: Double(r.added)))
            if byYear[y] == nil { order.append(y) }
            byYear[y, default: []].append(r.key)
        }
        s.years = order.sorted(by: >).map { y in (y, Array(stable(byYear[y] ?? [], salt: "\(y)").prefix(shelf))) }
        s.artists = artists(rows)
        return s
    }

    /// By band, most bought first; a tie keeps the band bought from most recently first.
    public static func artists(_ rows: [CollectionRow]) -> [Artist] {
        var seen: [Int64: Int] = [:], out: [Artist] = []
        for r in rows where r.bandId > 0 {
            if let i = seen[r.bandId] { out[i].count += 1 } else { seen[r.bandId] = out.count; out.append(Artist(bandId: r.bandId, name: r.artist, count: 1)) }
        }
        return out.enumerated().sorted { $0.element.count != $1.element.count ? $0.element.count > $1.element.count : $0.offset < $1.offset }.map(\.element)
    }

    /// A mix that is the same each time for the same keys and salt (FNV-1a), whatever order they come in.
    public static func stable(_ keys: [String], salt: String) -> [String] {
        func h(_ k: String) -> UInt64 { (salt + "\u{1}" + k).utf8.reduce(14_695_981_039_346_656_037) { ($0 ^ UInt64($1)) &* 1_099_511_628_211 } }
        return keys.map { (h($0), $0) }.sorted { $0.0 != $1.0 ? $0.0 < $1.0 : $0.1 < $1.1 }.map(\.1)
    }
}

/// Where a playlist's row goes, by a drag onto another row and by its menu: one rule for both, so Move down does what a drag does (039 AC-17).
public enum PlaylistMove {
    case up, down, top
    /// The place `from` moves to, or nil where nothing moves.
    public static func target(_ m: PlaylistMove, from i: Int, of count: Int) -> Int? {
        guard (0..<count).contains(i) else { return nil }
        let to: Int
        switch m { case .up: to = i - 1; case .down: to = i + 1; case .top: to = 0 }
        return to < count ? drop(from: i, onto: to) : nil
    }
    /// Dropped on the row `to`, it takes that row's place.
    public static func drop(from i: Int, onto to: Int) -> Int? { i == to || i < 0 || to < 0 ? nil : to }
}
