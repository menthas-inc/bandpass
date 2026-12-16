import Foundation
import Testing
import BPModel
@testable import BPPlay

/// QueueStoreTest.kt and MediaItemsTest.kt, the halves that are the player's: the queue survives a kill as ids and words only, never a URL.
@Suite nonisolated struct QueueStoreTests {
    let q = SavedQueue(source: "Your feed", items: [TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "One", artist: "Band", artId: 9), TrackRef(bandId: 8, type: "t", tralbumId: 6, trackId: 6, title: "Two", artist: "Other", artId: 10)], index: 1, positionMs: 42_000)

    @Test func roundTrips() { #expect(SavedQueue.decode(q.encode()) == q) }

    /// 021: a queue saved before a ref had an origin still decodes, and one saved with it keeps it.
    @Test func anOriginIsKeptAndAnOlderQueueStillReads() throws {
        let old = try #require(SavedQueue.decode(#"{"source":"Playing from your feed","items":[{"bandId":7,"type":"a","tralbumId":3,"trackId":5}],"index":0,"positionMs":0}"#))
        #expect(old.items[0].origin == "")
        var withOrigin = q; withOrigin.items = q.items.map { var r = $0; r.origin = Origins.forYou; return r }
        #expect(SavedQueue.decode(withOrigin.encode())?.items.first?.origin == Origins.forYou)
    }

    @Test func holdsNoUrl() { #expect(!q.encode().contains("http")) }

    @Test func aLeadAQueuedAddAnAlbumAndARadioStayThroughTheKeptQueue() throws {
        var r = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "t", artist: "x", lead: true, albumId: 9, queued: true, origin: Origins.forYou, scene: 0, sceneName: "UK bass")
        #expect(SavedQueue.decode(SavedQueue(source: "s", items: [r], index: 0, positionMs: 0).encode())?.items[0] == r)
        #expect(r.radio == nil)                       // added by hand: only passes through
        r.queued = false
        #expect(r.radio == 0)
        let older = try #require(SavedQueue.decode(#"{"source":"s","items":[{"bandId":1,"type":"a","tralbumId":2,"trackId":3}],"index":0,"positionMs":0}"#))
        #expect(older.items[0].scene == -1)
    }

    /// Only bandpass:// tracks are ever queued: anything else would make the player fetch an arbitrary URL.
    @Test func onlyTrackUrisAreRefs() {
        #expect(TrackRef.parse(TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5).uri) != nil)
        #expect(TrackRef.parse("https://example.org/x.mp3") == nil)
    }
}
