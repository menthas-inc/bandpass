import BPModel
import Foundation

/// Spec 027 (AC-10, AC-11): the last twenty Like this requests made on this phone, as links: a name and a time, and what to
/// ask the server by when one is opened. Kept on the phone only, never synced; nothing of an answer but its words for the seed.
public final class LikeLinks: Sendable {
    private let db: Database
    private let now: Millis
    private let newId: @Sendable () -> String

    public init(_ db: Database, now: @escaping Millis = systemMillis, newId: @escaping @Sendable () -> String = LikeLinks.newId) { self.db = db; self.now = now; self.newId = newId }

    public static let keep = 20

    /// What Home counts and the Recent lists screen draws: the records an answer has named, newest first.
    public func listed() async -> AsyncStream<[LikeLink]> { await db.likes.listed() }

    public func one(_ id: String) async -> LikeLink? { await db.likes.one(id) }

    /// A press: the seed's record goes to the top. One asked before keeps its id and its words, so it stays listed while the
    /// server is asked again, and no record is ever dropped from under a screen that shows it. `id`: the screen already open
    /// (a link, looked up after its screen opened), which a seed with no record yet takes as its id. A release has no words
    /// until an answer names it; an artist's or a label's name is the phone's own.
    public func asked(_ seed: LikeSeed, id: String? = nil) async -> String {
        let keys = seed.seeds.map { "\($0.type)\($0.id)" }.joined(separator: ",")
        let at = now()
        let fresh = id ?? newId()
        return await db.transaction { d in
            let old = await d.likes.same(seed.band, keys)
            let set = seed.band > 0
            let row = LikeLink(id: old?.id ?? fresh, seeds: keys, kind: set ? "b" : (old?.kind ?? ""), bandId: seed.band, title: set ? seed.title : (old?.title ?? ""), artist: set ? "" : (old?.artist ?? ""), at: at)
            await d.likes.put(row); await d.likes.trim(Self.keep)
            return row.id
        }
    }

    /// An answer landed: the words that name the record from here on, and for a release what the server said it answered for.
    public func named(_ id: String, title: String, artist: String, what: String = "") async {
        await db.transaction { d in
            if var l = await d.likes.one(id) { l.title = title; l.artist = artist; l.kind = l.bandId > 0 ? "b" : what; await d.likes.put(l) }
        }
    }

    /// Sixteen hex characters, as the web's link ids are.
    public static func newId() -> String { (0..<8).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined() }

    /// What a record asks the server by, under its own words.
    public static func seed(_ link: LikeLink) -> LikeSeed {
        let keys = link.seeds.split(separator: ",", omittingEmptySubsequences: false).compactMap { k -> LikeSeed.SeedKey? in
            guard let t = k.first, t == "a" || t == "t", (1...16).contains(k.count - 1), k.dropFirst().allSatisfy({ $0 >= "0" && $0 <= "9" }), let id = Int64(k.dropFirst()) else { return nil }
            return LikeSeed.SeedKey(String(t), id)
        }
        return LikeSeed(title: link.title, artist: link.artist, seeds: keys, band: link.bandId, what: link.kind == "a" || link.kind == "t" ? link.kind : "")
    }
}
