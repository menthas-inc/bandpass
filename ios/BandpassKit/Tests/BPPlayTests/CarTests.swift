import Foundation
import Testing
import BPModel
import BPLogic
@testable import BPPlay

nonisolated func feedItem(_ id: Int64, lead: Int64 = 0) -> FeedItem {
    FeedItem(key: "a\(id)", type: "a", itemId: id, bandId: 7, albumId: 0, title: "Album \(id)", artist: "Artist", artId: 55, featuredTrackId: lead, price: 0, currency: "USD", purchasable: true, preorder: false,
             supporters: 0, streamableTracks: 1, newestStoryDate: 0, kinds: "", fans: "", thumbs: "")
}
nonisolated func collectionRow(_ id: Int64, preorder: Bool = false) -> CollectionRow {
    CollectionRow(list: "owned", key: "a\(id)", type: "a", itemId: id, bandId: 7, albumId: 0, artId: 55, featuredTrackId: id * 10, title: "Album \(id)", artist: "Artist", supporters: 0, purchasable: true, preorder: preorder,
                  trackCount: 1, price: 0, currency: "USD", added: 0, position: 0, fetchedAt: 0)
}

/// LibrarySourcesTest: the car's sources from what the phone holds.
@Suite(.timeLimit(.minutes(1))) nonisolated struct LibrarySourcesTests {
    final class State: @unchecked Sendable {
        let reads = Log<String>(), searches = Log<String>(), feedOrders = Log<String>()
        let readResult = Box(LibrarySources.ReadOutcome.done(nil))
        let gate = Box<Gate?>(nil)
        let hits = Box<[SearchHit]>([])
    }
    func sources(_ s: State = State(), playlistTracks: [PlaylistTrack] = [], held: [String: Release] = [:], plays: [Int64: Int] = [:]) -> LibrarySources {
        LibrarySources(.init(
            playlists: { [PlaylistSummary(id: "p1", name: "Road trip", count: 2, lastAddedAt: 0, createdAt: 0, rank: nil)] },
            playlistTracks: { _ in playlistTracks }, heldReleases: { _ in held }, plays: { _ in plays },
            feed: { o in s.feedOrders.add(o?.rawValue ?? "nil"); return [feedItem(1, lead: 10), feedItem(2)] },
            list: { tab in tab == "owned" ? [collectionRow(1), collectionRow(2, preorder: true), collectionRow(3)] : [] },
            releaseTracks: { type, id, band in [TrackRef(bandId: band, type: type, tralbumId: id, trackId: id * 10, title: "T", artist: "A", artId: 1, album: "R")] },
            search: { q in s.searches.add(q); return s.hits.value },
            read: { tab in s.reads.add(tab); if let g = s.gate.value { _ = await g.wait() }; return s.readResult.value }))
    }
    func track(_ id: Int64, release: Int64 = 100) -> PlaylistTrack {
        PlaylistTrack(playlistId: "p1", trackId: id, bandId: 7, type: "a", tralbumId: release, title: "Song \(id)", artist: "Artist", album: "Album", artId: 55, position: Int(id), addedAt: 0, removed: false, changedAt: 0)
    }

    @Test func theFeedAndTheListsAreReleasesWithTheirLeadTrackAndPreordersAreLeftOut() async {
        let s = State(); let src = sources(s)
        #expect(await src.feed(nil) == [Library.Release(type: "a", id: 1, bandId: 7, title: "Album 1", artist: "Artist", artId: 55, lead: 10), Library.Release(type: "a", id: 2, bandId: 7, title: "Album 2", artist: "Artist", artId: 55, lead: 0)])
        _ = await src.feed(.supporters)
        #expect(s.feedOrders.all == ["nil", "Supporters"])
        #expect(await src.owned().map(\.id) == [1, 3])
        #expect(await src.wishlist().isEmpty)
    }

    // A track that can no longer play is left out of the car's list, as the phone's queue skips it.
    @Test func aPlaylistTrackThatCannotPlayIsLeftOut() async {
        var gone = release(100, limit: 3, tracks: [1, 2, 3]); gone.tracks[1].streamable = false
        let src = sources(playlistTracks: [track(1), track(2), track(3)], held: ["a100": gone], plays: [1: 3])
        #expect(await src.playlistTracks("p1").map(\.trackId) == [3])   // 1 at its limit, 2 not streamable
    }

    @Test func aPlaylistTrackKeepsItsWords() async {
        let src = sources(playlistTracks: [track(4)], held: ["a100": release(100, tracks: [4])])
        let t = await src.playlistTracks("p1").first
        #expect(t == TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 4, title: "Song 4", artist: "Artist", artId: 55, album: "Album"))
    }

    @Test func aSearchPlaysItsFirstTrackOrAlbumAndAnAlbumExpandsToItsTracks() async {
        let s = State(); let src = sources(s)
        s.hits.value = [SearchHit(kind: .artist, id: 9, name: "Band", bandId: 9, bandName: "Band", albumId: 0, artId: 0, imageId: 0),
                        SearchHit(kind: .track, id: 5, name: "Song", bandId: 7, bandName: "Band", albumId: 0, artId: 3, imageId: 0),
                        SearchHit(kind: .album, id: 6, name: "Alb", bandId: 7, bandName: "Band", albumId: 0, artId: 3, imageId: 0)]
        #expect(await src.search("song") == [TrackRef(bandId: 7, type: "t", tralbumId: 5, trackId: 5, title: "Song", artist: "Band", artId: 3)])
        s.hits.value = Array(s.hits.value.dropFirst(2))
        #expect(await src.search("alb").map(\.trackId) == [60])
        s.hits.value = [s.hits.value[0].with(kind: .label)]
        #expect(await src.search("x").isEmpty)
    }

    // CAR-07: Owned and Wishlist are read once per car session, again after a read that failed.
    @Test func aTabIsReadOncePerSessionAndAgainAfterAFailedRead() async {
        let s = State(); let src = sources(s)
        #expect(!src.begin("feed") && !src.begin("playlists"))
        #expect(src.begin("owned") && !src.reading("wishlist") && src.reading("owned"))
        #expect(!src.begin("owned"))
        await src.read("owned")
        #expect(!src.reading("owned") && !src.begin("owned") && s.reads.all == ["owned"])
        s.readResult.value = .done(.network)
        #expect(src.begin("wishlist")); await src.read("wishlist")
        #expect(src.begin("wishlist"))                                   // not read: tried again when it opens next
        s.readResult.value = .done(.spent)
        await src.read("wishlist")
        #expect(!src.begin("wishlist"))                                  // a spent read is not tried again this session
    }

    @Test func noFanOrALoggedOutReadIsTriedAgain() async {
        let s = State(); let src = sources(s)
        s.readResult.value = .noFan
        #expect(src.begin("owned")); await src.read("owned")
        #expect(src.begin("owned"))
        await src.read("owned")
        s.readResult.value = .done(.loggedOut)
        await src.read("owned"); #expect(src.begin("owned"))
    }

    @Test func aTabBeingReadSaysSo() async {
        let s = State(); let g = Gate(); s.gate.value = g; let src = sources(s)
        #expect(src.begin("wishlist"))
        let t = Task { await src.read("wishlist") }
        await blocked(g)
        #expect(src.reading("wishlist"))
        await g.release(); await t.value
        #expect(!src.reading("wishlist"))
    }
}

