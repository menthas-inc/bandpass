import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 006 slice D on the phone (AC-27, AC-30): playlists synced with their delete and removal marks, the plays sent, and the misfits (034 AC-7).
/// The cases are the server's own (server/state.test.mjs), run through MemoryPlaylists, which behaves as data/Playlists.kt. Ported from PlaylistSyncTest.kt.
@Suite struct PlaylistSyncTests {
    /// The server's playlist rows for one fan, as server/state.mjs keeps them: the last version received, a delete sticky, an answer less what the call sent.
    final class FakeServer: Server, @unchecked Sendable {
        private struct Row { let seq: Int64; let list: Playlist?; let track: PlaylistTrack? }
        private var rows: [String: Row] = [:]; private var seq: Int64 = 0
        var plays: [Listen] = [], sent: [[Int]] = [], playCalls = 0
        var listsDown = false, playsDown = false, page = 5_000
        var misfits: [QueuedMisfit] = [], misfitsDown = false, actions: [QueuedAction] = [], actionsDown = false
        func me(token: String) async -> Answer<Int64> { .ok(9) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> {
            if listsDown { return .unreachable }
            #expect(lists.count <= Wire.maxLists && tracks.count <= Wire.maxTracks)
            sent.append([lists.count, tracks.count])
            var took = Set<String>()
            func deleted(_ id: String) -> Bool { rows["\(id)/0"]?.list?.deleted == true }
            // The wire carries no stamp of a device's own: a row arrives without one.
            for var p in lists where !deleted(p.id) { seq += 1; p.updatedAt = 0; rows["\(p.id)/0"] = Row(seq: seq, list: p, track: nil); took.insert("\(p.id)/0") }
            for var t in tracks where !deleted(t.playlistId) { seq += 1; let k = "\(t.playlistId)/\(t.trackId)"; t.changedAt = 0; rows[k] = Row(seq: seq, list: nil, track: t); took.insert(k) }
            let after = rows.filter { $0.value.seq > since }.sorted { $0.value.seq < $1.value.seq }
            let out = Array(after.prefix(page)), others = out.filter { !took.contains($0.key) }
            return .ok(PlaylistPage(seq: out.last?.value.seq ?? since, playlists: others.compactMap { $0.value.list }, tracks: others.compactMap { $0.value.track }, more: after.count > page))
        }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> {
            playCalls += 1
            if playsDown { return .unreachable }
            let fresh = rows.filter { r in !plays.contains { $0.key == r.key && $0.at == r.at } }
            plays += fresh
            return .ok(Int64(fresh.count))
        }
        func misfits(token: String, rows: [QueuedMisfit]) async -> Answer<Int64> { if misfitsDown { return .unreachable }; misfits += rows; return .ok(Int64(rows.count)) }
        func actions(token: String, rows: [QueuedAction]) async -> Answer<Int64> { if actionsDown { return .unreachable }; actions += rows; return .ok(Int64(rows.count)) }
        func deleted(_ id: String) -> Bool { rows["\(id)/0"]?.list?.deleted == true }
        func name(_ id: String) -> String? { rows["\(id)/0"]?.list?.name }
    }

    let clock = Box<Int64>.clock()
    final class Phone: @unchecked Sendable {
        let device = Device(), lists: MemoryPlaylists, hs: HeardSync, clock: Box<Int64>
        init(_ server: any Server, _ name: String, clock: Box<Int64>) {
            self.clock = clock
            let ids = Box(0), c = clock, d = device
            lists = MemoryPlaylists(clock: { c.value }, newId: { ids.value += 1; return "\(name)\(ids.value)" })
            hs = HeardSync(server: server, store: d, heard: NoHeard(), lists: lists, listens: d, actions: ActionBox(d), misfits: MisfitBox(d), now: { c.value })
        }
        /// A sync a minute and a bit later, so the once-a-minute rule never stands in the way.
        @discardableResult func sync() async -> Outcome { clock.value += 61_000; return device.tokenValue == nil ? await hs.connect(TOKEN) : await hs.run(fan: 9) }
        func names() -> [String] { lists.names() }
        func tracks(_ id: String) -> [Int64] { lists.trackIds(id) }
    }
    func track(_ id: Int64) -> TrackRef { TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: id, title: "Song \(id)", artist: "Artist", artId: 55, album: "Album") }

