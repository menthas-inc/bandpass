import BPModel
import Foundation
import Testing
@testable import BPData

func track(_ id: Int64) -> TrackRef { TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: id, title: "Song \(id)", artist: "Artist", artId: 55, album: "Album") }

/// Feature spec item 15, AC-27, AC-28: Bandpass's own playlists and the top three.
struct PlaylistsTests {
    let db = memoryDb()
    let now = Cell<Int64>(1_000)
    let ids = Counter()
    var lists: Playlists { let now = now, ids = ids; return Playlists(db, clock: { now.value }, newId: { "p\(ids.next() + 1)" }) }
    func names(_ l: Playlists) async -> [String] { await first(l.all()).map(\.name) }
    func top(_ l: Playlists) async -> [String] { await first(l.topThree()).map(\.name) }
    func tracks(_ l: Playlists, _ id: String) async -> [Int64] { await first(l.tracks(id)).map(\.trackId) }
    func tick() { now.value += 1 }

    @Test func aNewPlaylistTakesItsFirstTrackAndATrackTogglesInAndOut() async throws {
        let lists = lists
        let id = try #require(await lists.create("Road trip", first: [track(1)]))
        #expect(await tracks(lists, id) == [1])
        #expect(!(await lists.toggle(id, [track(2)])).isEmpty)
        #expect((await lists.toggle(id, [track(1)])).isEmpty)
        #expect(await tracks(lists, id) == [2])
        #expect(await first(lists.all()).first?.count == 1)
    }

    @Test func anAlbumGoesInWholeAndComesOutWholeOnceAllOfItIsThere() async throws {
        let lists = lists
        let id = try #require(await lists.create("Road trip", first: [track(2)]))
        #expect(await lists.toggle(id, [track(1), track(2), track(3)]) == [1, 3])
        #expect(await tracks(lists, id) == [2, 1, 3])
        #expect(await first(lists.holding([1, 2, 3])) == [id: 3])
        #expect((await lists.toggle(id, [track(1), track(2), track(3)])).isEmpty)
        #expect((await tracks(lists, id)).isEmpty)
    }

    @Test func theTopThreeFollowsRecencyAndAnAddToAFullTopThreeReplacesTheLeastRecent() async throws {
        let lists = lists
        let a = try #require(await lists.create("A")); tick()
        let b = try #require(await lists.create("B")); tick()
        _ = try #require(await lists.create("C")); tick()
        let d = try #require(await lists.create("D")); tick()
        #expect(await top(lists) == ["B", "C", "D"])
        _ = await lists.toggle(a, [track(1)]); tick()
        #expect(await top(lists) == ["A", "C", "D"])
        _ = await lists.toggle(b, [track(1)]); tick()
        #expect(await top(lists) == ["A", "B", "D"])
        #expect(await names(lists) == ["A", "B", "D", "C"])
        // A removal is not an add: the three stay.
        _ = await lists.toggle(d, [track(9)]); tick()
        _ = await lists.toggle(a, [track(1)]); tick()
        #expect(await top(lists) == ["A", "B", "D"])
    }

    // The person, 2026-11-04: pressing slot 2 in the car checked slot 1, because the add moved that playlist to the front.
    @Test func anAddToOneOfTheThreeLeavesEverySlotWhereItWas() async throws {
        let lists = lists
        _ = try #require(await lists.create("A")); tick()
        let b = try #require(await lists.create("B")); tick()
        _ = try #require(await lists.create("C")); tick()
        let before = await top(lists)
        _ = await lists.toggle(b, [track(1)]); tick()
        #expect(await top(lists) == before)
    }

    @Test func aDragPinsTheTopThreeAndRecencyNoLongerMovesIt() async throws {
        let lists = lists
        let a = try #require(await lists.create("A")); tick()
        let b = try #require(await lists.create("B")); tick()
        let c = try #require(await lists.create("C")); tick()
        let d = try #require(await lists.create("D")); tick()
        await lists.pin([a, d, b]); tick()
        #expect(await top(lists) == ["A", "D", "B"])
        _ = await lists.toggle(c, [track(1)]); tick()
        _ = try #require(await lists.create("E")); tick()
        #expect(await top(lists) == ["A", "D", "B"])
        // Below the three, the rest still read by recency.
        #expect(await names(lists) == ["A", "D", "B", "E", "C"])
        await lists.pin([c, a, d])
        #expect(await top(lists) == ["C", "A", "D"])
        #expect(await first(lists.topThree()).first?.id == c)
    }

