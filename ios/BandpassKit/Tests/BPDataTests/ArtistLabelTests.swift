import BPModel
import Foundation
import Testing
@testable import BPData

/// Artist and label pages (feature spec item 7, AC-13): one band_details read, kept by 010's freshness rule.
struct ArtistLabelTests {
    let db = memoryDb()
    let now = Cell<Int64>(1_790_000_000_000)
    let calls = Counter()
    let artist: Int64 = 1_349_082_205
    // The fixture's newest release is 2026-09-04 (1,788,480,000 s); at 2026-09-21 it is recent.
    var band: Band { Band(id: artist, name: "Artist", location: "", imageId: 0, kind: .artist, roster: [], releases: [BandRelease(key: "a1", type: "a", id: 1, title: "R", artist: "Artist", artId: 0, bandId: artist, releasedAt: 1_788_480_000)]) }
    var store: BandStore {
        let calls = calls, now = now, band = band
        return BandStore(db, fetchers: Fetchers(band: { _, _ in calls.next(); return .ok(band) }), clock: { now.value })
    }
    let call: Call = { _ in .fail(.network) }

    @Test func aBandIsReadOnceAndKeptWhileFresh() async throws {
        let s = store
        let b = try #require(try await s.band(call, artist).band)
        #expect(b.id == artist)
        #expect(calls.value == 1)
        now.value += 3_600_000
        _ = try await s.band(call, artist)
        #expect(calls.value == 1)
    }

    @Test func aBandWithARecentReleaseIsFreshForADayAnOlderOneForAWeek() async throws {
        let s = store
        _ = try await s.band(call, artist)
        now.value = 1_790_000_000_000 + 86_400_000 + 1
        _ = try await s.band(call, artist)
        #expect(calls.value == 2)
        #expect(BandStore.freshFor(newestRelease: 0, now: now.value) == BandStore.weekMs)
    }

    @Test func aFailedReadKeepsTheHeldPage() async throws {
        let calls = calls, now = now, band = band
        let up = Cell(true)
        let s = BandStore(db, fetchers: Fetchers(band: { _, _ in calls.next(); return up.value ? .ok(band) : .fail(.network) }), clock: { now.value })
        _ = try await s.band(call, artist)
        now.value += 8 * 86_400_000
        up.value = false
        let r = try await s.band(call, artist)
        // Stale but held: drawn with the failure line, not lost.
        #expect(r.band != nil)
        #expect(r.failure == .network)
    }
}
