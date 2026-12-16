import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 036 on the wire: POST /picks (the body, the whole answer checked, unasked albums dropped), and the statuses.
@Suite struct PicksWireTests {
    let keys = ["a100", "a101", "a102"]

    @Test func theBodyIsTheSharedFixtureAndAsksOnlyWhatTheServerTakes() {
        #expect(Wire.picksBody(keys, PickAsk("like", seeds: ["a100", "t7"])).map(json) == json(wireFixture["picks"]!["body"]!.jsonString))
        #expect(Wire.picksBody(["a1", "a2"], PickAsk("taste")) == #"{"keys":["a1","a2"],"by":"taste"}"#)
        #expect(Wire.picksBody(["a1", "a1"], PickAsk("popular")) == #"{"keys":["a1"],"by":"popular"}"#)
        #expect(Wire.picksBody(["a1"], PickAsk("second", radio: 0)) == #"{"keys":["a1"],"by":"second","radio":0}"#)
        #expect(Wire.picksBody([], PickAsk("taste")) == nil)
        #expect(Wire.picksBody((0...2_000).map { "a\($0)" }, PickAsk("taste")) == nil)
        #expect(Wire.picksBody(["t1"], PickAsk("taste")) == nil)                                  // an album only
        #expect(Wire.picksBody(["a1"], PickAsk("luck")) == nil)
        #expect(Wire.picksBody(["a1"], PickAsk("like")) == nil)                                    // like wants seeds
        #expect(Wire.picksBody(["a1"], PickAsk("like", seeds: (1...11).map { "a\($0)" })) == nil)
        #expect(Wire.picksBody(["a1"], PickAsk("like", seeds: ["x"])) == nil)
        #expect(Wire.picksBody(["a1"], PickAsk("second")) == nil)                                  // second wants a radio
    }

    @Test func theAnswerIsReadWholeAndAnAlbumNotAskedIsDropped() {
        let asked: Set<String> = Set(keys)
        #expect(Wire.picksPage(wireFixture["picks"]!["answer"]!.jsonString, asked: asked) == PickPage(builtAt: 1_799_999_990, picks: ["a100": 5, "a101": 12]))
        #expect(Wire.picksPage(#"{"built_at":1,"picks":[["a1",5],["a9",6]]}"#, asked: ["a1"]) == PickPage(builtAt: 1, picks: ["a1": 5]))      // a9 was not asked
        #expect(Wire.picksPage(#"{"built_at":1,"picks":[["a1",5],["a1",6]]}"#, asked: ["a1"])?.picks == ["a1": 5])                              // a repeat keeps the first
        #expect(Wire.picksPage(#"{"built_at":1,"picks":[]}"#, asked: ["a1"]) == PickPage(builtAt: 1, picks: [:]))
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        let bads = [
            #"{"picks":[["a1",11]]}"#, #"{"built_at":0,"picks":[]}"#, #"{"built_at":"1","picks":[]}"#, #"{"built_at":4102444801,"picks":[]}"#, #"{"built_at":1}"#,
            #"{"built_at":1,"picks":[["a1","11"]]}"#, #"{"built_at":1,"picks":[["a1",0]]}"#, #"{"built_at":1,"picks":[["a1",1.5]]}"#, #"{"built_at":1,"picks":[["a1"]]}"#,
            #"{"built_at":1,"picks":[["t1",11]]}"#, #"{"built_at":1,"picks":[["a1",11],"x"]}"#, "nonsense",
        ]
        for bad in bads { #expect(Wire.picksPage(bad, asked: ["a1", "t1"]) == nil, "\(bad)") }
        let many = (0...2_000).map { "[\"a\($0 + 1)\",5]" }.joined(separator: ",")
        #expect(Wire.picksPage(#"{"built_at":1,"picks":[\#(many)]}"#, asked: ["a1"]) == nil)
    }

    @Test func theStatusesAreTheServers() async {
        let seen = Box<[String]>([])
        for (status, want): (Int, Picked) in [(401, .refused), (404, .none), (429, .tooMany), (500, .away)] {
            let web = Web { r in seen.value.append(r.path); return .text(status, "{}") }
            #expect(await web.server.picks(token: TOKEN, ask: PickAsk("taste"), keys: ["a1"]) == want)
        }
        let ok = Web { _ in .text(200, #"{"built_at":5,"picks":[["a1",9]]}"#) }
        #expect(await ok.server.picks(token: TOKEN, ask: PickAsk("taste"), keys: ["a1"]) == .ok(PickPage(builtAt: 5, picks: ["a1": 9])))
        #expect(await Web { _ in .text(200, "{}") }.server.picks(token: TOKEN, ask: PickAsk("taste"), keys: ["a1"]) == .away)   // a 200 of another shape
        #expect(seen.value == ["/picks", "/picks", "/picks", "/picks"])
        // What the server would refuse is not sent.
        let web = Web { _ in .text(200, "{}") }
        #expect(await web.server.picks(token: TOKEN, ask: PickAsk("like"), keys: ["a1"]) == .away); #expect(web.seen.isEmpty)
    }
}