    @Test func aDragListingTheSameOneTwiceStillPinsThreeDistinct() async throws {
        let lists = lists
        let a = try #require(await lists.create("A")); tick()
        let b = try #require(await lists.create("B")); tick()
        let c = try #require(await lists.create("C")); tick()
        _ = try #require(await lists.create("D")); tick()
        await lists.pin([a, a, b, c])
        #expect(await top(lists) == ["A", "B", "C"])
        let ranks = await db.playlists.playlists().filter { !$0.deleted }.reduce(into: [String: Int]()) { if let r = $1.rank { $0[$1.name] = r } }
        #expect(ranks == ["A": 0, "B": 1, "C": 2])
    }

    @Test func renameReorderAndDelete() async throws {
        let lists = lists
        let id = try #require(await lists.create("Road trip", first: [track(1), track(2), track(3)]))
        await lists.rename(id, "  Drive  ")
        #expect(await names(lists) == ["Drive"])
        await lists.moveTrack(id, from: 0, to: 2)
        #expect(await tracks(lists, id) == [2, 3, 1])
        await lists.delete(id)
        #expect((await first(lists.all())).isEmpty)
        #expect((await first(lists.holding([1, 2, 3]))).isEmpty)
    }

    @Test func aBlankNameIsRefused() async {
        let lists = lists
        #expect(await lists.create("   ") == nil)
        #expect((await first(lists.all())).isEmpty)
    }

    // ---- 006 slice D (AC-27): a delete and a removal are kept as marks for the sync, and nothing the app draws shows them. ----

    @Test func aDeleteAndARemovalLeaveMarks_andNothingShowsThem() async throws {
        let lists = lists
        let a = try #require(await lists.create("A", first: [track(1), track(2)])), b = try #require(await lists.create("B", first: [track(1)]))
        now.value = 2_000
        _ = await lists.toggle(a, [track(2)]); await lists.delete(b)
        #expect(await names(lists) == ["A"]); #expect(await tracks(lists, a) == [1])
        #expect(await first(lists.all()).single?.count == 1); #expect(await first(lists.holding([1, 2])) == [a: 1])
        let exported = await lists.export()
        #expect(!exported.contains("\"B\"")); #expect(!exported.contains("Song 2"))
        let (ps, ts) = await lists.changedSince(afterMs: 1_500)
        #expect(ps.sorted { $0.id < $1.id }.map { [$0.id: $0.deleted] } == [[a: false], [b: true]])
        #expect(ts.map { "\($0.playlistId)/\($0.trackId)/\($0.removed)" } == ["\(a)/2/true"])
        // A deleted playlist takes no name and no track, and its id is not handed to an import.
        await lists.rename(b, "Back"); #expect((await lists.toggle(b, [track(9)])).isEmpty); #expect(await names(lists) == ["A"])
        #expect(await lists.import(#"{"version":1,"playlists":[{"id":"\#(b)","name":"B again","tracks":[]}]}"#) == 1)
        let again = try #require(await first(lists.all()).first { $0.name == "B again" })
        #expect(again.id != b)                                                           // a deleted playlist's id is never taken again
        #expect(await db.playlists.raw(b)?.deleted == true)
        #expect(await lists.changedSince(afterMs: 0).lists.filter { $0.id == b }.count == 1); #expect(await names(lists).sorted() == ["A", "B again"])
        // Added again: the mark goes.
        now.value = 3_000; _ = await lists.toggle(a, [track(2)])
        #expect(await tracks(lists, a) == [1, 2])
        #expect(await lists.changedSince(afterMs: 2_500).tracks.map(\.removed) == [false])
    }