    @Test func tracksAddedOnTwoDevicesAreAllKept_andTheLastNameReceivedWins() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        let id = a.lists.create("List", first: [track(1), track(2)])!
        #expect(await a.sync() == .ok); #expect(await b.sync() == .ok)
        #expect(b.names() == ["List"]); #expect(b.tracks(id) == [1, 2])
        clock.value += 1_000; a.lists.toggle(id, [track(3)])
        clock.value += 1_000; b.lists.rename(id, "Road trip"); b.lists.toggle(id, [track(4)])
        await a.sync(); await b.sync(); await a.sync()
        #expect(a.names() == ["Road trip"]); #expect(b.names() == ["Road trip"])
        #expect(Set(a.tracks(id)) == [1, 2, 3, 4]); #expect(Set(b.tracks(id)) == [1, 2, 3, 4])
        #expect(s.name(id) == "Road trip")
    }

    @Test func aRemovedTrackStaysRemovedForADeviceThatNeverTouchedIt_andReturnsWhenAddedAgain() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        let id = a.lists.create("List", first: [track(1), track(2)])!
        await a.sync(); await b.sync()
        clock.value += 1_000; a.lists.toggle(id, [track(2)])
        await a.sync(); await b.sync()
        #expect(b.tracks(id) == [1])
        clock.value += 1_000; b.lists.toggle(id, [track(2)])
        await b.sync(); await a.sync()
        #expect(a.tracks(id) == [1, 2]); #expect(a.names().count == 1)
    }

    @Test func aDeletedPlaylistStaysDeleted_whateverAnOlderDeviceStillHolds() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        let id = a.lists.create("List", first: [track(1)])!
        await a.sync(); await b.sync()
        clock.value += 1_000; a.lists.delete(id); await a.sync()
        // The other phone has not heard of the delete: it renames the playlist and adds to it.
        clock.value += 1_000; b.lists.rename(id, "Renamed on a stale phone"); b.lists.toggle(id, [track(5)])
        #expect(await b.sync() == .ok)
        #expect(s.deleted(id)); #expect(b.names() == []); #expect(b.tracks(id) == [])
        await a.sync(); #expect(a.names() == [])
        // A playlist of the same name made afterwards is a new one, under a new id.
        let again = b.lists.create("List")!
        await b.sync(); await a.sync()
        #expect(a.names() == ["List"]); #expect(again != id)
    }

    @Test func whatWasPulledIsNeverSentBack_andASyncWithNothingChangedSendsNothing() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        a.lists.create("List", first: [track(1), track(2)])
        await a.sync(); await b.sync()
        #expect(s.sent == [[1, 2], [0, 0]])
        await a.sync(); await b.sync(); await b.sync()
        #expect(Array(s.sent.dropFirst(2)) == [[0, 0], [0, 0], [0, 0]])
    }

    @Test func aLibraryLargerThanOneBodyGoesUpInSeveral_andAPagedAnswerIsReadToItsEnd() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        let id = a.lists.create("Big", first: (1...2_500).map { track(Int64($0)) })!
        await a.sync()
        #expect(s.sent == [[1, 2_000], [0, 500]])
        s.page = 1_000
        await b.sync()
        #expect(b.tracks(id).count == 2_500); #expect(b.names() == ["Big"])
    }

    /// Delegates to the fake server but never says the answer is complete.
    struct Endless: Server {
        let s: FakeServer, calls: Box<Int>
        func me(token: String) async -> Answer<Int64> { await s.me(token: token) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { await s.heard(token: token, since: since, add: add, now: now) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> {
            calls.value += 1
            guard case .ok(var r) = await s.playlists(token: token, since: 0, lists: lists, tracks: tracks) else { return .unreachable }
            r.more = true; return .ok(r)
        }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { await s.listens(token: token, rows: rows) }
    }

    @Test func anAnswerThatNeverEndsIsGivenUpOn_andNothingOfItIsWritten() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock), b = Phone(s, "b", clock: clock)
        a.lists.create("Big", first: (1...2_000).map { track(Int64($0)) }); await a.sync()
        let calls = Box(0), endless = Endless(s: s, calls: calls), c = clock
        _ = await b.device.connect(token: TOKEN, state: SyncState(fanId: 9))
        let sy = HeardSync(server: endless, store: b.device, heard: NoHeard(), lists: b.lists, now: { c.value })
        #expect(await sy.run(fan: 9) == .unreachable)
        #expect(calls.value == 25); #expect(b.names() == []); #expect(b.device.stateValue!.listSeq == 0)
    }

    @Test func aRowTheServerWouldRefuseIsLeftOut_andLongWordsAreCut() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        let id = a.lists.create("List", first: [track(1)])!
        a.lists.putTracks([PlaylistTrack(playlistId: id, trackId: 2, bandId: 7, type: "x", tralbumId: 100, title: "Song", artist: "Artist", album: "Album", artId: 0, position: 1, addedAt: 5, changedAt: clock.value)])
        await a.sync()
        #expect(s.sent == [[1, 1]])
        let long = PlaylistTrack(playlistId: id, trackId: 3, bandId: 7, type: "a", tralbumId: 100, title: String(repeating: "t", count: 300), artist: String(repeating: "a", count: 300), album: String(repeating: "b", count: 300), artId: 0, position: 0, addedAt: 5)
        let t = json(Wire.playlistsBody(since: 0, lists: [], tracks: [long]))["tracks"]!.array![0]
        #expect(["title", "artist", "album"].map { t[$0]!.string!.utf16.count } == [200, 200, 200])
    }

    @Test func thePlaysGoUpOnce_andAPlayDatedAheadOfNowIsLeftOut() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        a.device.listen(Listen(key: "t5", at: clock.value - 5_000, seconds: 42, outcome: "ended")); a.device.listen(Listen(key: "t6", at: clock.value + 3 * DAY, seconds: 7, outcome: "skipped"))
        #expect(await a.sync() == .ok)
        #expect(s.plays == [Listen(key: "t5", at: 1_800_000_000_000 - 5_000, seconds: 42, outcome: "ended")])
        await a.sync(); #expect(s.playCalls == 1)                                         // nothing newer: nothing sent
        a.device.listen(Listen(key: "t7", at: clock.value, seconds: 9, outcome: "skipped"))
        await a.sync(); #expect(Set(s.plays.map(\.key)) == ["t5", "t7"])
    }

    /// After the update that added device, album and length, the whole log goes up once, so the server fills them on the plays it holds; then only what is new.
    @Test func theWholeLogGoesUpOnceAfterTheUpdate() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        _ = await a.device.connect(token: TOKEN, state: SyncState(fanId: 9, listenAt: clock.value - 1_000))     // a phone synced before the update
        a.device.listen(Listen(key: "t5", at: clock.value - 5 * DAY, seconds: 42, outcome: "ended")); a.device.listen(Listen(key: "t6", at: clock.value - 2_000, seconds: 7, outcome: "skipped"))
        #expect(await a.sync() == .ok)
        #expect(Set(s.plays.map(\.key)) == ["t5", "t6"]); #expect(a.device.stateValue!.listensResent)
        await a.sync(); #expect(s.playCalls == 1)
    }

    /// A heart on the phone goes to the server's action log, and is kept here until the server took it.
    @Test func aWishlistAddGoesUpAndIsKeptUntilTheServerTookIt() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        let at = clock.value - 1_000
        a.device.actionRows.append(QueuedAction(key: "a10", kind: "wishlist", at: at))
        s.actionsDown = true
        #expect(await a.sync() == .unreachable)
        #expect(a.device.actionRows.count == 1)
        s.actionsDown = false
        #expect(await a.sync() == .ok)
        #expect(s.actions == [QueuedAction(key: "a10", kind: "wishlist", at: at)])
        #expect(a.device.actionRows.count == 0)
        #expect(json(#"{"rows":[["a10","wishlist",5,"phone"]]}"#) == json(Wire.actionsBody([QueuedAction(key: "a10", kind: "wishlist", at: 5)])))
    }

    /// 034 AC-7: what does not belong in a radio waits here until the server took it; one it would refuse never holds the rest back.
    @Test func aMisfitGoesUpAndIsKeptUntilTheServerTookIt() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        let one = QueuedMisfit(scene: 0, name: "UK bass", key: "a10", track: 5, at: clock.value - 1_000, reason: "this is trance")
        var refused = one; refused.scene = 2; refused.name = ""
        a.device.misfitRows += [one, refused]
        s.misfitsDown = true
        #expect(await a.sync() == .unreachable); #expect(a.device.misfitRows.count == 2)
        s.misfitsDown = false
        #expect(await a.sync() == .ok)
        #expect(s.misfits == [one]); #expect(a.device.misfitRows.map(\.scene) == [2])
        let rows = [QueuedMisfit(scene: 0, name: "UK bass", key: "a100", track: 5, at: 1_799_999_990_000, reason: "this is trance"), QueuedMisfit(scene: 41, name: "Dub techno", key: "t7", track: 7, at: 1_799_999_991_000)]
        #expect(wireFixture["misfits"]!["body"] == json(Wire.misfitsBody(rows)))
        #expect(rows.allSatisfy { Wire.sendable($0, now: 1_800_000_000_000) })
        #expect(Wire.reason("  this is\ntrance ") == "this is trance"); #expect(Wire.reason(" \n ") == nil); #expect(Wire.reason(String(repeating: "y", count: 400))!.utf16.count == 300)
        let now = clock.value
        var bad: [QueuedMisfit] = []
        for f in [{ (m: inout QueuedMisfit) in m.scene = -1 }, { $0.name = String(repeating: "x", count: 201) }, { $0.key = "b1" }, { $0.reason = "" }, { $0.reason = String(repeating: "y", count: 301) }, { $0.at = now + 86_400_000 }] as [(inout QueuedMisfit) -> Void] {
            var m = one; f(&m); bad.append(m)
        }
        for m in bad { #expect(!Wire.sendable(m, now: now), "\(m)") }
    }

    @Test func aFailureInOnePartCostsNothingAlreadySaved() async {
        let s = FakeServer(), a = Phone(s, "a", clock: clock)
        a.lists.create("List", first: [track(1)]); a.device.listen(Listen(key: "t5", at: clock.value, seconds: 42, outcome: "ended"))
        s.playsDown = true
        #expect(await a.sync() == .unreachable)
        let kept = a.device.stateValue!
        #expect(kept.error == SyncState.unreachable); #expect(kept.listSeq > 0); #expect(kept.listenAt == 0)
        s.playsDown = false
        #expect(await a.sync() == .ok)
        #expect(s.sent == [[1, 1], [0, 0]]); #expect(s.plays.count == 1); #expect(a.device.stateValue!.error == nil)
        s.listsDown = true; a.device.listen(Listen(key: "t9", at: clock.value, seconds: 4, outcome: "ended"))
        #expect(await a.sync() == .unreachable); #expect(s.plays.count == 2)              // 021: a part that fails holds back no part after it
    }

    @Test func theBodiesAndTheAnswerAreTheSharedFixtures() {
        let lists = [Playlist(id: "p1", name: "Road trip", createdAt: 100, updatedAt: 0, lastAddedAt: 300, rank: 0), Playlist(id: "p2", name: "Gone", createdAt: 110, updatedAt: 0, lastAddedAt: 110, rank: nil, deleted: true)]
        let tracks = [
            PlaylistTrack(playlistId: "p1", trackId: 5, bandId: 7, type: "a", tralbumId: 100, title: "Song 5", artist: "Artist", album: "Album", artId: 55, position: 0, addedAt: 300),
            PlaylistTrack(playlistId: "p1", trackId: 6, bandId: 7, type: "t", tralbumId: 6, title: "Song 6", artist: "Artist", album: "", artId: 0, position: 1, addedAt: 200, removed: true),
        ]
        let wire = wireFixture["playlists"]!
        #expect(wire["body"] == json(Wire.playlistsBody(since: 0, lists: lists, tracks: tracks)))
        #expect(Wire.playlistPage(wire["answer"]!.jsonString) == PlaylistPage(seq: 4, playlists: lists, tracks: tracks, more: false))
        let plays = [Listen(key: "t5", at: 1_799_999_990_000, seconds: 42, outcome: "ended", origin: "feed", album: "a100", duration: 215), Listen(key: "t6", at: 1_799_999_995_000, seconds: 7, outcome: "skipped")]
        #expect(wireFixture["listens"]!["body"] == json(Wire.listensBody(plays)))
        // 021: a play with its list's code, as the server's own test takes it; a code the server would refuse keeps the play out of the body.
        let fromList = Listen(key: "t7", at: 1_799_999_996_000, seconds: 30, outcome: "ended", origin: Origins.forYou, album: "a101")
        #expect(wireFixture["listensFromList"]!["body"] == json(Wire.listensBody([fromList])))
        let t: Int64 = 1_800_000_000_000
        // 036: a ninth element only when the play has a word; the word is one of the six.
        let worded = Listen(key: "t8", at: 1_799_999_997_000, seconds: 30, outcome: "ended", origin: "feed", album: "a102", duration: 215, how: "fit")
        #expect(wireFixture["listensWithWord"]!["body"] == json(Wire.listensBody([worded])))
        #expect(Wire.listensBody([plays[0]]).components(separatedBy: "],").first!.split(separator: ",").count == 8)
        #expect(Wire.sendable(worded, now: t))
        for w in ["featured", "first", "taste", "bought", "close"] { var l = worded; l.how = w; #expect(Wire.sendable(l, now: t), "\(w)") }
        for bad in ["luck", "", "Fit"] { var l = worded; l.how = bad; #expect(!Wire.sendable(l, now: t), "\(bad)") }
        #expect(Wire.sendable(fromList, now: t)); #expect(Wire.sendable(plays[0], now: t))
        for bad in ["Not A Code", "local@", String(repeating: "x", count: 17), ""] { var l = fromList; l.origin = bad; #expect(!Wire.sendable(l, now: t), "\(bad)") }
        // The album and the length as the server takes them (server/state.mjs listensAdd).
        for bad in ["t5", "a", "a12345678901234567", ""] { var l = fromList; l.album = bad; #expect(!Wire.sendable(l, now: t), "\(bad)") }
        for bad in [-1, 86_401] { var l = fromList; l.duration = bad; #expect(!Wire.sendable(l, now: t), "\(bad)") }
        var zero = fromList; zero.duration = 0; #expect(Wire.sendable(zero, now: t))
        #expect(lists.allSatisfy { Wire.sendable($0) } && tracks.allSatisfy { Wire.sendable($0) } && plays.allSatisfy { Wire.sendable($0, now: clock.value) })
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        let list = #"{"id":"p1","name":"A","createdAt":1,"lastAddedAt":1,"rank":null,"deleted":false}"#
        let track = #"{"playlistId":"p1","trackId":5,"bandId":7,"type":"a","tralbumId":1,"title":"","artist":"","album":"","artId":0,"position":0,"addedAt":1,"removed":false}"#
        func page(_ lists: String, _ tracks: String = "") -> PlaylistPage? { Wire.playlistPage(#"{"seq":1,"more":false,"playlists":[\#(lists)],"tracks":[\#(tracks)]}"#) }
        #expect(page(list, track)!.tracks.count == 1)
        #expect(page(list.replacingOccurrences(of: "\"p1\"", with: "\"p 1\"")) == nil)
        #expect(page(list.replacingOccurrences(of: "\"A\"", with: "\"\"")) == nil)
        #expect(page(list.replacingOccurrences(of: "\"A\"", with: "\"\(String(repeating: "x", count: 201))\"")) == nil)
        #expect(page(list.replacingOccurrences(of: "false", with: "\"false\"")) == nil)
        #expect(page(list.replacingOccurrences(of: "null", with: "\"0\"")) == nil)
        #expect(page(list, track.replacingOccurrences(of: "\"a\"", with: "\"x\"")) == nil)
        #expect(page(list, track.replacingOccurrences(of: "\"trackId\":5", with: "\"trackId\":0")) == nil)
        #expect(page(list, track.replacingOccurrences(of: "\"title\":\"\"", with: "\"title\":5")) == nil)
        #expect(Wire.playlistPage(#"{"seq":1,"more":false,"playlists":[]}"#) == nil)
        #expect(Wire.playlistPage("not json") == nil)
        #expect(Wire.stored(#"{"stored":2}"#) == 2); #expect(Wire.stored(#"{"stored":"2"}"#) == nil)
    }
}
