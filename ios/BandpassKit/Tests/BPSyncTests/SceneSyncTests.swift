import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 032: the scenes on the wire (SEC-1, AC-10), the asks' standing, and a scene play's origin (AC-8). Ported from SceneSyncTest.kt.
@Suite struct SceneSyncTests {
    let names = #"{"built_at":1796000000,"scenes":[{"id":10,"name":"Ambient Dreams","sentence":"Slow and wide","aliases":["dreamy textures"],"tier":0,"size":100},{"id":11,"name":"One Label","sentence":"","aliases":[],"tier":1,"size":5,"later":1}],"more":1}"#
    let index = SceneIndex(builtAt: 1_796_000_000, scenes: [SceneEntry(id: 10, name: "Ambient Dreams", sentence: "Slow and wide", aliases: ["dreamy textures"], tier: 0, size: 100), SceneEntry(id: 11, name: "One Label", sentence: "", aliases: [], tier: 1, size: 5)])

    @Test func theIndexIsCheckedBeforeUseAndAnEntryOfAnotherShapeIsLeftOut() {
        #expect(Wire.sceneNames(names) == index)
        let e = #"{"id":10,"name":"Ambient Dreams","sentence":"Slow and wide","aliases":["dreamy textures"],"tier":0,"size":100}"#
        let bads = [#"{"id":"12","name":"X","sentence":"","aliases":[],"tier":0,"size":1}"#, #"{"id":0,"name":"X","sentence":"","aliases":[],"tier":0,"size":1}"#,
                    #"{"id":13,"name":"","sentence":"","aliases":[],"tier":0,"size":1}"#, #"{"id":14,"name":"X","sentence":"","aliases":"x","tier":0,"size":1}"#,
                    #"{"id":15,"name":"X","sentence":"","aliases":[],"tier":2,"size":1}"#, #"{"id":16,"name":"X","sentence":7,"aliases":[],"tier":0,"size":1}"#, "7"]
        for bad in bads { #expect(Wire.sceneNames(#"{"built_at":1,"scenes":[\#(e),\#(bad)]}"#)?.scenes.count == 1, "\(bad)") }
        func many(_ n: Int) -> String { (0..<n).map { e.replacingOccurrences(of: "\"id\":10", with: "\"id\":\($0 + 1)") }.joined(separator: ",") }
        #expect(Wire.sceneNames(#"{"built_at":1,"scenes":[\#(many(5_000))]}"#)?.scenes.count == 5_000)
        for bad in [#"{"built_at":1,"scenes":[\#(many(5_001))]}"#, #"{"scenes":[\#(e)]}"#, #"{"built_at":1,"scenes":{}}"#, #"{"built_at":"1","scenes":[]}"#, "[]", "nonsense"] {
            #expect(Wire.sceneNames(bad) == nil, "\(bad.prefix(40))")
        }
    }

    /// Spec 034: where the server's sort puts a radio; a server before the sort, or a kind this app does not know, is Experimental.
    @Test func aRadioKeepsItsPlaceInTheTree() {
        func one(_ more: String) -> SceneEntry { Wire.sceneNames(#"{"built_at":1,"scenes":[{"id":10,"name":"N","sentence":"","aliases":[],"tier":0,"size":1\#(more)}]}"#)!.scenes[0] }
        let e = one(#","kind":"House","sub":"Deep house","mixed":true"#)
        #expect(e.place.kind.name == "House" && e.place.sub == "Deep house" && e.mixed)
        for other in ["", #","kind":"Polka","sub":"X""#, #","kind":7,"sub":[],"mixed":"true""#] {
            let it = one(other)
            #expect(it.place.kind.name == "Experimental" && it.place.sub == "Leftfield" && !it.mixed, "\(other)")
        }
    }

    @Test func theFansOwnScenesAreTheNightsVersionTwoFile() {
        #expect(Wire.sceneMine(#"{"v":2,"built_at":1,"nodes":[{"id":3,"name":"Detroit techno","sentence":"","level":2,"count":40},{"id":0,"name":"Everything","sentence":"","level":0,"count":2},{"id":-1,"name":"x","count":1},{"id":5,"name":"","count":1}]}"#)
                == [MyScene(id: 3, name: "Detroit techno", count: 40), MyScene(id: 0, name: "Everything", count: 2)])
        for bad in [#"{"v":1,"built_at":1,"nodes":[]}"#, #"{"built_at":1,"nodes":[]}"#, #"{"v":2,"built_at":1}"#, #"{"v":2,"nodes":{}}"#, "nonsense"] { #expect(Wire.sceneMine(bad) == nil, "\(bad)") }
    }

    /// 2026-12-06: the phone sorts a scene's 200 by release date, so a row keeps its date; one of another shape is no date, not a dropped row.
    @Test func aRadioRowKeepsItsReleaseDate() {
        let text = #"{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"One","band":7,"released":1700000000},{"key":"t44","title":"Two","band":7,"track":44},{"key":"a2","title":"Three","band":7,"released":"soon"}]}"#
        let r = Wire.sceneRadio(text)!
        #expect(r.rows.map(\.key) == ["a1", "t44", "a2"])
        #expect(r.released == ["a1": 1_700_000_000])
    }

    @Test func aRadioIsRowsInTheServersOrderAnAlbumOrATrackSoldOnItsOwn() {
        let text = #"{"built_at":1796000000,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"First","artist":"A","band":77,"art":5,"track":9},{"key":"t44","title":"Single","band":78,"track":44},{"key":"a2","title":"No band"},{"key":"x1","title":"bad"},{"key":"a3","title":""},{"key":"a4","title":"T","band":-1}]}"#
        #expect(Wire.sceneRadio(text) == SceneRadio(id: 2, name: "Leaf", rows: [
            RecRow(rank: 1, albumId: 1, bandId: 77, title: "First", artist: "A", artId: 5, trackId: 9, reason: "", isNew: false),
            RecRow(rank: 2, albumId: 0, bandId: 78, title: "Single", artist: "", artId: 0, trackId: 44, reason: "", isNew: false),
            RecRow(rank: 3, albumId: 2, bandId: 0, title: "No band", artist: "", artId: 0, trackId: 0, reason: "", isNew: false)]))
        #expect(Wire.sceneRadio(#"{"built_at":1,"id":9,"name":null,"dropped":0,"albums":[]}"#) == SceneRadio(id: 9, name: "", rows: []))
        let a = #"{"key":"a1","title":"T"}"#
        for bad in [#"{"built_at":1,"id":2,"albums":[\#(Array(repeating: a, count: 201).joined(separator: ","))]}"#, #"{"built_at":1,"albums":[]}"#, #"{"built_at":1,"id":2,"albums":{}}"#, "nonsense"] {
            #expect(Wire.sceneRadio(bad) == nil, "\(bad.prefix(40))")
        }
    }

    // ---- against a stubbed server ----
    @Test func theIndexIsAskedWithTheKeptTagAndNothingTypedIsSent() async {
        let mode = Box<Stubbed>(.text(200, names, etag: "\"1796000000\""))
        let web = Web { _ in mode.value }, server = web.server
        #expect(await server.sceneNames(token: TOKEN, tag: "") == .ok(.fresh(tag: "\"1796000000\"", value: index, raw: names)))
        #expect(web.seen[0].method == "GET"); #expect(web.seen[0].path == "/scenes/names"); #expect(web.seen[0].auth == "Bearer \(TOKEN)"); #expect(web.seen[0].tag == nil)
        mode.value = .answer(304)
        #expect(await server.sceneNames(token: TOKEN, tag: "\"1796000000\"") == .ok(.same)); #expect(web.seen[1].tag == "\"1796000000\"")
        let table: [(Int, Answer<Tagged<SceneIndex>>)] = [(404, .ok(.none)), (401, .refused), (429, .unreachable), (500, .unreachable)]
        for (status, want) in table { mode.value = .text(status, #"{"error":"x"}"#); #expect(await server.sceneNames(token: TOKEN, tag: "") == want, "\(status)") }
        mode.value = .text(200, "nonsense"); #expect(await server.sceneNames(token: TOKEN, tag: "") == .unreachable)
        // A tag that could not be sent back in a header is kept as none (the security review: it would throw on the next ask).
        mode.value = .text(200, names, etag: "\"bad tag\u{e9}\""); #expect(await server.sceneNames(token: TOKEN, tag: "") == .ok(.fresh(tag: "", value: index, raw: names)))
        let mine = #"{"v":2,"built_at":1,"nodes":[{"id":3,"name":"Detroit techno","count":40}]}"#
        mode.value = .text(200, mine)
        #expect(await server.sceneMine(token: TOKEN, tag: "") == .ok(.fresh(tag: "", value: [MyScene(id: 3, name: "Detroit techno", count: 40)], raw: mine))); #expect(web.seen.last!.path == "/scenes")
        mode.value = .answer(304); #expect(await server.sceneMine(token: TOKEN, tag: "\"7-1\"") == .ok(.same)); #expect(web.seen.last!.tag == "\"7-1\"")
        mode.value = .text(404, #"{"error":"no list yet"}"#); #expect(await server.sceneMine(token: TOKEN, tag: "") == .ok(.none))
        mode.value = .text(200, #"{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[{"key":"a1","title":"First","band":7,"track":9}]}"#)
        #expect(await server.sceneRadio(token: TOKEN, id: 2) == .ok(SceneRadio(id: 2, name: "Leaf", rows: [RecRow(rank: 1, albumId: 1, bandId: 7, title: "First", artist: "", artId: 0, trackId: 9, reason: "", isNew: false)])))
        #expect(web.seen.last!.method == "POST"); #expect(web.seen.last!.path == "/scenes/radio"); #expect(web.seen.last!.body == #"{"id":2}"#)
        mode.value = .text(404, #"{"error":"none"}"#); #expect(await server.sceneRadio(token: TOKEN, id: 2) == .ok(SceneRadio(id: 2, name: "", rows: [])))
        mode.value = .text(401, ""); #expect(await server.sceneRadio(token: TOKEN, id: 2) == .refused)
        #expect(web.seen.allSatisfy { !$0.url.contains(TOKEN) })
        web.stop(); #expect(await server.sceneNames(token: TOKEN, tag: "") == .unreachable)
    }

    /// Spec 037 AC-7, AC-8: with no token the open asks, and no Authorization header at all.
    @Test func withNoTokenTheRadiosAreAskedOpenly() async {
        let mode = Box<Stubbed>(.text(200, names, etag: "\"1\""))
        let web = Web { _ in mode.value }, server = web.server
        #expect(await server.sceneNames(token: nil, tag: "\"0\"") == .ok(.fresh(tag: "\"1\"", value: index, raw: names)))
        mode.value = .text(200, #"{"built_at":1,"id":2,"name":"Leaf","dropped":0,"albums":[]}"#)
        #expect(await server.sceneRadio(token: nil, id: 2) == .ok(SceneRadio(id: 2, name: "Leaf", rows: [])))
        #expect(web.seen.map(\.path) == ["/open/scenes/names", "/open/scenes/radio"]); #expect(web.seen.map(\.auth) == [nil, nil])
        #expect(web.seen[0].tag == "\"0\"" && web.seen[1].body == #"{"id":2}"#)
        mode.value = .text(429, ""); #expect(await server.sceneNames(token: nil, tag: "") == .unreachable)
    }

    // ---- the sync's standing ----
    final class FakeServer: Server, @unchecked Sendable {
        var answer: Answer<Tagged<SceneIndex>> = .unreachable, asked: [String?] = [], onAsk: (@Sendable () async -> Void)?
        func me(token: String) async -> Answer<Int64> { .ok(1) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlists", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("plays", .unreachable) }
        func sceneNames(token: String?, tag: String) async -> Answer<Tagged<SceneIndex>> { asked.append(token); await onAsk?(); return answer }
    }

    @Test func nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m)
        let ask: @Sendable (any Server, String) async -> Answer<Tagged<SceneIndex>> = { srv, t in await srv.sceneNames(token: t, tag: "") }
        #expect(await a.scenes(ask) == .refused); #expect(s.asked.count == 0)
        _ = await a.connect(TOKEN)
        s.answer = .ok(.same); #expect(await a.scenes(ask) == .ok(.same)); #expect(s.asked == [TOKEN])
        s.answer = .unreachable; #expect(await a.scenes(ask) == .unreachable); #expect(m.stateValue!.error == nil)
        s.answer = .refused; #expect(await a.scenes(ask) == .refused); #expect(m.stateValue!.error == SyncState.refused)
        let before = s.asked.count
        s.answer = .ok(.same); #expect(await a.scenes(ask) == .refused); #expect(s.asked.count == before)
        m.stateValue!.error = SyncState.other
        #expect(await HeardSync(server: s, store: m, heard: m).scenes(ask) == .refused); #expect(s.asked.count == before)
        m.stateValue!.error = nil
        let gone = FakeServer(); gone.answer = .ok(.same); gone.onAsk = { await m.clear() }
        #expect(await HeardSync(server: gone, store: m, heard: m).scenes(ask) == .refused)                          // an answer after a disconnect is dropped
        #expect(await HeardSync(server: nil, store: m, heard: m).scenes(ask) == .refused)                           // a build with no server
    }

    /// Spec 037 AC-7: no connection or a guest asks with no token; a connected fan with theirs, and a refused one is told so as before.
    @Test func radiosAreAskedWithTheFansTokenOnlyWhileConnectedAndNotAGuest() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m)
        let ask: @Sendable (any Server, String?) async -> Answer<Tagged<SceneIndex>> = { srv, t in await srv.sceneNames(token: t, tag: "") }
        s.answer = .ok(.same)
        #expect(await a.radios(guest: false, ask) == .ok(.same)); #expect(s.asked == [nil])
        _ = await a.connect(TOKEN)
        #expect(await a.radios(guest: false, ask) == .ok(.same)); #expect(s.asked == [nil, TOKEN])
        #expect(await a.radios(guest: true, ask) == .ok(.same)); #expect(s.asked == [nil, TOKEN, nil])
        s.answer = .refused
        #expect(await a.radios(guest: false, ask) == .refused); #expect(m.stateValue!.error == SyncState.refused)
        s.answer = .ok(.same); #expect(await a.radios(guest: true, ask) == .ok(.same))
        #expect(await HeardSync(server: nil, store: m, heard: m).radios(guest: true, ask) == .unreachable)
    }

    @Test func aScenePlaySaysSoInACodeThePlaysTake() {
        #expect(Origins.scene == "scene@032")
        #expect(Wire.sendable(Listen(key: "t5", at: 5, seconds: 30, outcome: "ended", origin: Origins.scene), now: 10))
    }
}
