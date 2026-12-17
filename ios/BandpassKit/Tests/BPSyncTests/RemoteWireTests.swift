import Foundation
import Testing
import BPModel
@testable import BPSync

/// 038 B2: the server's own captured streams (server/__fixtures__, made by remote.mjs), read whole; anything cut, mistyped or unknown is nothing.
@Suite struct RemoteWireTests {
    private func lines(_ name: String) -> [String] {
        let text = (try? String(contentsOf: Repo.root.appendingPathComponent("server/__fixtures__/\(name)"), encoding: .utf8)) ?? ""
        return text.split(separator: "\n").map(String.init).filter { $0.hasPrefix("data: ") }
    }

    @Test func theCapturedStateWithItsQueueReadsWhole() throws {
        let all = lines("remote-live.txt")
        #expect(all.count == 2)
        let e = try #require(RemoteWire.event(all[0]))
        #expect(e.now == 1_797_422_400_000)
        guard case .state(let s) = e.body else { Issue.record("a state"); return }
        #expect(s.player == "Pixel 9" && s.v == 1 && s.index == 0 && s.positionMs == 41_000 && s.ageMs == 0 && s.sounding && !s.starting && s.durationMs == 215_000 && s.did == nil && !s.no && !s.you)
        let q = try #require(s.queue)
        #expect(q.count == 2 && q[0].title == "Lantern Hours" && q[0].lead && q[0].origin == "fy" && q[0].scene == 12 && q[0].sceneName == "Dub techno" && q[0].pick == 3333 && q[0].how == "fit")
        #expect(q[1].trackId == 3334 && q[1].albumId == 2222 && q[1].type == "a" && q[1].scene == -1)
        guard case .state(let answer) = try #require(RemoteWire.event(all[1])).body else { Issue.record("a state"); return }
        #expect(answer.did == "7f3a0b1c-0000-4000-8000-000000000001" && !answer.sounding && answer.positionMs == 41_500 && answer.queue == nil)
    }

    @Test func theCapturedNoPlayerWatchedAndPressRead() throws {
        let all = lines("remote-player.txt")
        #expect(all.count == 4)
        guard case .state(let none) = try #require(RemoteWire.event(all[0])).body else { Issue.record("a state"); return }
        #expect(none.player == nil && none.fresh)
        #expect(RemoteWire.event(all[1])?.body == .watched(false) && RemoteWire.event(all[2])?.body == .watched(true))
        #expect(RemoteWire.event(all[3])?.body == .press(id: "7f3a0b1c-0000-4000-8000-000000000001", from: "Mac", .pause))
    }

