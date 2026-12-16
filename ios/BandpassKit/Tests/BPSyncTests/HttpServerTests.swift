import Foundation
import Testing
import BPModel
@testable import BPSync

/// What the section 9 header of parity-behaviour asks of the connection itself: https only, an ephemeral session with no cookie and no cache, the token in the header alone,
/// 20 seconds (5 for Like, taste and scene asks), and one sync at a time. Extra to the Kotlin cases, which ran against a local server.
@Suite struct HttpServerTests {
    @Test func onlyHttpsIsAServer() {
        for bad in ["http://sync.example.test", "", "sync.example.test", "ftp://sync.example.test", "https://", "https://user:pw@sync.example.test", "file:///tmp/x"] { #expect(HttpServer(base: bad) == nil, "\(bad)") }
        #expect(HttpServer(base: "https://sync.example.test") != nil); #expect(HttpServer(base: "https://sync.example.test/") != nil)
    }

    @Test func theDefaultSessionHasNoCookieNoCacheAndNoWaiting() {
        let c = HttpServer.makeSession().configuration
        #expect(c.httpCookieStorage == nil); #expect(!c.httpShouldSetCookies); #expect(c.urlCache == nil); #expect(!c.waitsForConnectivity)
        #expect(c.requestCachePolicy == .reloadIgnoringLocalAndRemoteCacheData)
        #expect(c.identifier == nil)                                                       // ephemeral: nothing written to disk
    }

    @Test func theTokenIsAHeaderAndTheTimeoutsAreTheSectionNinesOwn() async {
        let web = Web { _ in .text(200, "{}") }, server = web.server
        _ = await server.me(token: TOKEN)
        _ = await server.heard(token: TOKEN, since: 0, add: [], now: 0)
        _ = await server.like(token: TOKEN, seeds: [LikeSeed.SeedKey("a", 1)], buyers: [])
        _ = await server.taste(token: TOKEN, keys: ["a1"])
        _ = await server.sceneAlbum(token: TOKEN, keys: ["a1"])
        _ = await server.sceneRadio(token: TOKEN, id: 3)
        _ = await server.recs(token: TOKEN, tag: "", fan: 1)
        let by = Dictionary(grouping: web.seen, by: \.path)
        #expect(by["/me"]![0].method == "GET"); #expect(by["/me"]![0].type == nil); #expect(by["/sync/heard"]![0].method == "POST")
        #expect(by["/like"]![0].timeout == 5); #expect(by["/taste"]![0].timeout == 5); #expect(by["/scenes/album"]![0].timeout == 5); #expect(by["/scenes/radio"]![0].timeout == 5)
        #expect(by["/me"]![0].timeout == 20); #expect(by["/sync/heard"]![0].timeout == 20); #expect(by["/recs"]![0].timeout == 20)
        #expect(web.seen.count == 7)
        for s in web.seen { #expect(s.auth == "Bearer \(TOKEN)"); #expect(!s.url.contains(TOKEN)); #expect(!s.body.contains(TOKEN)); #expect(s.cookie == nil) }
        #expect(by["/scenes/album"]![0].body == #"{"keys":["a1"]}"#)
    }

    @Test func aBodyOverTheCapIsNotReadAndOneAtTheCapIs() async {
        let size = Box(1_000_000)
        let web = Web { _ in
            // `{"fan_id":1,"items":[],"pad":"..."}` padded to exactly `size` bytes.
            let head = #"{"fan_id":1,"items":[],"pad":""#, tail = "\"}"
            return .text(200, head + String(repeating: "x", count: size.value - head.utf8.count - tail.utf8.count) + tail)
        }
        let server = web.server
        guard case .ok = await server.recs(token: TOKEN, tag: "", fan: 1) else { Issue.record("a body at the cap is read"); return }
        size.value = 1_000_001
        #expect(await server.recs(token: TOKEN, tag: "", fan: 1) == .unreachable)
    }

    final class Overlap: Server, @unchecked Sendable {
        private let lock = NSLock(); private var inflight = 0, most = 0
        var maxInflight: Int { lock.lock(); defer { lock.unlock() }; return most }
        private func enter() { lock.lock(); inflight += 1; most = max(most, inflight); lock.unlock() }
        private func leave() { lock.lock(); inflight -= 1; lock.unlock() }
        func me(token: String) async -> Answer<Int64> { enter(); for _ in 0..<20 { await Task.yield() }; leave(); return .ok(9) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { enter(); for _ in 0..<20 { await Task.yield() }; leave(); return .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlists", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("plays", .unreachable) }
    }

    /// Kotlin's mutex held across suspension; an actor alone is re-entered at every await.
    @Test func twoSyncsAtOnceRunOneAfterTheOther() async {
        let s = Overlap(), d = Device(), c = Box<Int64>.clock()
        let sync = HeardSync(server: s, store: d, heard: d, now: { c.value })
        async let a = sync.connect(TOKEN), b = sync.connect(TOKEN), x = sync.list(force: true), y = sync.disconnect()
        let outcomes = await [a, b]; _ = await (x, y)
        #expect(outcomes == [.ok, .ok]); #expect(s.maxInflight == 1)
    }
}