extension SearchHit { nonisolated func with(kind: Search.Kind) -> SearchHit { var h = self; h.kind = kind; return h } }

/// BrowseTreeTest and CarPlayTest are BPLogic's; this is what the model does with them.
@Suite(.timeLimit(.minutes(1))) @MainActor struct CarModelTests {
    let lapsed = Box(false)
    let sources = LibrarySourcesTests().sources(LibrarySourcesTests.State())
    func model(_ r: Rig, playlists: AsyncStream<[PlaylistSummary]> = AsyncStream { _ in }, sources: LibrarySources? = nil) -> CarModel {
        let l = lapsed
        return CarModel(sources: sources ?? self.sources, player: r.player, lapsed: { l.value }, playlists: playlists)
    }

    @Test func theRootHasTheFourTabsInOrderAndTheStaticTabsAgree() async {
        let m = model(Rig())
        guard case .rows(let rows) = await m.open(Library.root) else { Issue.record("no rows"); return }
        #expect(rows.map(\.id) == ["playlists", "feed", "wishlist", "owned"])
        #expect(rows.map(\.title) == ["Playlists", "Feed", "Wishlist", "Owned"])
        #expect(rows.allSatisfy { $0.browsable && !$0.playable })
        #expect(CarModel.tabs == rows)
    }

    @Test func rowsAreTitlesSubtitlesArtAndWhetherTheyOpenOrPlay() async {
        let m = model(Rig())
        guard case .rows(let feed) = await m.open("feed") else { Issue.record("no rows"); return }
        #expect(feed[0] == CarRow(id: "all|feed", title: "Play all", playable: true))
        #expect(feed[5].title == "Album 1" && feed[5].subtitle == "Artist" && feed[5].artURL == "https://f4.bcbits.com/img/a55_10.jpg" && feed[5].browsable && !feed[5].playable)
        guard case .rows(let lists) = await m.open("playlists") else { return }
        #expect(lists == [CarRow(id: "playlist:p1", title: "Road trip", subtitle: "2 tracks", browsable: true)])
    }

    @Test func aLapsedSessionSaysSoAndMakesNoCall() async {
        let s = LibrarySourcesTests.State(); let m = model(Rig(), sources: LibrarySourcesTests().sources(s))
        lapsed.value = true
        #expect(await m.open("owned") == .failed("Log in on your phone"))
        #expect(s.reads.count == 0)
        #expect(await m.play("release:a:1:7|owned") == .refused("Log in on your phone"))
        #expect(await m.voice("four tet") == .refused("Log in on your phone"))
    }

    @Test func aReleaseThatCannotBeReadSaysSo() async {
        let src = LibrarySources(.init(playlists: { [] }, playlistTracks: { _ in [] }, heldReleases: { _ in [:] }, plays: { _ in [:] }, feed: { _ in [] }, list: { _ in [] },
                                       releaseTracks: { _, _, _ in nil }, search: { _ in [] }, read: { _ in .done(nil) }))
        #expect(await model(Rig(), sources: src).open("release:a:1:7") == .failed("Couldn't open this right now"))
    }

    @Test func openingOwnedReadsItAndTellsWhenTheReadLands() async {
        let s = LibrarySourcesTests.State(); let m = model(Rig(), sources: LibrarySourcesTests().sources(s))
        var changes = m.changes().makeAsyncIterator()
        _ = await m.open("owned")
        #expect(await changes.next() == CarChange(parent: "owned", count: nil))
        #expect(s.reads.all == ["owned"])
        _ = await m.open("owned")
        #expect(s.reads.count == 1)
    }

    @Test func aPlaylistChangeIsToldToTheLevelsThatShowIt() async {
        let (stream, feed) = AsyncStream<[PlaylistSummary]>.makeStream()
        let m = model(Rig(), playlists: stream)
        var changes = m.changes().makeAsyncIterator()
        let a = [PlaylistSummary(id: "p1", name: "A", count: 3, lastAddedAt: 0, createdAt: 0, rank: nil)]
        feed.yield(a); feed.yield(a)
        #expect(await changes.next() == CarChange(parent: "playlists", count: 1))
        #expect(await changes.next() == CarChange(parent: "playlist:p1", count: 3))
        feed.yield([]); feed.yield(a)
        #expect(await changes.next() == CarChange(parent: "playlists", count: 0))   // the repeat of `a` was not told twice
    }

    @Test func aPressInTheTreeStartsItsLevelFromThatTrackWithItsSourceLine() async {
        let r = Rig(); let m = model(r)
        guard case .rows(let owned) = await m.open("owned") else { return }
        guard case .rows(let inside) = await m.open(owned[1].id) else { return }
        let played = await m.play(inside[1].id)               // after "Play from here"
        #expect(played == .started)
        await r.player.idle()
        #expect(r.player.source == "Playing from your collection" && r.player.current?.trackId == 10 && r.player.current?.origin == "car")
        #expect(await m.play("all|owned") == .started)
        #expect(r.player.queue.map(\.trackId).isEmpty == false)
    }

    @Test func playAllStartsTheListFromTheTopAsLeadTracks() async {
        let r = Rig(); let m = model(r)
        #expect(await m.play("all|feed") == .started)
        #expect(r.player.queue.map(\.trackId) == [10] && r.player.queue[0].lead && r.player.source == "Playing from your feed")
    }

    @Test func aVoiceAskPlaysTheBestMatchAndSaysWhenThereIsNone() async {
        let s = LibrarySourcesTests.State(); let r = Rig(); let m = model(r, sources: LibrarySourcesTests().sources(s))
        #expect(await m.voice("nothing") == .refused("No match for that"))
        s.hits.value = [SearchHit(kind: .track, id: 5, name: "Song", bandId: 7, bandName: "Band", albumId: 0, artId: 3, imageId: 0)]
        #expect(await m.voice("song") == .started)
        #expect(r.player.current?.trackId == 5 && r.player.source == "Playing in the car")
        #expect(await m.search("song").map(\.title) == ["Song"])
    }

    @Test func aBlankVoiceAskResumesTheLastQueueOrSaysThereIsNone() async {
        let none = Rig(); #expect(await model(none).voice("  ") == .refused("Nothing to resume yet"))
        let q = SavedQueue(source: "Playing from your feed", items: [ref(1), ref(2)], index: 1, positionMs: 5_000)
        let r = Rig(restoring: QueueRow(state: q.encode()))
        #expect(await model(r).voice("") == .started)
        #expect(r.player.current?.trackId == 2 && r.player.wantsToPlay)
    }

    @Test func nothingButATrackRefIsEverQueued() async {
        let r = Rig(); let m = model(r)
        #expect(await m.play("https://example.org/x.mp3") == .refused("Couldn't open this right now"))
        #expect(r.player.queue.isEmpty)
    }
}
