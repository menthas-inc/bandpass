import BPModel
import Foundation
import Testing
@testable import BPData

/// Home's week line (heard, hearted, bought) and History's rows, read from what the phone holds.
struct HomeStatsTests {
    let db = memoryDb()
    let week: Int64 = 1_790_000_000_000
    var weekS: Int64 { week / 1000 }

    func row(_ list: String, _ key: String, _ added: Int64, title: String? = nil) -> CollectionRow {
        CollectionRow(list: list, key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: 70, albumId: 0, artId: 9, featuredTrackId: 0, title: title ?? "C\(key)", artist: "Band", supporters: 0,
                      purchasable: true, preorder: false, trackCount: 1, price: 0, currency: "", added: added, position: 0, fetchedAt: 0)
    }

    @Test func heardCountsAlbumsOnlyFromTheWindow() async {
        await db.play.heard([Heard(key: "a1", at: week + 5), Heard(key: "t5", at: week + 5), Heard(key: "a2", at: week - 1)])
        #expect(await first(db.play.heardAlbumTimes(week)) == [week + 5])
        #expect(await first(db.play.heardAlbumCount()) == 2)
    }

    @Test func heartedIsTheWishlistsOwnDatesPlusWhatWasWishedSinceItsRead() async {
        await db.collection.upsert([row("wishlist", "a1", weekS + 10), row("wishlist", "a2", weekS - 10), row("wishlist", "a3", weekS + 10)])
        await db.mine.putAll([Mine(key: "a1", owned: false), Mine(key: "a2", owned: false), Mine(key: "a9", owned: false), Mine(key: "a4", owned: true)])
        // a3 is no longer wished; a9 was wished after the list was read. Never read: only Bandcamp's dates count.
        #expect(await first(db.collection.heartedSince(weekS)) == 1)
        await db.collection.putRead(CollectionRead(list: "wishlist", complete: true, readAt: 1))
        #expect(await first(db.collection.heartedSince(weekS)) == 2)
    }

    @Test func boughtIsTheOwnedListsOwnDatesForWhatIsStillOwned() async {
        await db.collection.upsert([row("owned", "a4", weekS + 10), row("owned", "a5", weekS + 10), row("owned", "a6", weekS - 10)])
        await db.mine.putAll([Mine(key: "a4", owned: true), Mine(key: "a6", owned: true), Mine(key: "a7", owned: true)])
        await db.collection.putRead(CollectionRead(list: "owned", complete: true, readAt: 1))
        // a7 is not in the list: hidden and private items never are, so the summary alone counts for nothing here.
        #expect(await first(db.collection.boughtSince(weekS)) == 1)
    }

    @Test func historyNamesEachHeardAlbumFromWhatThePhoneHolds() async {
        await db.play.heard([Heard(key: "a1", at: 400), Heard(key: "a2", at: 300), Heard(key: "a3", at: 200), Heard(key: "a4", at: 100), Heard(key: "t9", at: 500)])
        await db.feed.upsert([feedItem("a1")])
        await db.collection.upsert([row("owned", "a2", 0, title: "Owned two"), row("wishlist", "a2", 0, title: "Owned two")])
        await db.recs.replace([RecRow(rank: 0, albumId: 3, bandId: 30, title: "Rec three", artist: "R", artId: 33, trackId: 1, reason: "", isNew: false)])
        let rows = await first(db.play.history())
        #expect(rows.map(\.key) == ["a1", "a2", "a3", "a4"])
        #expect(rows.map(\.title) == ["Feed one", "Owned two", "Rec three", nil])
        #expect(rows.map(\.bandId) == [7, 70, 30, nil])
        #expect(rows.first?.at == 400)
    }

    func feedItem(_ key: String) -> FeedItem {
        FeedItem(key: key, type: "a", itemId: Int64(key.dropFirst())!, bandId: 7, albumId: Int64(key.dropFirst())!, title: "Feed one", artist: "F", artId: 1, featuredTrackId: 0, price: 0, currency: "", purchasable: true,
                 preorder: false, supporters: 0, streamableTracks: 1, newestStoryDate: 0, kinds: "nr", fans: "", thumbs: "")
    }
}
