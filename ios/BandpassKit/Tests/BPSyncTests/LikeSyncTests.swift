import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 020 slice B (AC-13, AC-22, AC-26): Like this on the wire. The body and the answer are the shared fixture's, which holds the server's own answer. Ported from LikeSyncTest.kt.
@Suite struct LikeSyncTests {
    let fx = wireFixture["like"]!
    var answer: String { fx["answer"]!.jsonString }
    func seeds(_ pairs: [(String, Int64)]) -> [LikeSeed.SeedKey] { pairs.map { LikeSeed.SeedKey($0.0, $0.1) } }

    // ---- the body ----
    @Test func theBodyIsTheFixturesSeedsAndBuyersAndNothingElse() {
        #expect(fx["body"] == json(Wire.likeBody(seeds([("a", 100)]), buyers: [11, 22])))
        // No buyers, no key: the server refuses an empty list.
        #expect(Wire.likeBody(seeds([("t", 6)])) == #"{"seeds":[["t",6]]}"#)
        let big = json(Wire.likeBody(seeds((1...25).map { ("a", Int64($0)) }), buyers: (1...300).map { Int64($0) }))
        #expect(Set(big.object!.keys) == ["seeds", "buyers"])
        #expect(big["seeds"]!.array!.count == 20); #expect(big["buyers"]!.array!.count == 200)
    }

