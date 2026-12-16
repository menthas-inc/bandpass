import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 026 slice D (AC-10, AC-11): the taste scores on the wire. Ported from TasteSyncTest.kt. Not ported: the `Recs.refs` line of the Like this origin case and the
/// TasteScores half of the 409 case, which are BPLogic's (feed/Recs, feed/TasteScores); the wire half of both is here.
@Suite struct TasteSyncTests {
    // ---- the body ----
    @Test func theBodyIsKeysAndNothingElse() {
        #expect(Wire.tasteBody(["a123", "t456", "a123"]) == #"{"keys":["a123","t456"]}"#)               // a repeat is dropped
        #expect(json(Wire.tasteBody((1...2_000).map { "a\($0)" })!)["keys"]!.array!.count == 2_000)
        let bads: [[String]] = [[], (1...2_001).map { "a\($0)" }, ["a1", "x2"], ["a"], ["a12345678901234567"], ["A1"], ["a1 "]]
        for bad in bads { #expect(Wire.tasteBody(bad) == nil, "\(bad.prefix(2))") }
    }

    // ---- the answer at the boundary ----
    let asked: Set<String> = ["a123", "t456", "a9"]
    func answer(_ scores: String, _ builtAt: String = "1796202000") -> String { #"{"built_at":\#(builtAt),"scores":[\#(scores)]}"# }

    @Test func theAnswerIsWholeNumbersForKeysThatWereAsked() {
        #expect(Wire.tastePage(#"{"built_at":1796202000,"scores":[["a123",713],["t456",0],["a9",1000]],"later":1}"#, asked: asked) == TastePage(builtAt: 1_796_202_000, scores: ["a123": 713, "t456": 0, "a9": 1000]))
        #expect(Wire.tastePage(answer(""), asked: asked) == TastePage(builtAt: 1_796_202_000, scores: [:]))        // nothing scored is an answer
        func many(_ n: Int) -> String { (0..<n).map { #"["a\#($0 + 1)",5]"# }.joined(separator: ",") }
        let all = Set((1...2_001).map { "a\($0)" })
        #expect(Wire.tastePage(answer(many(2_000)), asked: all)?.scores.count == 2_000)
        #expect(Wire.tastePage(answer(many(2_001)), asked: all) == nil)
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        #expect(Wire.tastePage(answer(#"["a123",713]"#), asked: asked)?.scores.count == 1)
        let bads = [
            answer(#"["a7",5]"#),                                              // a key that was not asked
            answer(#"["a123",1001]"#), answer(#"["a123",-1]"#), answer(#"["a123",7.5]"#), answer(#"["a123","7"]"#),
            answer(#"["a123"]"#), answer(#"["a123",7,1]"#), answer(#"[123,7]"#), answer(#""a123""#),
            answer(#"["a123",713]"#, "\"soon\""), answer(#"["a123",713]"#, "4102444801"), answer(#"["a123",713]"#, "0"), answer(#"["a123",713]"#, "1.5"),
            #"{"scores":[["a123",713]]}"#, #"{"built_at":1796202000}"#, #"{"built_at":1796202000,"scores":{}}"#, "[]", "nonsense",
        ]
        for bad in bads { #expect(Wire.tastePage(bad, asked: asked) == nil, "\(bad)") }
    }

    /// AC-15: a play from a list in taste order carries the list's code with this spec's number, which the plays' own pattern takes.
    @Test func aListInTasteOrderHasItsOwnCodeForItsPlays() {
        #expect([Origins.feed, Origins.band, Origins.collection, Origins.wishlist].map(Origins.taste) == ["feed@026", "band@026", "collection@026", "wishlist@026"])
        #expect(Wire.sendable(Listen(key: "t5", at: 5, seconds: 30, outcome: "ended", origin: Origins.taste(Origins.collection)), now: 10))
    }

    /// 027 AC-21: a play from a Like this list says the engine and the order it was listed in, as the web composes it (src/recommend/metrics.ts likeOrigin): the walk in
    /// List order `.1`, in Your taste `.3`, reversed or not. The code is fixed words: no seed, no title, no id, and not the server's own ranking version.
    @Test func aLikeThisPlaySaysItsEngineAndOrderAndNothingOfTheSeed() {
        let orders = [RecOrder(), RecOrder(taste: true), RecOrder(taste: true, reversed: true)]
        #expect(orders.map(\.origin) == ["like@027.1", "like@027.3", "like@027.3"])
        for o in orders {
            #expect(o.origin.wholeMatch(of: /like@027\.[13]/) != nil)
            #expect(Wire.sendable(Listen(key: "a5", at: 5, seconds: 30, outcome: "ended", origin: o.origin), now: 10))      // the plays' own pattern takes it, as server/state.mjs's does
        }
    }

    // ---- the ask, against a stubbed server ----
    @Test func theAskIsAPostOfKeysAndEachStatusIsItsOwnAnswer() async {
        let mode = Box<Stubbed>(.text(200, answer(#"["a123",713]"#)))
        let web = Web { _ in mode.value }, server = web.server
        #expect(await server.taste(token: TOKEN, keys: ["a123", "t456"]) == .ok(TastePage(builtAt: 1_796_202_000, scores: ["a123": 713])))
        let s = web.seen[0]
        #expect(s.method == "POST"); #expect(s.path == "/taste")
        #expect(s.auth == "Bearer \(TOKEN)"); #expect(s.cookie == nil); #expect(s.type == "application/json")
        #expect(s.body == #"{"keys":["a123","t456"]}"#)                                              // no fan, no title, no page: keys alone (BP-3, BP-6)
        let table: [(Int, Tasted)] = [(401, .refused), (404, .none), (409, .away), (429, .tooMany), (503, .away), (500, .away), (400, .away), (413, .away), (302, .away)]
        for (status, want) in table {
            mode.value = status == 302 ? .redirect("/elsewhere") : .text(status, #"{"error":"x"}"#)
            #expect(await server.taste(token: TOKEN, keys: ["a123"]) == want, "\(status)")
        }
        mode.value = .text(200, answer(#"["a7",5]"#)); #expect(await server.taste(token: TOKEN, keys: ["a123"]) == .away)         // a key not asked: no answer
        let before = web.seen.count
        #expect(await server.taste(token: TOKEN, keys: ["nonsense"]) == .away); #expect(web.seen.count == before)                 // what the server would refuse is not sent
        #expect(web.seen.allSatisfy { !$0.url.contains(TOKEN) })
        web.stop(); #expect(await server.taste(token: TOKEN, keys: ["a123"]) == .away)
    }

    /// The server lets two asks of a fan's run at once and answers a third 409 (the web asking at the same moment as the phone). From the wire to the sync's line: what landed
    /// before it is kept by the caller, and the token's standing is untouched: only a 401 is a refusal.
    @Test func aThirdAskAtOnceIsTheTryAgainLineKeepsWhatLandedAndIsNotARefusal() async {
        let keys = (1...3_000).map { "a\($0)" }
        let asks = Box(0), first = keys.prefix(2_000).map { #"["\#($0)",5]"# }.joined(separator: ",")
        let web = Web { _ in asks.value += 1; return asks.value == 1 ? .text(200, answer(first)) : .text(409, #"{"error":"two requests are already running"}"#) }
        let m = Device(); m.tokenValue = TOKEN; m.stateValue = SyncState(fanId: 1)
        let sync = HeardSync(server: web.server, store: m, heard: m)
        guard case .ok(let landed) = await sync.taste(Array(keys.prefix(2_000))) else { Issue.record("first ask"); return }
        #expect(landed.scores.count == 2_000)
        #expect(await sync.taste(Array(keys.dropFirst(2_000))) == .away)
        #expect(m.stateValue!.error == nil)                                                            // not the sync's refusal
        #expect(await sync.taste(["a1"]) == .away); #expect(web.seen.count == 3)                       // and the next ask is still sent
    }

    // ---- the sync's standing ----
    final class FakeServer: Server, @unchecked Sendable {
        var answer: Tasted = .away, asked: [[String]] = [], onAsk: (@Sendable () async -> Void)?
        func me(token: String) async -> Answer<Int64> { .ok(1) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlists", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("plays", .unreachable) }
        func taste(token: String, keys: [String]) async -> Tasted { asked.append(keys); await onAsk?(); return answer }
    }
    let page = TastePage(builtAt: 100, scores: ["a1": 500])

    @Test func nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m)
        #expect(await a.taste(["a1"]) == .refused); #expect(s.asked.count == 0)                         // not connected: nothing is sent
        _ = await a.connect(TOKEN)
        s.answer = .ok(page)
        #expect(await a.taste(["a1"]) == .ok(page)); #expect(s.asked == [["a1"]])
        for why in [Tasted.away, .tooMany, .none] { s.answer = why; #expect(await a.taste(["a1"]) == why); #expect(m.stateValue!.error == nil) }
        s.answer = .refused
        #expect(await a.taste(["a1"]) == .refused); #expect(m.stateValue!.error == SyncState.refused)  // the sync's own refusal (006 AC-10)
        let before = s.asked.count
        s.answer = .ok(page); #expect(await a.taste(["a1"]) == .refused); #expect(s.asked.count == before)
        #expect(await HeardSync(server: s, store: m, heard: m).taste(["a1"]) == .refused); #expect(s.asked.count == before)   // a new process reads the standing
    }

    @Test func anotherAccountsTokenAndABuildWithNoServerAskNothing() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m)
        _ = await a.connect(TOKEN); m.stateValue!.error = SyncState.other
        #expect(await a.taste(["a1"]) == .refused); #expect(s.asked.count == 0)
        m.stateValue!.error = nil
        #expect(await HeardSync(server: nil, store: m, heard: m).taste(["a1"]) == .refused)
        let gone = FakeServer(); gone.answer = .ok(page); gone.onAsk = { await m.clear() }
        #expect(await HeardSync(server: gone, store: m, heard: m).taste(["a1"]) == .refused)            // an answer after a disconnect is dropped
    }
}
