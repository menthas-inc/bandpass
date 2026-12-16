import Foundation
import Testing
import BPModel
@testable import BPLogic

/// HomeStatsTest.kt: Home's week line (heard, hearted, bought) and History's rows, read from what the phone holds (plain arrays here, where Android had a Room database).
@Suite struct HomeStatsTests {
    let week: Int64 = 1_790_000_000_000
    var weekS: Int64 { week / 1000 }

    func row(_ list: String, _ key: String, _ added: Int64, title: String? = nil) -> CollectionRow {
        CollectionRow(list: list, key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: 70, albumId: 0, artId: 9, featuredTrackId: 0, title: title ?? "C\(key)", artist: "Band",
                      supporters: 0, purchasable: true, preorder: false, trackCount: 1, price: 0, currency: "", added: added, position: 0, fetchedAt: 0)
    }

    @Test func heardCountsAlbumsOnlyFromTheWindow() {
        let heard = [Heard(key: "a1", at: week + 5), Heard(key: "t5", at: week + 5), Heard(key: "a2", at: week - 1)]
        #expect(HomeStats.heardAlbumTimes(heard, after: week) == [week + 5])
        #expect(HomeStats.heardAlbumCount(heard) == 2)
    }

    @Test func heartedIsTheWishlistsOwnDatesPlusWhatWasWishedSinceItsRead() {
        let rows = [row("wishlist", "a1", weekS + 10), row("wishlist", "a2", weekS - 10), row("wishlist", "a3", weekS + 10)]
        let mine = [Mine(key: "a1", owned: false), Mine(key: "a2", owned: false), Mine(key: "a9", owned: false), Mine(key: "a4", owned: true)]
        // a3 is no longer wished; a9 was wished after the list was read. Never read: only Bandcamp's dates count.
        #expect(HomeStats.heartedSince(rows, mine, reads: [], afterS: weekS) == 1)
        #expect(HomeStats.heartedSince(rows, mine, reads: [CollectionRead(list: "wishlist", complete: true, readAt: 1)], afterS: weekS) == 2)
    }

    @Test func boughtIsTheOwnedListsOwnDatesForWhatIsStillOwned() {
        let rows = [row("owned", "a4", weekS + 10), row("owned", "a5", weekS + 10), row("owned", "a6", weekS - 10)]
        let mine = [Mine(key: "a4", owned: true), Mine(key: "a6", owned: true), Mine(key: "a7", owned: true)]
        // a7 is not in the list: hidden and private items never are, so the summary alone counts for nothing here.
        #expect(HomeStats.boughtSince(rows, mine, afterS: weekS) == 1)
    }

    @Test func historyNamesEachHeardAlbumFromWhatThePhoneHolds() {
        let heard = [Heard(key: "a1", at: 400), Heard(key: "a2", at: 300), Heard(key: "a3", at: 200), Heard(key: "a4", at: 100), Heard(key: "t9", at: 500)]
        var f = feedItem("a1", 0); f.title = "Feed one"; f.bandId = 7; f.artist = "F"; f.artId = 1
        let owned = [row("owned", "a2", 0, title: "Owned two"), row("wishlist", "a2", 0, title: "Owned two")]
        let recs = [RecRow(rank: 0, albumId: 3, bandId: 30, title: "Rec three", artist: "R", artId: 33, trackId: 1, reason: "", isNew: false)]
        let rows = HomeStats.history(heard: heard, feed: [f], collection: owned, recs: recs)
        #expect(rows.map(\.key) == ["a1", "a2", "a3", "a4"])
        #expect(rows.map(\.title) == ["Feed one", "Owned two", "Rec three", nil])
        #expect(rows.map(\.bandId) == [7, 70, 30, nil])
        #expect(rows.first?.at == 400)
    }

    @Test func theWeekLineIsOneValue() {
        let starts = Weeks.starts(week, zone: TimeZone(identifier: "UTC")!, locale: Locale(identifier: "en_GB"))
        let w = HomeStats.week(heardTimes: [week - 1], hearted: 2, bought: 1, starts: starts, zone: TimeZone(identifier: "UTC")!, locale: Locale(identifier: "en_US"))
        #expect(w.hearted == 2 && w.bought == 1); #expect(w.perWeek.count == 14); #expect(w.perWeek.reduce(0, +) == 1)
    }
}
