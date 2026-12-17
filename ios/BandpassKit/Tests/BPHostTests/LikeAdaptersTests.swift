import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/LikeAdaptersTest.kt (7; the manifest case is Android's): spec 020 slice B (AC-23, AC-24; BP-4), the cases of src/host/search.test.ts.
@Suite struct LikeAdaptersTests {
    private let fx = Fixtures.json("search-autocomplete.json")
    private func hits(_ part: String) -> [SearchHit] { ok(Search.parse(fx[part]!.jsonString)) }
    private func answer(_ part: String) -> Got<Reply> { reply(fx[part]!.jsonString) }

    @Test func aResultKeepsItsOwnAddressAsHostAndPath() {
        let okHits = hits("ok")
        #expect(okHits.first { $0.kind == .label }?.address == Address(host: "labelone.bandcamp.com", path: ""))
        #expect(okHits.first { $0.id == 3000000001 }?.address == Address(host: "artisttwo.bandcamp.com", path: "/album/album-one")) // a bare path
        #expect(okHits.first { $0.id == 3000000004 }?.address == Address(host: "music.artistthree.com", path: "/album/album-three")) // an absolute one, on the artist's own domain
        let live = hits("captured")
        #expect(live.first { $0.id == 3301158852 }?.address == Address(host: "fourtet.bandcamp.com", path: "/album/parallel"))
        #expect(live.first { $0.id == 3915593408 }?.address == Address(host: "xkalay.com", path: "/track/spiral-2-the-other-side"))
        #expect(live.allSatisfy { $0.address != nil })
    }

    @Test func onlyAReleaseAnArtistOrALabelAddressIsALink() {
        #expect(Search.link("https://fourtet.bandcamp.com/album/sixteen-oceans") == SeedLink(kind: "a", host: "fourtet.bandcamp.com", path: "/album/sixteen-oceans", text: "sixteen oceans"))
        #expect(Search.link(" https://Bicep.bandcamp.com/track/Opal-Four-Tet-Remix-2/ ") == SeedLink(kind: "t", host: "bicep.bandcamp.com", path: "/track/opal-four-tet-remix-2", text: "opal four tet remix 2"))
        #expect(Search.link("https://fourtet.bandcamp.com/album/parallel?from=fanpub_fnb#t3") == SeedLink(kind: "a", host: "fourtet.bandcamp.com", path: "/album/parallel", text: "parallel"))
        #expect(Search.link("https://fourtet.bandcamp.com/music") == SeedLink(kind: "b", host: "fourtet.bandcamp.com", path: "", text: "fourtet"))
        #expect(Search.link("http://x-kalay.bandcamp.com") == SeedLink(kind: "b", host: "x-kalay.bandcamp.com", path: "", text: "x-kalay"))
        #expect(Search.link("https://music.artistthree.com/album/album-three") == SeedLink(kind: "a", host: "music.artistthree.com", path: "/album/album-three", text: "album three"))
        #expect(Search.link("https://music.artistthree.com/") == SeedLink(kind: "b", host: "music.artistthree.com", path: "", text: "artistthree"))
        let no = [
            "https://bandcamp.com/somefan", "https://bandcamp.com/somefan/feed", "https://bandcamp.com/search?q=burial", "https://www.bandcamp.com/",
            "https://fourtet.bandcamp.com/merch", "https://fourtet.bandcamp.com/album/a/b", "https://user:pw@fourtet.bandcamp.com/album/x", "https://fourtet.bandcamp.com:8443/album/x",
            "ftp://fourtet.bandcamp.com/album/x", "intent://fourtet.bandcamp.com/album/x", "fourtet.bandcamp.com/album/x", "sixteen oceans", "", "https://a.b.bandcamp.com/",
            "https://fourtet.bandcamp.com/album/" + String(repeating: "x", count: 400),
        ]
        for n in no { #expect(Search.link(n) == nil, "\(n)") }
    }

    /// S6's must-not: never a different release of the same name.
    @Test func aLinkIsAcceptedOnlyWhenAResultsOwnAddressEqualsItHostAndPath() {
        let live = hits("captured")
        func match(_ url: String) -> Int64? { Search.match(Search.link(url)!, live)?.id }
        #expect(match("https://fourtet.bandcamp.com/album/parallel") == 3301158852)
        #expect(match("https://fourtet.bandcamp.com/album/parallel-2") == nil) // the same artist, another page
        #expect(match("https://someoneelse.bandcamp.com/album/parallel") == nil) // the same name on another artist's page
        #expect(match("https://fourtet.bandcamp.com/track/parallel") == nil) // a track's link is never an album's row
        #expect(match("https://fourtet.bandcamp.com/music") == 3437273216)
        #expect(match("https://fourtet2.bandcamp.com") == nil)
        // An artist on their own domain answers with it for their bandcamp subdomain (bug 2026-11-10); the path must still match,
        // and a path on another subdomain is not this release.
        #expect(match("https://x-kalay.bandcamp.com/album/spiral-2-the-other-side") == 3272020696)
        #expect(match("https://x-kalay.bandcamp.com/track/spiral-2-the-other-side") == 3915593408)
        #expect(Search.match(Search.link("https://x-kalay.bandcamp.com/music")!, live + hits("ok"))?.bandId == 1865430809)
        #expect(match("https://fourtet.bandcamp.com/track/spiral-2-the-other-side") == nil)
        #expect(Search.match(Search.link("https://music.artistthree.com/album/album-three")!, hits("ok"))?.id == 3000000004)
    }

    @Test func sharedTextIsCutToTwoKilobytesAndOnlyItsLinkIsTaken() {
        #expect(Search.shared("Parallel, by Four Tet\nhttps://fourtet.bandcamp.com/album/parallel?from=x.")?.path == "/album/parallel")
        #expect(Search.shared("(https://fourtet.bandcamp.com/album/parallel)")?.path == "/album/parallel")
        #expect(Search.shared("listen: https://fourtet.bandcamp.com !")?.kind == "b")
        // The first address that is one; a fan's page before it is passed over.
        #expect(Search.shared("https://bandcamp.com/somefan https://a.bandcamp.com/track/x https://b.bandcamp.com/album/y")?.path == "/track/x")
        for no in ["hello", "", "https://bandcamp.com/somefan", "see fourtet.bandcamp.com/album/parallel", "javascript:alert(1)"] { #expect(Search.shared(no) == nil, "\(no)") }
        #expect(Search.shared(String(repeating: "x", count: 2000) + " https://a.bandcamp.com/album/b")?.path == "/album/b")
        #expect(Search.shared(String(repeating: "x", count: 2048) + " https://a.bandcamp.com/album/b") == nil) // past the cut: never read
    }

    @Test func theLookupAsksAtMostThreeTimesWithNoFanAndStopsAtTheRow() async {
        let sent = Sent()
        let answers = Box(["captured"])
        let call: Call = { r in sent.add(r); let a = answers.value; return answer(a[min(sent.requests.count - 1, a.count - 1)]) }
        func asked() -> [[String]] { sent.requests.map { [$0.json!["search_text"]!.string!, $0.json!["search_filter"]!.string!] } }
        let one = ok(await Search.lookup(call, Search.link("https://fourtet.bandcamp.com/album/sixteen-oceans")!))
        #expect(one?.id == 3104888983)
        #expect(asked() == [["sixteen oceans", "a"]])
        #expect(sent.requests[0].json!["fan_id"] == .null) // a lookup does not join the person's search profile
        #expect(sent.requests[0].path == "/api/bcsearch_public_api/1/autocomplete_elastic"); #expect(sent.requests[0].method == "POST")
        // A common slug: once more with the artist's words, then the artist's words alone (bugs 2026-11-10, 2026-11-17).
        sent.clear(); answers.value = ["empty", "empty", "widened"]
        let hit = ok(await Search.lookup(call, Search.link("https://pi-pi-pi.bandcamp.com/track/meadow")!))!
        #expect(asked() == [["meadow", "t"], ["meadow pi pi pi", "t"], ["pi pi pi", "t"]])
        #expect(hit.albumId == 2967876637) // the track's album is what is asked by
        sent.clear(); answers.value = ["empty"]
        #expect(await Search.lookup(call, Search.link("https://nobody.bandcamp.com/album/nothing")!) == .ok(nil)); #expect(sent.requests.count == 3)
        sent.clear()
        #expect(await Search.lookup(call, Search.link("https://nobody.bandcamp.com/music")!) == .ok(nil)); #expect(sent.requests.count == 1) // an artist: their name is the only text
        sent.clear(); answers.value = ["moved"]
        #expect(await Search.lookup(call, Search.link("https://a.bandcamp.com/album/b")!) == .fail(.shape)); #expect(sent.requests.count == 1)
        sent.clear()
        let paused: Call = { r in sent.add(r); return .fail(.paused(until: 5)) }
        #expect(await Search.lookup(paused, Search.link("https://a.bandcamp.com/album/b")!) == .fail(.paused(until: 5))); #expect(sent.requests.count == 1)
    }

    @Test func aThinSeedsBuyerListIsOnePageAndTheSlowOrdersIsStillTwo() async {
        let sent = Sent()
        let call: Call = { r in sent.add(r); return reply(Fixtures.text(r.path.hasSuffix("/initial") ? "supporters-initial.json" : "supporters-thumbs.json")) }
        let first = ok(Collectors.parseInitial(Fixtures.text("supporters-initial.json")))
        #expect(first.fans.allSatisfy { !$0.name.isEmpty })
        #expect(first.more && first.token != nil, "the fixture's first page says there is more")
        let one = ok(await Collectors.fetch(call, type: "a", id: 5, pages: 1))
        #expect(sent.requests.map(\.path) == ["/api/tralbumcollectors/2/initial"])
        #expect(one.fanIds == first.fans.map(\.fanId).reduce(into: [Int64]()) { if !$0.contains($1) { $0.append($1) } }); #expect(!one.complete)
        sent.clear(); _ = await Collectors.fetch(call, type: "a", id: 5)
        #expect(sent.requests.count == 2)
    }
}

final class Box<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock(); private var v: T
    init(_ v: T) { self.v = v }
    var value: T { get { lock.withLock { v } } set { lock.withLock { v = newValue } } }
}
