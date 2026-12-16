import BPModel
import Foundation

/// Artist and label pages (feature spec item 7): one `band_details` read, kept by 010's freshness rule.
public final class BandStore: Sendable {
    private let db: Database
    private let clock: Millis
    private let fetch: Fetchers

    public init(_ db: Database, fetchers: Fetchers, clock: @escaping Millis = systemMillis) { self.db = db; self.fetch = fetchers; self.clock = clock }

    public static let dayMs: Int64 = 86_400_000
    public static let weekMs: Int64 = 7 * dayMs

    public func band(_ call: @escaping Call, _ bandId: Int64) async throws -> BandRead {
        let now = clock()
        var held: (Band, Int64)?
        if let row = await db.following.band(bandId), let b = Self.decode(row) { held = (b, row.fetchedAt) }
        if let held, now - held.1 < Self.freshFor(newestRelease: Self.newest(held.0), now: now) { return BandRead(band: held.0, failure: nil) }
        let got = await fetch.band(call, bandId)
        try Task.checkCancellation()
        switch got {
        case .ok(let b):
            await db.following.putBand(BandRow(bandId: bandId, projection: (try? JSONEncoder().encode(b)).flatMap { String(data: $0, encoding: .utf8) } ?? "", fetchedAt: now))
            return BandRead(band: b, failure: nil)
        case .fail(let f): return BandRead(band: held?.0, failure: f)
        }
    }

    public static func newest(_ b: Band) -> Int64 { b.releases.map(\.releasedAt).max() ?? 0 }
    /// 010's rule: a band that released inside ninety days is read again after a day, any other after a week.
    public static func freshFor(newestRelease: Int64, now: Int64) -> Int64 { newestRelease > 0 && now / 1000 - newestRelease < 90 * 86_400 ? dayMs : weekMs }
    public static func decode(_ row: BandRow) -> Band? { try? JSONDecoder().decode(Band.self, from: Data(row.projection.utf8)) }
}