    // ---- the answer at the boundary ----
    @Test func theServersAnswerIsReadWithEveryFieldAndWithOnlyTheOnesAlwaysThere() {
        let page = Wire.likePage(answer)!
        #expect(page == LikePage(builtAt: 1_728_000_000_000, version: "like@020.1", known: 6, looked: 6, thin: true, items: [
            LikeItem(type: "a", id: 9, title: "Album", artist: "Artist", band: 7, label: 3, art: 55, track: 5, fans: 6, k: 6),
            LikeItem(type: "a", id: 10, title: "Bare", artist: "", band: 0, label: 0, art: 0, track: 0, fans: 5, k: 5),
            LikeItem(type: "t", id: 6, title: "Single", artist: "Artist", band: 7, label: 0, art: 56, track: 6, fans: 5, k: 5),
        ]))
        #expect(page.items.map(\.key) == ["a9", "a10", "t6"])
    }

    func with(_ items: String, _ head: String = #""built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false"#) -> String { "{\(head),\"items\":[\(items)]}" }
    let good = #"{"type":"a","id":9,"title":"Album","fans":6}"#

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        #expect(Wire.likePage(with(good))!.items.count == 1)
        #expect(Wire.likePage(with(""))!.items.count == 0)                              // a thin answer has no list, and is an answer
        func many(_ n: Int) -> String { (0..<n).map { #"{"type":"a","id":\#($0 + 1),"title":"T","fans":1}"# }.joined(separator: ",") }
        #expect(Wire.likePage(with(many(500)))!.items.count == 500)
        for bad in [
            with(many(501)),
            with(good, #""built_at":1728000000,"version":"recs@1","known":6,"looked":6,"thin":false"#),             // a version of another shape
            with(good, #""built_at":1728000000,"version":"like@<b>","known":6,"looked":6,"thin":false"#),
            with(good, #""built_at":"soon","version":"like@020.1","known":6,"looked":6,"thin":false"#),
            with(good, #""built_at":9999999999999,"version":"like@020.1","known":6,"looked":6,"thin":false"#),
            with(good, #""built_at":1728000000,"version":"like@020.1","known":-1,"looked":6,"thin":false"#),
            with(good, #""built_at":1728000000,"version":"like@020.1","known":6,"looked":1000000000000000000,"thin":false"#),   // the security review: no count past what an archive holds
            with(good, #""built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":"no""#),
            #"{"built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false,"items":{}}"#, "[]", "nonsense",
        ] { #expect(Wire.likePage(bad) == nil, "\(bad.prefix(120))") }
    }

    /// The person, 2026-11-19: one bad row must not cost the list; a list with no sound row is no answer.
    @Test func oneItemOfAnotherShapeIsLeftOutAndAListWithNoSoundItemIsNoAnswer() {
        let bads = [
            #"{"type":"a","id":"9","title":"Album","fans":6}"#, #"{"type":"x","id":9,"title":"Album","fans":6}"#, #"{"type":"a","id":0,"title":"Album","fans":6}"#,
            #"{"type":"a","id":9,"title":"","fans":6}"#, #"{"type":"a","id":9,"title":"\#(String(repeating: "x", count: 301))","fans":6}"#, #"{"type":"a","id":9,"title":"Album"}"#,
            #"{"type":"a","id":9,"title":"Album","fans":6,"band":-7}"#, #"{"type":"a","id":9,"title":"Album","fans":6,"k":1000000000000}"#, #"{"type":"a","id":9,"title":"Album","fans":6,"track":1.5}"#, #"{"type":"a","id":9,"title":"Album","fans":6,"artist":7}"#, "7",
        ]
        let page = Wire.likePage(with((bads + [good]).joined(separator: ",")))!
        #expect(page.items == [LikeItem(type: "a", id: 9, title: "Album", artist: "", band: 0, label: 0, art: 0, track: 0, fans: 6, k: 0)])
        #expect(Wire.likePage(with(bads.joined(separator: ","))) == nil)
    }

    @Test func wordsAreCleanedAndCutAndAReleaseNamedTwiceIsKeptOnce() {
        let page = Wire.likePage(with(#"{"type":"a","id":9,"title":"Evil\#u{202E}title\#u{200B}\nnext  line","artist":"\#(String(repeating: "y", count: 300))","fans":6,"k":3,"surprise":[1]},{"type":"a","id":9,"title":"Again","fans":1}"#))!
        #expect(page.items.count == 1)
        #expect(page.items[0].title == "Eviltitle next line"); #expect(page.items[0].artist.utf16.count == 200); #expect(page.items[0].k == 3)
    }

    /// 027 AC-10, AC-12: the answer names what it answered, in the server's own words; an artist's or a label's answer names nothing.
    @Test func theAnswersWordsForTheSeedAreReadCleanedAndCutAndAnotherShapeIsNoAnswer() {
        let head = #""built_at":1728000000,"version":"like@020.1","known":6,"looked":6,"thin":false"#
        let named = Wire.likePage(with(good, head + #","seed":{"title":"Colour\ngrade","artist":"Tirzah","later":1}"#))!
        #expect(named.seedTitle == "Colour grade" && named.seedArtist == "Tirzah")
        let long = Wire.likePage(with(good, head + #","seed":{"title":"\#(String(repeating: "x", count: 300))"}"#))!
        #expect(long.seedTitle.utf16.count == 200); #expect(long.seedArtist == "")        // drawn as every word of the server's is; no artist is no artist
        let plain = Wire.likePage(with(good))!; #expect(plain.seedTitle == "" && plain.seedArtist == "")
        // What it answered for: an album or a track, or not said (a server from before the field).
        func typed(_ type: String) -> String? { Wire.likePage(with(good, head + #","seed":{\#(type)"title":"T"}"#))?.seedType }
        #expect([typed(#""type":"a","#), typed(#""type":"t","#), typed("")] == ["a", "t", ""])
        #expect(typed(#""type":"b","#) == nil); #expect(typed(#""type":7,"#) == nil)
        for bad in [#""seed":"Colourgrade""#, #""seed":{}"#, #""seed":{"title":7}"#, #""seed":{"title":""}"#, #""seed":{"title":"\#(String(repeating: "x", count: 301))"}"#,
                    #""seed":{"title":"T","artist":["Tirzah"]}"#, #""seed":{"title":"T","artist":"\#(String(repeating: "y", count: 301))"}"#, #""seed":null"#] {
            #expect(Wire.likePage(with(good, head + "," + bad)) == nil, "\(bad.prefix(60))")
        }
    }

    // ---- the ask, against a stubbed server ----
    @Test func theAskIsAPostWithEveryIdInTheBodyAndEachStatusIsItsOwnAnswer() async {
        let mode = Box<Stubbed>(.text(200, answer))
        let web = Web { _ in mode.value }, server = web.server
        guard case .ok(let ok) = await server.like(token: TOKEN, seeds: seeds([("a", 100)]), buyers: [11, 22]) else { Issue.record("no list"); return }
        #expect(ok.items.count == 3)
        let s = web.seen[0]
        #expect(s.method == "POST"); #expect(s.path == "/like")                          // no id in the path or a query string (AC-7)
        #expect(s.auth == "Bearer \(TOKEN)"); #expect(s.cookie == nil); #expect(s.type == "application/json")
        #expect(fx["body"] == json(s.body)); #expect(!s.url.contains(TOKEN))
        let table: [(Int, Liked)] = [(401, .refused), (404, .noData), (409, .busy), (429, .tooMany), (503, .away), (500, .away), (400, .away), (302, .away)]
        for (status, want) in table {
            mode.value = status == 302 ? .redirect("/elsewhere") : .text(status, #"{"error":"x"}"#)
            #expect(await server.like(token: TOKEN, seeds: seeds([("a", 100)]), buyers: []) == want, "\(status)")
        }
        mode.value = .text(200, #"{"built_at":"soon"}"#); #expect(await server.like(token: TOKEN, seeds: seeds([("a", 100)]), buyers: []) == .away)      // another shape is no answer
        let before = web.seen.count
        mode.value = .redirect("/elsewhere"); _ = await server.like(token: TOKEN, seeds: seeds([("a", 100)]), buyers: []); #expect(web.seen.count == before + 1)    // a redirect is not followed
        web.stop(); #expect(await server.like(token: TOKEN, seeds: seeds([("a", 100)]), buyers: []) == .away)
    }

    // ---- the sync's standing ----
    struct Ask: Equatable { let seeds: [LikeSeed.SeedKey], buyers: [Int64] }
    final class FakeServer: Server, @unchecked Sendable {
        var answer: Liked = .away, asked: [Ask] = [], onAsk: (@Sendable () async -> Void)?
        func me(token: String) async -> Answer<Int64> { .ok(1) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlists", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("plays", .unreachable) }
        func like(token: String, seeds: [LikeSeed.SeedKey], buyers: [Int64]) async -> Liked { asked.append(Ask(seeds: seeds, buyers: buyers)); await onAsk?(); return answer }
    }
    let page = LikePage(builtAt: 1, version: "like@020.1", known: 30, looked: 30, thin: false, items: [LikeItem(type: "a", id: 9, title: "Album", artist: "Artist", band: 7, label: 0, art: 55, track: 5, fans: 6, k: 6)])

    @Test func nothingIsAskedWithNoTokenAndARefusedTokenStopsTheAsking() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m), one = seeds([("a", 100)])
        #expect(await a.like(one) == .refused); #expect(s.asked.count == 0)             // not connected: nothing is sent
        _ = await a.connect(TOKEN)
        s.answer = .ok(page)
        #expect(await a.like(one, buyers: [11, 22]) == .ok(page))
        #expect(s.asked == [Ask(seeds: one, buyers: [11, 22])])
        for why in [Liked.away, .tooMany, .noData, .busy] { s.answer = why; #expect(await a.like(one) == why); #expect(m.stateValue!.error == nil) }
        s.answer = .refused
        #expect(await a.like(one) == .refused); #expect(m.stateValue!.error == SyncState.refused)     // the sync's own refusal (006 AC-10)
        let before = s.asked.count
        s.answer = .ok(page); #expect(await a.like(one) == .refused); #expect(s.asked.count == before)
        // A new process on the same store reads the standing and asks nothing either.
        #expect(await HeardSync(server: s, store: m, heard: m).like(one) == .refused); #expect(s.asked.count == before)
    }

    @Test func anotherAccountsTokenAsksNothingAndAnAnswerAfterADisconnectIsDropped() async {
        let s = FakeServer(), m = Device(), a = HeardSync(server: s, store: m, heard: m), one = seeds([("a", 100)])
        _ = await a.connect(TOKEN); m.stateValue!.error = SyncState.other
        #expect(await a.like(one) == .refused); #expect(s.asked.count == 0)
        m.stateValue!.error = nil
        let gone = FakeServer(); gone.answer = .ok(page); gone.onAsk = { await m.clear() }
        #expect(await HeardSync(server: gone, store: m, heard: m).like(one) == .refused)
        #expect(await HeardSync(server: nil, store: m, heard: m).like(one) == .away)    // a build with no server
    }
}
