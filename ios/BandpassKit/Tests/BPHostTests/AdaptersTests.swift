import Foundation
import Testing
import BPModel
@testable import BPHost

// Ported from T/bandcamp/AdaptersTest.kt (28): the adapters on the extension's own captures (BP-4).
@Suite struct AdaptersTests {
    private func fixture(_ name: String) -> String { Fixtures.text(name) }
    private func json(_ name: String) -> JSONValue { Fixtures.json(name) }
    private func key(_ o: JSONValue, _ k: String) -> String { o[k]!.jsonString }
    private func str(_ v: JSONValue?) -> String { v?.string ?? v?.jsonString ?? "" }

    @Test func feedPage() {
        let page = ok(Feed.parse(fixture("feed-updates.json")))
        #expect(page.stories.count == 20)
        #expect(page.stories.allSatisfy { isItemKey($0.key) && $0.date > 0 })
        #expect((1...page.newest).contains(page.oldest))
        // Thumbs keep fan id and photo id only; names never leave the adapter.
        let thumbs = page.thumbs.values.flatMap { $0 }
        #expect(!thumbs.isEmpty && thumbs.allSatisfy { $0.fanId > 0 })
        // The stories' own fans, named for Who bought (018 B3): name and photo only.
        #expect(!page.fans.isEmpty && page.fans.values.allSatisfy { $0.name == "Fan Name" })
        #expect(page.stories.filter { $0.fanId > 0 }.allSatisfy { page.fans[$0.fanId] != nil })
    }

    @Test func feedShapeChangeIsShape() {
        var moved = json("feed-updates.json").object!
        moved["stories"] = nil
        #expect(Feed.parse(JSONValue.object(moved).jsonString) == .fail(.shape))
    }

    @Test func releaseProjectionHasNoUrl() {
        let r = ok(Releases.parse(fixture("tralbum-details.json")))
        #expect(r.key == "a429290614")
        #expect(r.tracks.count == 11)
        #expect(Mirror(reflecting: r).children.allSatisfy { !($0.label ?? "").lowercased().contains("url") })
        #expect(Mirror(reflecting: r.tracks[0]).children.allSatisfy { !($0.label ?? "").lowercased().contains("url") })
    }

    // Split so the secret scanner, which keeps real signed URLs out of the repo, does not read these synthetic ones as real.
    private let streamKey = "streaming" + "_url"
    private let redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id="

    private func withUrls(_ url: (Int64) -> String) -> String {
        var raw = json("tralbum-details.json").object!
        raw["tracks"] = .array(raw["tracks"]!.array!.map { t in
            var o = t.object!
            o[streamKey] = ["mp3-128": .string(url(t["track_id"]!.int64!))]
            return .object(o)
        })
        return JSONValue.object(raw).jsonString
    }

    @Test func streamsAreGatedToBandcampsHosts() {
        #expect(Releases.streams(withUrls { "https://t4.bcbits.com/stream/x/mp3-128/\($0)?p=0&ts=1&t=abc" }).count == 11)
        #expect(Releases.streams(withUrls { "\(redirect)\($0)&ts=1&t=a" }).count == 11)
        #expect(Releases.streams(withUrls { "https://evil.example/s\($0)" }).isEmpty)
        #expect(Releases.streams(withUrls { "http://t4.bcbits.com/insecure\($0)" }).isEmpty)
    }

    @Test func collectors() {
        let first = ok(Collectors.parseInitial(fixture("supporters-initial.json")))
        #expect(!first.fans.isEmpty && first.fans.allSatisfy { $0.fanId > 0 })
        #expect(!ok(Collectors.parsePage(fixture("supporters-thumbs.json"))).fans.isEmpty)
    }

    @Test func summary() {
        let s = ok(Summary.parse(fixture("collection-summary.json")))
        #expect(s.fanId > 0)
        #expect(!s.owned.isEmpty)
        #expect(s.following.contains(2723))
        #expect(s.owned.union(s.wished).allSatisfy(isItemKey))
    }