    @Test func onlyWhatChangedIsStampedForTheSync() async throws {
        let lists = lists
        let a = try #require(await lists.create("A", first: [track(1), track(2), track(3)])), b = try #require(await lists.create("B")), c = try #require(await lists.create("C"))
        now.value = 2_000; await lists.moveTrack(a, from: 2, to: 1)
        #expect(await lists.changedSince(afterMs: 1_500).tracks.map(\.trackId).sorted() == [2, 3])
        now.value = 3_000; await lists.pin([b])
        #expect(await lists.changedSince(afterMs: 2_500).lists.map(\.id) == [b])
        now.value = 4_000; await lists.pin([b, c])
        #expect(await lists.changedSince(afterMs: 3_500).lists.map(\.id) == [c])
    }

    func theirs(_ id: String, _ name: String, deleted: Bool = false) -> Playlist { Playlist(id: id, name: name, createdAt: 5, updatedAt: 0, lastAddedAt: 5, rank: nil, deleted: deleted) }
    func theirTrack(_ list: String, _ id: Int64, removed: Bool = false) -> PlaylistTrack {
        PlaylistTrack(playlistId: list, trackId: id, bandId: 7, type: "a", tralbumId: 100, title: "Song \(id)", artist: "Artist", album: "Album", artId: 55, position: Int(id), addedAt: 5, removed: removed)
    }

    @Test func rowsFromAnotherDeviceAreTakenAndNeverSentBack() async {
        let lists = lists
        now.value = 9_000
        var odd = theirTrack("x", 1); odd.title = "Song\u{202E} 1\n"
        await lists.merge(lists: [theirs("x", "Theirs\u{202E}"), theirs("gone", "Gone", deleted: true)], tracks: [odd, theirTrack("x", 2, removed: true), theirTrack("nowhere", 3), theirTrack("gone", 4)], startedAt: 9_000)
        #expect(await names(lists) == ["Theirs"])
        let held = await first(lists.tracks("x"))
        #expect(held.map(\.trackId) == [1] && held.map(\.title) == ["Song 1"])
        let all = await lists.changedSince(afterMs: 0)
        #expect(all.lists.filter { $0.updatedAt > 0 }.isEmpty && all.tracks.filter { $0.changedAt > 0 }.isEmpty)
        let some = await lists.changedSince(afterMs: 1)
        #expect(some.lists.count + some.tracks.count == 0)
    }

    @Test func aRowChangedHereSinceTheSyncBeganIsLeft_butADeleteAlwaysLands() async throws {
        let lists = lists
        let a = try #require(await lists.create("Mine", first: [track(1)])), b = try #require(await lists.create("Other", first: [track(1)]))
        now.value = 5_000; await lists.rename(a, "Mine, renamed"); _ = await lists.toggle(a, [track(2)])
        await lists.merge(lists: [theirs(a, "Theirs"), theirs(b, "Other", deleted: true)], tracks: [theirTrack(a, 2, removed: true), theirTrack(a, 1, removed: true), theirTrack(b, 7)], startedAt: 4_000)
        #expect(await names(lists) == ["Mine, renamed"])                                  // changed at 5,000, after the sync began at 4,000
        #expect(await tracks(lists, a) == [2])                                            // track 2 was added here since; track 1 was not touched and is removed
        await lists.merge(lists: [theirs(a, "Theirs")], tracks: [], startedAt: 6_000)
        #expect(await names(lists) == ["Theirs"])
        // Their delete lands even on a playlist changed here since the sync began.
        let c = try #require(await lists.create("Gone soon", first: [track(5)])); now.value = 6_000; await lists.rename(c, "Gone soon too")
        await lists.merge(lists: [theirs(c, "Gone soon", deleted: true)], tracks: [], startedAt: 5_500)
        #expect(!(await names(lists)).contains("Gone soon too")); #expect(await db.playlists.raw(c)?.deleted == true); #expect((await tracks(lists, c)).isEmpty)
        // Deleted here stays deleted, whatever arrives for it.
        now.value = 7_000; await lists.delete(a); await lists.merge(lists: [theirs(a, "Back")], tracks: [theirTrack(a, 9)], startedAt: 8_000)
        #expect(await names(lists) == []); #expect((await tracks(lists, a)).isEmpty)
    }
}

