import Foundation
import BPModel

/// Spec 020 slice B: Like this, asked of the server (K/feed/Like.kt).
public enum Like {
    public static func shown(_ held: LikeList?, _ screen: String) -> LikeShown {
        guard let held else { return .other }
        if held.id == screen { return .mine }
        if held.from == screen { return .moved(to: held.id) }
        return .other
    }
    public static let asking = "Finding similar…"
    public static let thin = "This one is new to Bandpass. Reading who bought it…"
    public static let looking = "Looking it up…"
    public static let notALink = "Paste a link to an album, a track, an artist or a label."
    /// A second link shared inside the half minute (S6 live pass 2026-11-19: it was dropped without a word).
    public static let sharedSoon = "One shared link every half minute. Share it again in a moment."
    /// A link shared to a phone with no token: Like this is offered nowhere on it (AC-26), so the share says why.
    public static let notConnected = "Like this needs the Bandpass server. Connect it under Sync."
    public static let miss = "Bandcamp's search did not find that page."
    public static let noReleases = "Bandcamp lists no releases for this artist or label. Paste one of their release links."
    public static let lookupFailed = "Could not look it up. Try again."
    public static let artistMiss = "Bandcamp's search did not find that artist. Paste one of their release links."
    public static let searchChanged = "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated."
    public static let buyersChanged = "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."
    public static let loggedOut = "Log in to Bandcamp, then share the link again."
    /// A seed's buyers could not be read from Bandcamp: not the same as too few of them (the audit, 2026-12-14).
    public static let buyersUnread = "Couldn't read who bought this"
    private static let keep = 200, page = 20, per = 3

    /// One press. The server is asked (`like`: the seeds and the buyers sent); for a seed it flags as thin, the first page of each of
    /// `LikeSeed.readable`'s buyer lists is read through `buyers` and the server is asked once more with the first 200 fan
    /// ids in Bandcamp's order, never `me`. The second answer's list is drawn, or the first's when the second has none, did
    /// not come, or nothing could be read (AC-9, AC-24). No fan page is ever read for this.
    public static func ask(_ seed: LikeSeed, me: Int64?,
                           like: @Sendable ([LikeSeed.SeedKey], [Int64]) async -> Liked,
                           buyers: @Sendable (String, Int64) async -> Got<[Int64]>,
                           cut: @Sendable (LikePage) -> [RecRow],
                           onThin: @Sendable () -> Void = {}) async -> LikeOutcome {
        func why(_ r: Liked) -> LikeOutcome.None {
            switch r {
            case .ok: return .notEnough
            case .refused: return .refused
            case .tooMany: return .tooMany
            case .noData: return .noData
            case .busy: return .busy
            case .away: return .away
            }
        }
        let first = await like(seed.seeds, [])
        guard case .ok(var page) = first else { return .none(why(first)) }
        if page.thin {
            onThin()
            var ids: [Int64] = [], seen = Set<Int64>()
            var unread: Failure?
            for k in seed.readable {
                switch await buyers(k.type, k.id) {
                case .ok(let v): for x in v where seen.insert(x).inserted { ids.append(x) }
                case .fail(let f): unread = f
                }
            }
            let supplied = Array(ids.filter { $0 > 0 && $0 != me }.prefix(WireLimits.maxBuyers))
            let second: Liked? = supplied.isEmpty ? nil : await like(seed.seeds, supplied)
            if case .ok(let p)? = second, !p.items.isEmpty { page = p }
            // Nothing to show at all: what went wrong on the way, rather than "not enough fans" (the extension's order: the second ask's failure, then the read's).
            if page.items.isEmpty {
                if let second, case .ok = second {} else if let second { return .none(why(second)) }
                if ids.isEmpty, let unread { return .unread(unread) }
            }
        }
        if page.items.isEmpty { return .none(.notEnough) }
        let rows = cut(page)
        return rows.isEmpty ? .none(.allYours) : .listed(LikeOutcome.Listed(rows: rows, builtAt: page.builtAt, title: page.seedTitle, artist: page.seedArtist, what: page.seedType, page: page))
    }