    @Test func lostBeatAndTheYieldsFigures() {
        #expect(RemoteWire.event(#"data: {"event":"lost","to":"Mac","now":5}"#) == RemoteEvent(now: 5, .lost(to: "Mac")))
        #expect(RemoteWire.event(#"data: {"event":"beat","now":5}"#) == RemoteEvent(now: 5, .beat))
        guard case .state(let s)? = RemoteWire.event(#"data: {"event":"state","player":{"name":"Pixel 9"},"you":true,"quiet":true,"v":2,"index":0,"positionMs":9,"ageMs":3,"sounding":false,"starting":false,"durationMs":0,"note":"","did":"d","plays":2,"playedS":31,"heard":true,"now":5}"#)?.body else { Issue.record("a state"); return }
        #expect(s.you && s.quiet && s.plays == 2 && s.playedS == 31 && s.heard)
        guard case .state(let over)? = RemoteWire.event(#"data: {"event":"state","player":null,"was":"Pixel 9","now":5}"#)?.body else { Issue.record("a state"); return }
        #expect(over.player == nil && over.was == "Pixel 9" && !over.fresh)
    }

    @Test func everyPressOfTheClosedListReads() {
        func press(_ rest: String) -> RemoteDo? {
            // The server spreads a press's fields after the sender's name, so a move's own `from` replaces it.
            let name = #""who":"Mac","#
            return if case .press(_, _, let d)? = RemoteWire.event(#"data: {"event":"press","id":"i",\#(name)\#(rest),"now":1}"#)?.body { d } else { nil }
        }
        let ref = #"{"bandId":1,"type":"a","tralbumId":2,"trackId":3,"title":"T","artist":"A","artId":4,"album":"L"}"#
        #expect(press(#""press":"albumStep","by":-1"#) == .albumStep(-1) && press(#""press":"seek","ms":4000"#) == .seek(ms: 4000))
        #expect(press(#""press":"jump","v":3,"at":2"#) == .jump(v: 3, at: 2) && press(#""press":"remove","v":3,"at":2"#) == .remove(v: 3, at: 2))
        #expect(press(#""press":"move","v":3,"from":1,"to":4"#) == .move(v: 3, from: 1, to: 4) && press(#""press":"clear","v":3"#) == .clear(v: 3))
        #expect(press(#""press":"yield""#) == .yield && press(#""press":"retry""#) == .retry)
        #expect(press(#""press":"add","refs":[\#(ref)],"next":true"#)?.refs == 1)
        #expect(press(#""press":"album","refs":[\#(ref)],"source":"Playing X""#)?.refs == 1)
        guard case .start(let q)? = press(#""press":"start","queue":{"source":"S","items":[\#(ref)],"index":0,"positionMs":0}"#) else { Issue.record("a start"); return }
        #expect(q == SavedQueue(source: "S", items: [TrackRef(bandId: 1, type: "a", tralbumId: 2, trackId: 3, title: "T", artist: "A", artId: 4, album: "L")], index: 0, positionMs: 0))
    }

    @Test func aCutLineAWrongTypeAndAnUnknownPressAreNothing() throws {
        let good = try #require(lines("remote-live.txt").first)
        #expect(RemoteWire.event(String(good.dropLast(40))) == nil)                      // cut
        #expect(RemoteWire.event(good.replacingOccurrences(of: #""index":0"#, with: #""index":"0""#)) == nil)
        #expect(RemoteWire.event(good.replacingOccurrences(of: #""type":"a""#, with: #""type":"x""#)) == nil)
        #expect(RemoteWire.event(good.replacingOccurrences(of: #""trackId":3333"#, with: #""trackId":"3333""#)) == nil)
        #expect(RemoteWire.event(#"data: {"event":"press","id":"i","who":"Mac","press":"format","now":1}"#) == nil)
        #expect(RemoteWire.event(#"data: {"event":"press","id":"i","who":"Mac","press":"seek","ms":-3,"now":1}"#) == nil)
        #expect(RemoteWire.event(#"data: {"event":"press","who":"Mac","press":"pause","now":1}"#) == nil)
        #expect(RemoteWire.event(#"data: {"event":"unheard-of","now":1}"#) == nil)
        #expect(RemoteWire.event(#"data: {"event":"beat"}"#) == nil)                       // no clock
        #expect(RemoteWire.event(": a comment") == nil && RemoteWire.event("") == nil)
    }

    @Test func aRefBeyondTheQueuesFieldsIsRebuiltWithoutThem() throws {
        let e = try #require(RemoteWire.event(#"data: {"event":"state","player":{"name":"P"},"v":1,"queue":[{"bandId":1,"type":"t","tralbumId":2,"trackId":2,"title":"a  ​b","url":"https://x"}],"index":0,"positionMs":0,"ageMs":0,"sounding":false,"starting":false,"durationMs":0,"note":"","now":1}"#))
        guard case .state(let s) = e.body else { return }
        #expect(s.queue?.first?.title == "a b")
        // a queue whose index is outside it is no state
        #expect(RemoteWire.event(#"data: {"event":"state","player":{"name":"P"},"v":1,"queue":[],"index":3,"positionMs":0,"ageMs":0,"sounding":false,"starting":false,"durationMs":0,"note":"","now":1}"#) == nil)
    }

    @Test func thePostsBodiesAreWhatTheServerTakes() throws {
        var p = RemotePost()
        p.claim = true; p.v = 4; p.index = 1; p.positionMs = 900; p.sounding = true; p.durationMs = 5; p.note = "n"
        p.queue = [TrackRef(bandId: 1, type: "a", tralbumId: 2, trackId: 3, title: "T")]
        let o = try #require(JSONValue(parsing: RemoteWire.postBody(p))?.object)
        #expect(o["claim"] == true && o["v"] == 4 && o["index"] == 1 && o["positionMs"] == 900 && o["sounding"] == true && o["starting"] == false && o["note"] == "n" && o["did"] == nil && o["plays"] == nil)
        #expect(o["queue"]?.array?.first?["trackId"] == 3)
        var a = RemotePost(); a.did = "x"; a.no = true; a.plays = 2; a.playedS = 30; a.heard = true
        let ao = try #require(JSONValue(parsing: RemoteWire.postBody(a))?.object)
        #expect(ao["did"] == "x" && ao["no"] == true && ao["plays"] == 2 && ao["playedS"] == 30 && ao["heard"] == true && ao["queue"] == nil)
        var end = RemotePost(); end.end = true
        #expect(JSONValue(parsing: RemoteWire.postBody(end)) == ["end": true])
        let press = try #require(JSONValue(parsing: RemoteWire.pressBody(id: "i", .move(v: 3, from: 1, to: 2)))?.object)
        #expect(press["id"] == "i" && press["press"] == "move" && press["v"] == 3 && press["from"] == 1 && press["to"] == 2)
        let start = try #require(JSONValue(parsing: RemoteWire.pressBody(id: "i", .start(SavedQueue(source: "S", items: [TrackRef(bandId: 1, type: "a", tralbumId: 2, trackId: 3)], index: 0, positionMs: 0))))?.object)
        #expect(start["press"] == "start" && start["queue"]?["source"] == "S" && start["queue"]?["items"]?.array?.count == 1)
    }
}

private extension RemoteDo {
    var refs: Int? { switch self { case .album(let r, _), .add(let r, _): r.count; default: nil } }
}
