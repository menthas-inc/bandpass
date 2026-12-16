import Foundation
import Testing
import BPModel
@testable import BPLogic

/// BrowseTreeTest.kt: AC-31: four tabs, Playlists first; each opens to playable tracks, at most a hundred items a level.
@Suite struct BrowseTreeTests {
    static func ref(_ id: Int64, release: Int64 = 100) -> TrackRef { TrackRef(bandId: 7, type: "a", tralbumId: release, trackId: id, title: "Song \(id)", artist: "Artist", artId: 55, album: "Album \(release)") }
    static let releases = (1...150).map { Library.Release(type: "a", id: Int64($0), bandId: 7, title: "Album \($0)", artist: "Artist", artId: 55, lead: Int64($0) * 1000) }

    final class Fake: Library.Sources, @unchecked Sendable {
        let lock = NSLock()
        var searches = 0, reading = false, emptyPlaylists = false, releaseTracksNil = false, searchAnswers: [[TrackRef]]? = nil
        func playlists() async -> [PlaylistSummary] { emptyPlaylists ? [] : [PlaylistSummary(id: "p1", name: "Road trip", count: 2, lastAddedAt: 0, createdAt: 0, rank: nil)] }
        func playlistTracks(_ id: String) async -> [TrackRef] { id == "p1" ? [BrowseTreeTests.ref(1), BrowseTreeTests.ref(2)] : [] }
        func feed(_ order: Order?) async -> [Library.Release] { order == nil ? BrowseTreeTests.releases : BrowseTreeTests.releases.reversed() }
        func owned() async -> [Library.Release] { Array(BrowseTreeTests.releases.prefix(3)) }
        func wishlist() async -> [Library.Release] { [] }
        func releaseTracks(type: String, id: Int64, bandId: Int64) async -> [TrackRef]? { releaseTracksNil ? nil : [BrowseTreeTests.ref(10, release: id), BrowseTreeTests.ref(11, release: id)] }
        func search(_ query: String) async -> [TrackRef] {
            lock.withLock {
                searches += 1
                if let a = searchAnswers { return a[min(searches - 1, a.count - 1)] }
                return [BrowseTreeTests.ref(42)]
            }
        }
        func reading(_ tab: String) -> Bool { reading }
    }
    let sources = Fake()
    var library: Library { Library(sources) }
    func ids(_ lib: Library, _ parent: String, page: Int = 0, size: Int = 500) async -> [String] { await lib.children(parent, page: page, pageSize: size).map(\.id) }
    func titles(_ nodes: [CarNode]) -> [String] { nodes.map { $0.title ?? "" } }

    /// The audit, 2026-12-14: a search lost to the connection answers nothing, and the same words asked again search again.
    @Test func anEmptySearchIsNotKept() async {
        let s = Fake(); s.searchAnswers = [[], [BrowseTreeTests.ref(42)]]
        let flaky = Library(s)
        #expect(await flaky.search("four tet").count == 0)
        #expect(await flaky.search("four tet").count == 1)
        #expect(s.searches == 2)
    }

    // The person, 2026-11-04: an add in the car left the old counts on the car's playlist page.
    @Test func aPlaylistChangeRefreshesTheListAndEachPlaylist() {
        let changed = Library.changed([PlaylistSummary(id: "p1", name: "A", count: 3, lastAddedAt: 0, createdAt: 0, rank: nil), PlaylistSummary(id: "p2", name: "B", count: 0, lastAddedAt: 0, createdAt: 0, rank: nil)])
        #expect(changed.map { "\($0.0)=\($0.1)" } == ["playlists=2", "playlist:p1=3", "playlist:p2=0"])
    }

    @Test func theRootHasFourTabsInOrder() async {
        let lib = library
        #expect(await ids(lib, Library.root) == ["playlists", "feed", "wishlist", "owned"])
        let root = await lib.children(Library.root, page: 0, pageSize: 10)
        #expect(titles(root) == ["Playlists", "Feed", "Wishlist", "Owned"])
        #expect(root.allSatisfy { $0.browsable && !$0.playable })
    }

