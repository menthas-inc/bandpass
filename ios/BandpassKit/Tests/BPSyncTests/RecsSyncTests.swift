import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 021 (AC-4, AC-5, AC-15, AC-18, AC-19): the server's nightly list, read at the boundary, fetched sparingly and kept. Ported from RecsSyncTest.kt.
@Suite struct RecsSyncTests {
    let clock = Box<Int64>.clock()
    let fixture = wireFixture["recs"]!.jsonString

    // ---- the list at the boundary ----
    @Test func theSharedFixturesListIsReadWithItsWordsAndWithout() {
        let page = Wire.recs(fixture, fan: 1)!
        #expect(page.builtAt == 1_799_999_990_000)
        #expect(page.rows == [
            RecRow(rank: 1, albumId: 100, bandId: 7, title: "Album", artist: "Artist", artId: 55, trackId: 5, reason: "bought by fans who buy what you buy", isNew: false),
            RecRow(rank: 2, albumId: 101, bandId: 8, title: "", artist: "", artId: 0, trackId: 0, reason: "fits your collection's pattern", isNew: true),
            RecRow(rank: 3, albumId: 102, bandId: 0, title: "No band", artist: "Artist", artId: 56, trackId: 9, reason: "", isNew: false),
        ])
        #expect(page.rows.map(\.drawable) == [true, false, false])
    }

    @Test func aListOfAnotherShapeOrForAnotherFanIsDroppedWhole() {
        #expect(Wire.recs(fixture, fan: 2) == nil)                                      // built for another fan
        func items(_ n: Int) -> String { (0..<n).map { #"{"album_id":\#($0 + 1),"band_id":7,"score":1,"reasons":[]}"# }.joined(separator: ",") }
        #expect(Wire.recs(#"{"fan_id":1,"items":[\#(items(200))]}"#, fan: 1)!.rows.count == 200)
        #expect(Wire.recs(#"{"fan_id":1,"items":[\#(items(201))]}"#, fan: 1) == nil)
        for bad in [#"{"fan_id":1,"items":[{"album_id":"5"}]}"#, #"{"fan_id":1,"items":[{"album_id":0}]}"#, #"{"fan_id":1,"items":{}}"#, #"{"fan_id":1}"#, #"{"items":[]}"#, #"{"fan_id":"1","items":[]}"#, "[]", "nonsense"] {
            #expect(Wire.recs(bad, fan: 1) == nil, "\(bad)")
        }
    }

    @Test func wordsAreCleanedIdsAreWholeAndAnUnknownFieldIsIgnored() {
        let long = String(repeating: "x", count: 300)
        let page = Wire.recs(#"""
            {"fan_id":1,"built_at":"soon","later":{"a":1},"items":[
            {"album_id":5,"band_id":-7,"art_id":-1,"track_id":1.5,"title":"Evil\#u{202E}title\#u{200B}\nnext  line","artist":"\#(long)","reasons":["\#(long)","second"],"new":"yes","surprise":[1,2]},
            {"album_id":6,"band_id":"7","title":7,"artist":null,"reasons":"none","art_id":55}]}
            """#, fan: 1)!
        #expect(page.builtAt == 0)
        let a = page.rows[0]
        #expect(a.title == "Eviltitle next line"); #expect(a.artist.utf16.count == 200); #expect(a.reason.utf16.count == 120)
        #expect([a.bandId, a.artId, a.trackId] == [0, 0, 0]); #expect(a.isNew == false)
        #expect(page.rows[1] == RecRow(rank: 2, albumId: 6, bandId: 0, title: "", artist: "", artId: 55, trackId: 0, reason: "", isNew: false))
    }

    @Test func theNoteIsTheExtensionsListNote() {
        // The cases of src/sync/lists.test.ts, on the same clock.
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "UTC")!
        func at(_ y: Int, _ m: Int, _ d: Int, _ h: Int) -> Int64 { Int64(cal.date(from: DateComponents(year: y, month: m, day: d, hour: h))!.timeIntervalSince1970 * 1000) }
        let now = at(2026, 11, 18, 12), day = DAY, utc = TimeZone(identifier: "UTC")!
        #expect(Wire.listNote(builtAt: now - day, kept: false, now: now, zone: utc) == nil)
        #expect(Wire.listNote(builtAt: at(2026, 11, 12, 9), kept: false, now: now, zone: utc) == "Last built 12 Nov")
        #expect(Wire.listNote(builtAt: now - day, kept: true, now: now, zone: utc) == "Last built 17 Nov, the server did not answer")
        #expect(Wire.listNote(builtAt: 0, kept: false, now: now, zone: utc) == nil)
        #expect(Wire.listNote(builtAt: 0, kept: true, now: now, zone: utc) == "The server did not answer")
    }

    // ---- the fetch, against a stubbed server ----
    @Test func theFileItsTagAnUnchangedListNoListAndARefusedToken() async {
        let mode = Box(200), text = fixture
        let web = Web { s in
            switch mode.value {
            case 401: return .text(401, "{}")
            case 404: return .text(404, "{}")
            default: return s.tag == "\"t1\"" ? .answer(304, headers: ["ETag": "\"t1\""]) : .text(200, text, etag: "\"t1\"")
            }
        }
        let server = web.server
        guard case .ok(.fresh(let tag, let page)) = await server.recs(token: TOKEN, tag: "", fan: 1) else { Issue.record("no fresh list"); return }
        #expect(tag == "\"t1\""); #expect(page.rows.count == 3)
        #expect(HttpServer.tag("\"t1\"") == "\"t1\""); #expect(HttpServer.tag("has a space") == ""); #expect(HttpServer.tag(String(repeating: "x", count: 201)) == ""); #expect(HttpServer.tag(nil) == "")
        #expect(web.seen.last!.auth == "Bearer \(TOKEN)"); #expect(web.seen.last!.tag == nil); #expect(web.seen.last!.cookie == nil)
        #expect(await server.recs(token: TOKEN, tag: "\"t1\"", fan: 1) == .ok(.same)); #expect(web.seen.last!.tag == "\"t1\"")
        mode.value = 404; #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .ok(.none))
        mode.value = 401; #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .refused)
        #expect(web.seen.allSatisfy { !$0.url.contains(TOKEN) })                         // the token is a header and nothing else
    }

    @Test func anAnswerOverAMegabyteARedirectAndAListForAnotherFanAreNoAnswer() async {
        let mode = Box("big"), text = fixture
        let web = Web { _ in
            switch mode.value {
            case "big": return .text(200, #"{"fan_id":1,"items":[],"pad":""# + String(repeating: "x", count: 1_000_001) + #""}"#)
            case "redirect": return .redirect("/elsewhere")
            default: return .text(200, text)
            }
        }
        let server = web.server
        #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .unreachable)
        mode.value = "redirect"; let before = web.seen.count
        #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .unreachable); #expect(web.seen.count == before + 1)      // not followed
        mode.value = "other"; #expect(await server.recs(token: TOKEN, tag: "", fan: 2) == .unreachable)
        web.stop(); #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .unreachable)
    }

    // ---- the sync's part, with a fake server ----
    final class FakeServer: Server, @unchecked Sendable {
        var answer: Answer<RecsAnswer> = .unreachable, tags: [String] = []
        func me(token: String) async -> Answer<Int64> { .ok(1) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlists", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("plays", .unreachable) }
        func recs(token: String, tag: String, fan: Int64) async -> Answer<RecsAnswer> { tags.append(tag); return answer }
    }
    let page = RecsPage(builtAt: 123, rows: [RecRow(rank: 1, albumId: 100, bandId: 7, title: "Album", artist: "Artist", artId: 55, trackId: 5, reason: "", isNew: false)])
    func sync(_ s: any Server, _ m: Device) -> HeardSync { let c = clock; return HeardSync(server: s, store: m, heard: m, recs: m, now: { c.value }) }

    @Test func aFreshListIsKeptAnUnchangedOneCostsNothingAndTheServerAwayKeepsTheCopy() async {
        let s = FakeServer(), m = Device(), a = sync(s, m)
        s.answer = .ok(.fresh(tag: "\"t1\"", page: page))
        #expect(await a.connect(TOKEN) == .ok)
        #expect(m.rows == page.rows); #expect(m.stateValue!.recsTag == "\"t1\""); #expect(m.stateValue!.recsBuiltAt == 123); #expect(m.stateValue!.recsStanding == nil)
        let written = m.replaced
        s.answer = .ok(.same); clock.value += 61_000; await a.list()
        #expect(s.tags == ["", "\"t1\""]); #expect(m.replaced == written); #expect(m.stateValue!.recsStanding == nil)
        s.answer = .unreachable; clock.value += 61_000; await a.list()
        #expect(m.rows == page.rows); #expect(m.stateValue!.recsStanding == SyncState.unreachable)
        #expect(m.stateValue!.error == nil)                                              // the list's standing, not the sync's
        s.answer = .ok(.same); clock.value += 61_000; await a.list(); #expect(m.stateValue!.recsStanding == nil)
        s.answer = .ok(.none); clock.value += 61_000; await a.list()
        #expect(m.rows == []); #expect(m.stateValue!.recsStanding == SyncState.none); #expect(m.stateValue!.recsTag == "")
    }

    @Test func oneRequestAMinuteAlsoAcrossARestartAndOneAnHourFromASync() async {
        let s = FakeServer(), m = Device(), a = sync(s, m)
        s.answer = .ok(.same)
        _ = await a.connect(TOKEN); #expect(s.tags.count == 1)
        await a.list(); await a.list(); #expect(s.tags.count == 1)                       // inside the minute
        clock.value += 59_000; await sync(s, m).list(); #expect(s.tags.count == 1)       // a new process on the same store: the limit is stored
        clock.value += 2_000; await sync(s, m).list(); #expect(s.tags.count == 2)
        for _ in 0..<3 { clock.value += 61_000; _ = await a.run() }; #expect(s.tags.count == 2)   // a sync asks once an hour
        clock.value += 3_600_000; _ = await a.run(); #expect(s.tags.count == 3)
        s.answer = .unreachable; clock.value += 61_000; await a.list(); await a.list(); #expect(s.tags.count == 4)   // a failure counts as a try
    }

    @Test func disconnectForgetsTheListAndAnotherAccountsTokenAsksForNone() async {
        let s = FakeServer(), m = Device(), a = sync(s, m)
        s.answer = .ok(.fresh(tag: "\"t1\"", page: page)); _ = await a.connect(TOKEN)
        clock.value += 61_000; #expect(await a.run(fan: 77) == .otherAccount); clock.value += 3_700_000; await a.list()
        #expect(s.tags.count == 1)
        await a.disconnect(); #expect(m.rows == []); #expect(m.stateValue == nil)
        await a.list(); #expect(s.tags.count == 1)                                       // not connected: nothing is asked (006 AC-13)
    }

    /// The security review: a token pasted over a connection (a replaced one, another account's) starts with no kept list, whoever it was built for.
    @Test func aNewConnectionStartsWithNoKeptList() async {
        let s = FakeServer(), m = Device(), a = sync(s, m)
        s.answer = .ok(.fresh(tag: "\"t1\"", page: page)); _ = await a.connect(TOKEN)
        #expect(m.rows == page.rows)
        s.answer = .unreachable; _ = await a.connect(TOKEN)
        #expect(m.rows == []); #expect(m.stateValue!.recsTag == "")
    }

    // ---- spec 030: fans to follow, beside the list in the same file ----
    @Test func fansAreReadBesideTheListAndAnEntryOfAnotherShapeIsLeftOut() {
        let page = Wire.recs(#"""
            {"fan_id":1,"items":[{"album_id":5}],"fans":[
            {"fan_id":10,"username":"ann-1","name":"Ann  B​","score":0.05,"before":12,"per_year":30,"image_id":3920,"bought":1248},
            {"fan_id":"11","username":"str"},{"fan_id":12,"username":"bad/name"},{"fan_id":13},{"fan_id":14,"username":"cy","name":"","image_id":-4},
            {"fan_id":10,"username":"again"},"x"]}
            """#, fan: 1)!
        #expect(page.rows.map(\.albumId) == [5])
        #expect(page.fans == [FanPick(fanId: 10, username: "ann-1", name: "Ann B", before: 12, perYear: 30, imageId: 3920, bought: 1248), FanPick(fanId: 14, username: "cy", name: "cy", before: 0, perYear: 0, imageId: 0, bought: 0)])
    }

    @Test func fansOfAnotherShapeCostOnlyTheFansAndTwoHundredAreKept() {
        for bad in ["\"x\"", "{}", "null", "[1,2]"] {
            let p = Wire.recs(#"{"fan_id":1,"items":[{"album_id":5}],"fans":\#(bad)}"#, fan: 1)!
            #expect(p.rows.count == 1, "\(bad)"); #expect(p.fans == [], "\(bad)")
        }
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"album_id":5}]}"#, fan: 1)!.fans == [])
        let many = (1...201).map { #"{"fan_id":\#($0),"username":"u\#($0)"}"# }.joined(separator: ",")
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"album_id":5}],"fans":[\#(many)]}"#, fan: 1)!.fans.count == 200)
    }

    @Test func theFansComeAndGoWithTheList() async {
        let s = FakeServer(), m = Device(), a = sync(s, m), fans = [FanPick(fanId: 10, username: "ann", name: "Ann", before: 3, perYear: 20)]
        var withFans = page; withFans.fans = fans
        s.answer = .ok(.fresh(tag: "\"t1\"", page: withFans)); _ = await a.connect(TOKEN)
        #expect(m.fanList == fans)
        s.answer = .ok(.none); clock.value += 61_000; await a.list(); #expect(m.fanList == [])
        s.answer = .ok(.fresh(tag: "\"t2\"", page: withFans)); clock.value += 61_000; await a.list(); #expect(m.fanList == fans)
        await a.disconnect(); #expect(m.fanList == [])
        s.answer = .ok(.fresh(tag: "\"t3\"", page: withFans)); _ = await a.connect(TOKEN); #expect(m.fanList == fans)
        s.answer = .unreachable; _ = await a.connect(TOKEN); #expect(m.fanList == [])      // a new connection keeps none
    }

    @Test func anAlbumListedTwiceIsDrawnOnceAndOddSpacesAreFolded() {
        let page = Wire.recs(#"{"fan_id":1,"items":[{"album_id":5,"title":"First"},{"album_id":6,"title":"A B 　C"},{"album_id":5,"title":"Again"}]}"#, fan: 1)!
        #expect(page.rows.map(\.albumId) == [5, 6]); #expect(page.rows[0].title == "First")
        #expect(page.rows[1].title == "A B C")
    }

    /// 025 AC-18, AC-19: an item with a track and no album is a track sold on its own. One such item used to cost the whole list.
    @Test func aTrackSoldOnItsOwnIsARowOfItsOwn() {
        let page = Wire.recs(#"""
            {"fan_id":1,"items":[
            {"album_id":5,"band_id":7,"title":"Album","artist":"A","track_id":50},
            {"track_id":5,"band_id":8,"title":"Single","artist":"B","art_id":56,"reasons":["why"]},
            {"album_id":null,"track_id":6,"band_id":8,"title":"Other single"},
            {"track_id":5,"band_id":8,"title":"Single again"}]}
            """#, fan: 1)
        #expect(page?.rows.map(\.key) == ["a5", "t5", "t6"])                             // an album and a track with one number are two rows; a track twice is one
        #expect(page!.rows[1] == RecRow(rank: 2, albumId: 0, bandId: 8, title: "Single", artist: "B", artId: 56, trackId: 5, reason: "why", isNew: false))
        #expect(page!.rows.allSatisfy { $0.drawable })
        // Neither id: another shape, and no page, as an item with no album was.
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"band_id":7,"title":"Nothing"}]}"#, fan: 1) == nil)
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"album_id":5},{"album_id":null,"track_id":0}]}"#, fan: 1) == nil)
        // An album id that is there and is not one is another shape too, never a track.
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"album_id":"5","track_id":9}]}"#, fan: 1) == nil)
        #expect(Wire.recs(#"{"fan_id":1,"items":[{"album_id":0,"track_id":9}]}"#, fan: 1) == nil)
    }

    @Test func aStandingWrittenBeforeTheseFieldsStillReads() throws {
        let old = try JSONDecoder().decode(SyncState.self, from: Data(#"{"fanId":9,"heardSeq":4}"#.utf8))
        #expect(old == SyncState(fanId: 9, heardSeq: 4))
        #expect(SyncState(fanId: 9).recsTag.isEmpty)
    }
}