    /// The answer as the list's rows (AC-11, AC-8), in this order: an artist's or label's own releases out; what the person
    /// owns (`mine`) out; three a band and three a label a page of twenty; 200 kept. A row needs its band and its lead
    /// track, as 021's rows do. `taste`: the fan's scores, when the list is in that order; nil for the engine's own.
    /// shortcut: a single (type `t`) is still left out. A list row can be a track since 025 slice 4 (RecRow.type); let singles through here when they are missed.
    public static func rows(_ page: LikePage, _ seed: LikeSeed, _ mine: Set<String>, taste: [String: Int]? = nil, reversed: Bool = false) -> [RecRow] {
        let kept = page.items.filter { $0.type == "a" && $0.band > 0 && $0.track > 0 && (seed.band == 0 || ($0.band != seed.band && $0.label != seed.band)) && !mine.contains($0.key) }
        // 026 AC-8: an order is applied to the whole answer, before the caps and the cut, which both go by order.
        let ordered = taste.map { t in Taste.order(kept, reversed: reversed) { t[$0.key] } } ?? kept
        return variety(ordered).enumerated().map { i, it in
            RecRow(rank: i + 1, albumId: it.id, bandId: it.band, title: it.title, artist: it.artist, artId: it.art, trackId: it.track,
                   reason: it.k > 0 && page.looked > 0 ? "\(grouped(Int(it.k))) of \(grouped(Int(page.looked))) fans who bought it also bought this" : "Fans who bought it also bought this", isNew: false)
        }
    }

    /// Variety, page by page, as the extension's (src/recommend/model.ts `variety`): each page of twenty carries at most
    /// three from one band or one label; what a page turns away waits for the next, and a page the caps close early fills with
    /// diminishing returns. The answer's order stands in for a score, as it does there for a set walk.
    private static func variety(_ items: [LikeItem]) -> [LikeItem] {
        var score: [String: Double] = [:]
        for (i, it) in items.enumerated() { score[it.key] = 1.0 / Double(i + 1) }
        var ordered: [LikeItem] = []
        var waiting = items
        while !waiting.isEmpty && ordered.count < keep {
            var perBand: [Int64: Int] = [:], perLabel: [Int64: Int] = [:]
            var pageItems: [LikeItem] = [], later: [LikeItem] = []
            func take(_ x: LikeItem) { pageItems.append(x); perBand[x.band, default: 0] += 1; if x.label > 0 { perLabel[x.label, default: 0] += 1 } }
            for x in waiting {
                if pageItems.count < page && (perBand[x.band] ?? 0) < per && (x.label == 0 || (perLabel[x.label] ?? 0) < per) { take(x) } else { later.append(x) }
            }
            while pageItems.count < page && !later.isEmpty {
                // maxBy: the first of the best, as Kotlin's.
                var best = 0, bestV = -Double.infinity
                for (i, x) in later.enumerated() {
                    let v = score[x.key]! - log1p(Double((perBand[x.band] ?? 0) + (x.label > 0 ? perLabel[x.label] ?? 0 : 0)))
                    if v > bestV { bestV = v; best = i }
                }
                take(later.remove(at: best))
            }
            ordered += pageItems; waiting = later
        }
        return Array(ordered.prefix(keep))
    }

    /// What stands over the list or in its place (AC-25, AC-26): the press's line while it runs; why it gave no list, with
    /// Retry, over that seed's last list when there is one; else the list's age, in 006's words. `left`: the rows still shown
    /// once what was bought or wished since is out.
    public static func standing(_ l: LikeList, _ left: Int, _ now: Int64, _ zone: TimeZone = .current) -> RecStanding {
        if let a = l.asking { return RecStanding(note: a, list: !l.rows.isEmpty) }
        if let line = l.line { return RecStanding(note: line, list: !l.rows.isEmpty, retry: l.retry) }
        if left == 0 { return RecStanding(note: Like.line(.allYours), list: false) }
        return RecStanding(note: SyncLines.listNote(l.builtAt, kept: false, now: now, zone: zone), list: true)
    }

    /// The one line for a press that gave no list, in the extension's words (AC-14, AC-26, the States); a refused token's is the Sync section's own.
    public static func line(_ why: LikeOutcome.None?, online: Bool = true) -> String? {
        guard let why else { return nil }
        switch why {
        case .away: return SyncLines.away("The server did not answer.", online: online)
        case .refused: return SyncLines.statusLine(SyncState(fanId: 0, error: SyncState.refused), waiting: 0, now: 0)
        case .tooMany: return "Too many requests just now. Try again in a minute."
        case .noData: return "No data yet. The server builds it overnight."
        // The phone's own control is Like this; the extension's is Find similar.
        case .busy: return "A Like this is already running."
        case .notEnough: return "Not enough fans who bought this are in Bandpass's data yet."
        case .allYours: return "Everything similar is already yours."
        }
    }
}