    @Test func aLevelHoldsAtMostAHundredAndPagesWithinThem() async {
        let lib = library
        #expect(await ids(lib, "feed").count == 100)
        #expect(await ids(lib, "feed", page: 3, size: 30).count == 10)
        #expect(await ids(lib, "feed", page: 4, size: 30).isEmpty)
    }

    @Test func aReleaseOpensToPlayableTracksThatKnowWhereTheyCameFrom() async {
        let lib = library
        let release = await lib.children("owned", page: 0, pageSize: 10)[1]
        #expect(release.browsable)
        let tracks = Array(await lib.children(release.id, page: 0, pageSize: 10).dropFirst())    // after Play from here
        #expect(tracks.map { $0.ref?.trackId } == [10, 11])
        #expect(tracks.map { $0.ref?.origin } == [Origins.car, Origins.car])                     // a play started in the car says so
        #expect(tracks.allSatisfy { $0.playable })
        // A press on one queues its siblings from there, with their words.
        let queued = await lib.queueFor(tracks[1].id)
        #expect(queued?.1 == 1)
        #expect(queued?.0[1].title == "Song 11")
    }

    @Test func aPlaylistOpensToItsTracks() async {
        let lib = library
        let p = await lib.children("playlists", page: 0, pageSize: 10)
        #expect(p.count == 1); #expect(p[0].title == "Road trip"); #expect(p[0].subtitle == "2 tracks")
        #expect(await lib.children(p[0].id, page: 0, pageSize: 10).map { $0.ref?.trackId } == [1, 2])
    }

    // ---- The person's car feedback, 2026-11-03 ----

    @Test func theFeedOffersPlayAllThenItsOtherOrdersAndEachOpensTheFeedThatWay() async {
        let lib = library
        let top = await lib.children("feed", page: 0, pageSize: 5)
        #expect(titles(top) == ["Play all", "By fans you follow", "By supporters", "By release date", "Random"])
        #expect(top[0].playable && !top[0].browsable)
        #expect(top.dropFirst().prefix(3).allSatisfy { $0.browsable })
        let bySupporters = await lib.children(top[2].id, page: 0, pageSize: 3)
        #expect(bySupporters.first?.title == "Play all")
        #expect(bySupporters[1].title == "Album 150")
    }

    // The person, 2026-11-03: a row that plays on a tap can no longer open; the arrow opens the album, play has rows of its own.
    @Test func aReleaseOpensToPlayFromHereThenItsTracks() async {
        let lib = library
        let r = await lib.children("owned", page: 0, pageSize: 10)[2]
        #expect(r.title == "Album 2")
        #expect(r.browsable && !r.playable)
        let inside = await lib.children(r.id, page: 0, pageSize: 10)
        #expect(inside.first?.title == "Play from here")
        #expect(inside.dropFirst().map { $0.ref?.trackId } == [10, 11])
        let queued = await lib.queueFor(inside[0].id)
        #expect(queued?.1 == 0)
        #expect(queued?.0.map { $0.ref?.trackId } == [2000, 3000])
        #expect(queued?.0.first?.title == "Album 2")
    }

    @Test func playAllPlaysTheListFromTheTopInItsOrder() async {
        let lib = library
        let all = await lib.children("feed:Supporters", page: 0, pageSize: 1)
        #expect(all.count == 1)
        #expect(await lib.queueFor(all[0].id)?.0.first?.ref?.trackId == 150_000)
        let owned = await lib.children("owned", page: 0, pageSize: 1)
        #expect(await lib.queueFor(owned[0].id)?.0.map { $0.ref?.trackId } == [1000, 2000, 3000])
    }