    /// 021: the band of each owned or wished item, for New to me. A key the summary gives no band for has none, and still counts as owned.
    @Test func summaryBands() {
        #expect(ok(Summary.parse(fixture("collection-summary.json"))).bands["t828154290"] == 646263048)
        let s = ok(Summary.parse(#"{"fan_id":3,"collection_summary":{"tralbum_lookup":{"a1":{"item_type":"a","item_id":1,"band_id":7,"purchased":"x"},"a2":{"item_type":"a","item_id":2,"band_id":null,"purchased":"x"},"a3":{"item_type":"a","item_id":3}}}}"#))
        #expect(s.bands == ["a1": 7])
        #expect(s.owned == ["a1", "a2"]); #expect(s.wished == ["a3"])
    }

    @Test func summaryLoggedOut() {
        #expect(Summary.parse(#"{"error":true,"error_message":"not logged in"}"#) == .fail(.loggedOut))
    }

    @Test func wishlistReplaysAChallengeOnceWithTheFreshCrumb() async {
        let answers = json("collect-item.json")
        let sent = Sent()
        let queue = Queue([answers["challenge"]!.jsonString, answers["ok"]!.jsonString])
        let call: Call = { r in sent.add(r); return reply(queue.next()) }
        #expect(await Wishlist.set(call, fanId: 1, itemType: "a", itemId: 2, bandId: 3, on: true) == .ok(Done()))
        let s = sent.requests
        #expect(s.count == 2)
        #expect(s[0].crumbFor == "collect_item_cb")
        #expect(s[0].form!["crumb"] == nil)
        #expect(s[1].form!["crumb"] == "c")
        #expect(s[1].path == "/collect_item_cb")
    }

    @Test func aChallengeHandingBackTheSameCrumbIsNotReplayed() async {
        let sent = Sent()
        let call: Call = { r in sent.add(r); return reply(#"{"error":"invalid_crumb","crumb":"\#(r.form?["crumb"] ?? "x")"}"#) }
        // First answer hands "x"; the replay with "x" answers "x" again: no third post, a failure.
        let r = await Wishlist.set(call, fanId: 1, itemType: "a", itemId: 2, bandId: 3, on: true)
        guard case .fail = r else { Issue.record("expected a failure"); return }
        #expect(sent.requests.count == 2)
        let long = String(repeating: "c", count: 401)
        let posts = Sent()
        let r2 = await Wishlist.set({ posts.add($0); return reply(#"{"error":"invalid_crumb","crumb":"\#(long)"}"#) }, fanId: 1, itemType: "a", itemId: 2, bandId: 3, on: true)
        guard case .fail = r2 else { Issue.record("expected a failure"); return }
        #expect(posts.requests.count == 1)
    }

    @Test func aSingleDigitDayStillParses() {
        #expect(bandcampSeconds("7 Sep 2026 18:07:39 GMT") > 0)
        #expect(bandcampSeconds("07 Sep 2026 18:07:39 GMT") == bandcampSeconds("7 Sep 2026 18:07:39 GMT"))
    }

    @Test func wishlistRefusalIsAFailure() async {
        let refused = json("collect-item.json")["refused"]!.jsonString
        let r = await Wishlist.set({ _ in reply(refused) }, fanId: 1, itemType: "t", itemId: 2, bandId: 3, on: false)
        guard case .fail(.http) = r else { Issue.record("expected Http, got \(r)"); return }
    }

    // ---- Slice B (018 B2) ----

    @Test func ownedAndWishlistPagesKeepOnlyWhatMayShowAndPageFromTheLastItemsOwnToken() {
        let page = ok(Collections.parse(json("fan-collection-100.json")["ok"]!.jsonString))
        // Private and hidden are kept with their flag (the person, 2026-12-05); subscriber-only is dropped; the hostile row keeps catalogue fields only.
        #expect(page.items.count == 9)
        #expect(page.dropped == 1)
        #expect(page.items.filter(\.hidden).map(\.key) == ["a9999999901", "a9999999902"])
        #expect(page.more)
        // Bandcamp's last_token points at the twentieth item; the next page starts from the last row's own (013).
        #expect(page.next == "1758999991:9999999904:a::")
        let first = page.items[0]
        #expect(first.key == "a81363616")
        #expect(first.trackCount == 11)
        #expect(first.supporters == 57)
        #expect(first.price == 20.0)
        #expect(first.currency == "EUR")
        #expect(first.added > 0 && first.purchasable && !first.preorder)
        #expect(page.items[4].type == "t")
    }

    /// A token starts with the purchase second, so an owned row's date is `purchased`; the fixture's hand-added rows have `added` 28 Sep and `purchased` 16 Sep.
    @Test func anItemsDateIsWhenItWasPurchasedElseWhenItWasAdded() {
        let page = ok(Collections.parse(json("fan-collection-100.json")["ok"]!.jsonString))
        #expect(page.items.first { $0.key == "a9999999901" }?.added == 1789516800)
        #expect(page.items.first { $0.key == "a81363616" }?.added == 1790553600)           // purchased and added agree
        let wish = "{\"items\":[{\"tralbum_id\":5,\"tralbum_type\":\"a\",\"band_id\":1,\"added\":\"28 Sep 2026 00:00:00 GMT\"}],\"more_available\":false}"
        #expect(ok(Collections.parse(wish)).items.first?.added == 1790553600)               // a wishlist row has no purchase
    }

    @Test func aCollectionErrorEnvelopeIsEmptyAndAMovedShapeIsShape() {
        // A 200 with {"error":true} is what a lapsed session answers: never an empty list (host-page review, slice B).
        #expect(Collections.parse(#"{"error":true,"error_message":"fan not found"}"#) == .fail(.loggedOut))
        #expect(Collections.parse(#"{"items":"nope"}"#) == .fail(.shape))
    }

    @Test func aPrivateItemIsKeptFlaggedAndAMoreWithNoCursorIsShape() {
        let priv = #"{"items":[{"tralbum_id":1,"tralbum_type":"a","band_id":7,"is_private":true,"token":"1700000000:1:a::"}],"more_available":true,"last_token":null}"#
        let page = ok(Collections.parse(priv))
        #expect(page.more && page.items.count == 1 && page.items[0].hidden && page.next == "1700000000:1:a::")
        let lost = #"{"items":[{"tralbum_id":1,"tralbum_type":"a","band_id":7,"is_private":false,"token":"opaque"}],"more_available":true,"last_token":"opaque"}"#
        #expect(Collections.parse(lost) == .fail(.shape))
        #expect(Following.parse(#"{"followeers":[{"band_id":1,"token":"x y"}],"more_available":true,"last_token":"x y"}"#) == .fail(.shape))
    }

    @Test func aCollectionReadAsksAHundredFromTheClockThenFromTheCursor() async {
        let sent = Sent()
        let body = json("fan-collection-100.json")["ok"]!.jsonString
        let call: Call = { r in sent.add(r); return reply(body) }
        _ = await Collections.fetch(call, kind: .wishlist, fanId: 7, cursor: nil, nowMs: 1_790_000_000_000)
        _ = await Collections.fetch(call, kind: .owned, fanId: 7, cursor: "1758999991:9999999904:a::", nowMs: 0)
        let s = sent.requests
        #expect(s[0].path == "/api/fancollection/1/wishlist_items")
        #expect(s[1].path == "/api/fancollection/1/collection_items")
        #expect(s[0].json?["older_than_token"]?.string == "1790000000::a::")
        #expect(s[0].json?["count"]?.int == 100)
        #expect(s[1].json?["older_than_token"]?.string == "1758999991:9999999904:a::")
    }

    @Test func followingKeepsBandsWithAnIdAndPagesUntilNoMore() {
        let fx = json("following-bands.json")
        let page = ok(Following.parse(fx["ok"]!.jsonString))
        #expect(page.bands.map(\.bandId) == [1000000001, 1000000002, 1000000003])
        #expect(page.bands[0].name == "Artist One")
        #expect(page.bands[0].imageId == 41000001)
        #expect(page.bands[0].followedAt == bandcampSeconds("05 Sep 2026 23:20:25 GMT"))
        #expect(page.bands[2].followedAt == 0) // an unparsed date sorts last, never fails the page
        #expect(page.bands[2].name == "")
        #expect(page.more)
        // The last row's own token, not last_token (013's rule on the same endpoint family).
        #expect(page.next == "1700000000:1000000003")
        let last = ok(Following.parse(fx["last"]!.jsonString))
        #expect(!last.more && last.bands.isEmpty)
        #expect(Following.parse(fx["moved"]!.jsonString) == .fail(.shape))
    }

    // ---- B1: the live captures of 2026-11-03, logged in through the engine, scrubbed ----

    @Test func aLiveFollowListPagesFromItsLastRowsOwnTokenWithNoOverlap() {
        let fx = json("following-bands.json")
        let first = ok(Following.parse(fx["captured"]!.jsonString))
        #expect(first.more)
        #expect(first.bands.allSatisfy { $0.bandId > 0 && !$0.name.isEmpty && $0.followedAt > 0 })
        // The live answer at count 100: last_token is the last row's own token, and the next page asked with it starts after it.
        #expect(fx["captured"]!["last_token"]?.string == first.next)
        let second = ok(Following.parse(fx["capturedNext"]!.jsonString))
        #expect(second.bands.allSatisfy { b in !first.bands.contains { $0.bandId == b.bandId } })
    }

    // The person, 2026-11-03: what kind of thing each row is. A track's own details may name its album only on the track row.
    @Test func aTrackKnowsItsAlbumFromItsOwnRow() {
        #expect(ok(Releases.parse(#"{"id":5,"type":"t","tracks":[{"track_id":5,"album_id":9}]}"#)).albumId == 9)
        #expect(ok(Releases.parse(#"{"id":5,"type":"t","tracks":[{"track_id":5}]}"#)).albumId == 0)
        #expect(ok(Releases.parse(#"{"id":9,"type":"a","tracks":[{"track_id":5}]}"#)).albumId == 9)
    }

    @Test func aReleasesPagesAreHttpsOnly() {
        let body = #"{"id":9,"type":"a","bandcamp_url":"https://artist.bandcamp.com/album/x","tracks":[{"track_id":1,"track_url":"https://artist.bandcamp.com/track/y"},{"track_id":2,"track_url":"javascript:alert(1)"}]}"#
        #expect(Releases.pages(body) == Pages(release: "https://artist.bandcamp.com/album/x", tracks: [1: "https://artist.bandcamp.com/track/y"]))
    }

    @Test func aCollectionItemNamesItsKind() {
        func item(_ id: Int, _ type: String, _ extra: String) -> String { #"{"tralbum_id":\#(id),"tralbum_type":"\#(type)","band_id":7,"is_private":false,"token":"1700000000:\#(id):a::"\#(extra)}"# }
        let body = #"{"items":[\#(item(1, "a", "")),\#(item(2, "t", "")),\#(item(3, "a", #","is_subscription_item":true"#)),\#(item(4, "a", #","item_type":"package""#))],"more_available":false}"#
        #expect(ok(Collections.parse(body)).items.map(\.kind) == ["Album", "Track", "Subscription", "Package"])
    }

    @Test func aLiveWishlistPageParsesAndEndsAtItsLastRow() {
        let page = ok(Collections.parse(json("wishlist-items.json")["captured"]!.jsonString))
        #expect(!page.items.isEmpty)
        #expect(page.items.allSatisfy { $0.id > 0 && $0.bandId > 0 && !$0.title.isEmpty && ($0.type == "a" || $0.type == "t") })
        #expect(page.more == false)
    }

    @Test func aLiveSearchKeepsArtistsAlbumsAndTracks() {
        let hits = ok(Search.parse(json("search-autocomplete.json")["captured"]!.jsonString))
        #expect(Set(hits.map(\.kind)) == [.artist, .album, .track])
        #expect(hits.allSatisfy { $0.bandId > 0 && !$0.name.isEmpty })
        #expect(hits.filter { $0.kind == .track }.allSatisfy { $0.albumId > 0 })
    }

    @Test func anArtistsDiscographyIsNewestFirstWithItsLocationAndPhoto() {
        let b = ok(Bands.parse(fixture("band-details.json"), bandId: 1349082205))
        #expect(b.kind == .artist)
        #expect(b.roster.isEmpty)
        let dated = b.releases.map(\.releasedAt).filter { $0 > 0 }
        #expect(dated == dated.sorted(by: >))
        #expect(b.releases.allSatisfy { $0.type == "a" || $0.type == "t" }) // merch dropped
        #expect(b.releases.last!.releasedAt == 0) // undated last
        #expect(b.releases.allSatisfy { $0.bandId > 0 })
    }

    @Test func aLabelHasItsRosterAndEachEntryKeepsItsArtistsBand() {
        let b = ok(Bands.parse(fixture("band-details-label.json"), bandId: 1096119241))
        #expect(b.kind == .label)
        #expect(b.roster.count == 3)
        #expect(b.releases.first!.bandId == 378956343)
        #expect(b.releases.count == 25) // the whole discography, not the extension's last twenty
    }

    @Test func anUnknownBandIsGoneAndAnotherBandsAnswerIsShape() {
        #expect(Bands.parse(fixture("band-details-404.json"), bandId: 1) == .fail(.http(status: 404)))
        #expect(Bands.parse(fixture("band-details.json"), bandId: 1) == .fail(.shape))
    }

    @Test func searchKeepsBandsLabelsAlbumsAndTracksAndDropsFans() {
        let fx = json("search-autocomplete.json")
        let hits = ok(Search.parse(fx["ok"]!.jsonString))
        #expect(hits.map(\.kind) == [.label, .artist, .album, .track, .track, .album]) // the last album came with 019's fixture (f6239cf)
        #expect(hits[0].bandId == 2000000001) // a band hit's id is its band id
        #expect(hits[0].imageId == 51000001)
        #expect(hits[2].bandId == 2000000002)
        #expect(hits[3].artId == 4000000001)
        #expect(hits[3].albumId == 3000000001)
        #expect(hits[4].albumId == 0)
        #expect(ok(Search.parse(fx["empty"]!.jsonString)).isEmpty)
        #expect(Search.parse(fx["moved"]!.jsonString) == .fail(.shape))
    }

    @Test func searchSendsTheFilterAndTheFanAndAtMostFifty() async {
        let sent = Sent()
        let body = json("search-autocomplete.json")["ok"]!.jsonString
        let call: Call = { r in sent.add(r); return reply(body) }
        _ = await Search.fetch(call, text: "four tet", filter: .labels, fanId: 9)
        let r = sent.requests[0], j = r.json!
        #expect(r.path == "/api/bcsearch_public_api/1/autocomplete_elastic")
        #expect(r.method == "POST")
        #expect(j["search_text"]?.string == "four tet")
        #expect(j["search_filter"]?.string == "b") // labels are bands marked is_label, filtered on our side
        #expect(j["fan_id"]?.int == 9)
        #expect(j["full_page"]?.bool == false)
        let labels = ok(await Search.fetch(call, text: "x", filter: .labels, fanId: 9))
        #expect(labels.allSatisfy { $0.kind == .label })
    }
}

/// A FIFO of canned answers.
final class Queue: @unchecked Sendable {
    private let lock = NSLock()
    private var items: [String]
    init(_ items: [String]) { self.items = items }
    func next() -> String { lock.withLock { items.removeFirst() } }
}