extension Array { var single: Element? { count == 1 ? first : nil } }

/// AC-29: playlists exist nowhere else, so they go out to a file and come back from one.
struct PlaylistExportTests {
    let here = memoryDb(), there = memoryDb()

    @Test func aRoundTripKeepsNamesOrderAndWords() async throws {
        let mine = Playlists(here)
        let id = try #require(await mine.create("Road trip", first: [track(3), track(1)]))
        _ = await mine.create("Empty")
        let file = await mine.export()

        let theirs = Playlists(there)
        #expect(await theirs.import(file) == 2)
        let back = try #require(await first(theirs.all()).first { $0.name == "Road trip" })
        // The id travels with it, so a later sync can match the same playlist on both sides.
        #expect(back.id == id)
        #expect(await first(theirs.tracks(back.id)).map(\.trackId) == [3, 1])
        #expect(await first(theirs.tracks(back.id)).first?.title == "Song 3")
    }

    @Test func anImportAddsOnlyNamesNotPresent() async throws {
        let mine = Playlists(here)
        _ = await mine.create("Road trip", first: [track(1)])
        _ = await mine.create("Night", first: [track(2)])
        let file = await mine.export()

        let theirs = Playlists(there)
        _ = await theirs.create("Road trip", first: [track(9)])
        #expect(await theirs.import(file) == 1)
        #expect(Set(await first(theirs.all()).map(\.name)) == ["Road trip", "Night"])
        let road = try #require(await first(theirs.all()).first { $0.name == "Road trip" })
        #expect(await first(theirs.tracks(road.id)).map(\.trackId) == [9])
    }

    @Test func aFileThatIsNotOursAddsNothing() async throws {
        let theirs = Playlists(there)
        #expect(await theirs.import("not json") == nil)
        #expect(await theirs.import(#"{"something":"else"}"#) == nil)
        // Rows that are not tracks are dropped; a name is cleaned as a typed one is.
        #expect(await theirs.import(#"{"version":1,"playlists":[{"id":"x","name":"  Ok  ","tracks":[{"trackId":-1},{"bandId":7,"type":"a","tralbumId":100,"trackId":5,"title":"T"}]},{"id":"y","name":"   ","tracks":[]}]}"#) == 1)
        let ok = try #require(await first(theirs.all()).single)
        #expect(ok.name == "Ok")
        // A name reaches the lock screen and the car: no control or direction-override characters (security review).
        #expect(Playlists.clean("A\u{202E}\u{0007}b") == "Ab")
        #expect(await first(theirs.tracks(ok.id)).map(\.trackId) == [5])
    }

    @Test func theLimitsOfAFileHold() async {
        let theirs = Playlists(there)
        #expect(await theirs.import(#"{"version":1,"playlists":[]}"# + String(repeating: " ", count: 8_000_000)) == nil)   // well formed, one character too long
        #expect(await theirs.import(#"{"version":1,"playlists":[]}"# + String(repeating: " ", count: 100)) == 0)
        let tracks = (1...10_001).map { #"{"bandId":7,"type":"a","tralbumId":100,"trackId":\#($0),"title":"T"}"# }.joined(separator: ",")
        #expect(await theirs.import(#"{"version":1,"playlists":[{"id":"big","name":"Big","tracks":[\#(tracks)]}]}"#) == 1)
        #expect(await theirs.db_trackCount("big") == 10_000)
        let many = (1...501).map { #"{"id":"p\#($0)","name":"List \#($0)"}"# }.joined(separator: ",")
        #expect(await theirs.import(#"{"version":1,"playlists":[\#(many)]}"#) == 500)
        #expect(Playlists.clean(String(repeating: "x", count: 150))?.count == 100)
    }
}

extension Playlists { func db_trackCount(_ id: String) async -> Int { await first(tracks(id)).count } }