    // On the head unit a release's play failed: naming its queue parsed "release:…" as a URL and threw.
    @Test func aQueueIsNamedByItsList() async {
        let lib = library
        #expect(await lib.sourceOf(lib.children("owned", page: 0, pageSize: 1)[0].id) == "Playing from your collection")
        #expect(await lib.sourceOf(lib.children("feed:Supporters", page: 0, pageSize: 1)[0].id) == "Playing from your feed")
        let inside = await lib.children(lib.children("owned", page: 0, pageSize: 2)[1].id, page: 0, pageSize: 1)
        #expect(inside.count == 1)
        #expect(await lib.sourceOf(inside[0].id) == "Playing from your collection")
        // A track pressed in the car names its list through its `in`; a playlist says its own name.
        let p = await lib.children("playlists", page: 0, pageSize: 1)[0]
        let t = await lib.children(p.id, page: 0, pageSize: 1)[0]
        #expect(await lib.sourceOf(t.id) == "Playing Road trip")
        #expect(await lib.sourceOf("bandpass://track/7/a/1/2") == "Playing in the car")
    }

    @Test func anEmptyListBeingReadSaysSo() async {
        let s = Fake(); s.reading = true
        let note = await Library(s).children("wishlist", page: 0, pageSize: 10)
        #expect(note.count == 1); #expect(note[0].title == "Reading your wishlist…")
    }

    @Test func anEmptyListSaysWhyInsteadOfShowingNothing() async {
        let note = await library.children("wishlist", page: 0, pageSize: 10)
        #expect(note.count == 1); #expect(note[0].title == "Nothing here yet.")
        #expect(!note[0].playable && !note[0].browsable)
    }

    @Test func noPlaylistsSaysHowToMakeOne() async {
        let s = Fake(); s.emptyPlaylists = true
        let none = await Library(s).children("playlists", page: 0, pageSize: 10)
        #expect(none.count == 1); #expect(none[0].title == "No playlists yet. Make one on your phone.")
    }

    @Test func aHugePageAsksForNothingRatherThanFailing() async {
        #expect(await ids(library, "feed", page: Int.max, size: Int.max).isEmpty)
    }

    @Test func anUnknownParentHasNothingAndAVoiceSearchPlaysTheBestMatch() async {
        let lib = library
        #expect(await ids(lib, "release:x").isEmpty)
        #expect(await ids(lib, "nonsense").isEmpty)
        let found = await lib.search("anything")
        #expect(found.map { $0.ref?.trackId } == [42])
        #expect(!found[0].browsable)
    }

    @Test func oneSearchIsOneCallHoweverManyTimesTheCarAsksAndTooShortIsNone() async {
        let s = Fake(); let lib = Library(s)
        _ = await lib.search("four tet"); _ = await lib.search("four tet"); _ = await lib.search(" four tet ")
        #expect(s.searches == 1)
        #expect(await lib.search("f").isEmpty)
        #expect(s.searches == 1)
    }

    @Test func aReleaseThatCannotBeReadSaysSoRatherThanLookingEmpty() async {
        let s = Fake(); s.releaseTracksNil = true
        #expect(await Library(s).childrenOrNull("release:a:1:7", page: 0, pageSize: 10) == nil)
        #expect(await library.childrenOrNull("release:a:1:7", page: 0, pageSize: 10)?.count == 2)
    }

    /// The id of a tree track carries its level in `?in=`, which TrackRef.parse alone does not read.
    @Test func aTreeIdKeepsItsLevelAndStillNamesItsTrack() async {
        let lib = library
        let r = await lib.children("owned", page: 0, pageSize: 10)[1]
        let t = await lib.children(r.id, page: 0, pageSize: 10)[1]
        #expect(t.id.hasPrefix("bandpass://track/7/a/1/10?in="))
        #expect(Library.trackRef(id: t.id)?.trackId == 10)
        #expect(Library.level(of: t.id) == r.id)
        #expect(Library.trackRef(id: "https://example.org/x") == nil)
    }
}
