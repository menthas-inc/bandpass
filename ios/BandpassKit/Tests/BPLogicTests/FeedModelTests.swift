import Foundation
import Testing
import BPModel
@testable import BPLogic

/// ui/FeedModel.kt, ui/Common.kt: the feed's lines and entries, "Updated 12 min ago", the status words (EP-14 to EP-16), image addresses, kinds and wish lines.
@Suite struct FeedModelTests {
    func with(_ f: FeedItem, _ edit: (inout FeedItem) -> Void) -> FeedItem { var g = f; edit(&g); return g }

    @Test func aStoryLineSaysNewReleaseOrCountsSupportersAndFollowedFirst() {
        let base = feedItem("a1", 100, supporters: 1, kinds: "nr")
        #expect(FeedModel.line(base, []).text == "New release")
        let bought = with(base) { $0.kinds = "fp"; $0.fans = "5,6,7"; $0.thumbs = "5:11,6:22,7:33,8:0" }
        let line = FeedModel.line(bought, [7])
        #expect(line.newRelease == false); #expect(line.supporters == 3); #expect(line.youFollow == 1)
        #expect(line.text == "3 supporters\n1 you follow")
        #expect(line.avatars == ["https://f4.bcbits.com/img/0000000033_42.jpg", "https://f4.bcbits.com/img/0000000011_42.jpg", "https://f4.bcbits.com/img/0000000022_42.jpg"])
        #expect(FeedModel.line(with(bought) { $0.fans = "5"; $0.supporters = 1 }, []).text == "1 supporter")
        #expect(FeedModel.avatar(0) == nil)
    }

    @Test func aTrackOnAnAlbumOpensTheAlbumTheTrackHighlighted() {
        #expect(FeedModel.albumRoute(with(feedItem("t7", 1)) { $0.albumId = 3; $0.bandId = 9 }) == "album/a/3/9?track=7")
        #expect(FeedModel.albumRoute(with(feedItem("a3", 1)) { $0.bandId = 9; $0.featuredTrackId = 4 }) == "album/a/3/9?track=4")
    }

    @Test func gapsSitBelowEveryRunButTheOldestAndOnlyInStoryOrder() {
        let now: Int64 = 1_790_000_000
        let items = [feedItem("a1", now - 10, kinds: "nr"), feedItem("a2", now - 500, kinds: "nr"), feedItem("a3", now - 900, kinds: "nr")]
        let runs = [FeedRun(id: 1, newest: now, oldest: now - 100), FeedRun(id: 2, newest: now - 400, oldest: now - 600), FeedRun(id: 3, newest: now - 900, oldest: now - 1000)]
        let v = FeedModel.view(items, runs, Selection(range: .all), Facts(nowSeconds: now, heard: ["a2"]))
        #expect(v.shown == 3 && v.total == 3)
        var seen: [String] = []
        for e in v.entries { switch e { case .row(let r): seen.append("\(r.item.key)\(r.heard ? "*" : "")"); case .gap(let g): seen.append("gap\(g.run.id)") } }
        #expect(seen == ["a1", "gap1", "a2*", "gap2", "a3"])
        // Another order has no story order: no gaps.
        let other = FeedModel.view(items, runs, Selection(order: .supporters, range: .all), Facts(nowSeconds: now))
        #expect(other.entries.count == 3)
    }

    @Test func theAgeSaysHowLongAgo() {
        let now: Int64 = 10_000_000_000
        #expect(FeedModel.age(0, now) == "Not updated yet")
        #expect(FeedModel.age(now - 30_000, now) == "Updated just now")
        #expect(FeedModel.age(now - 12 * 60_000, now) == "Updated 12 min ago")
        #expect(FeedModel.age(now - 3 * 3_600_000, now) == "Updated 3 h ago")
        #expect(FeedModel.age(now - 50 * 3_600_000, now) == "Updated 2 d ago")
        #expect(FeedModel.age(now - 50 * 3_600_000, now, refreshing: true) == "Refreshing…")
        #expect(FeedModel.landed(.loading) == .loading); #expect(FeedModel.landed(.failed) == .ready)
    }

    @Test func releaseDatesComeFromTheHeldProjections() throws {
        let rel = Release(key: "a1", type: "a", id: 1, albumId: 1, bandId: 7, title: "T", artist: "A", label: "", artId: 0, bandImageId: 0, releaseDate: 1_700_000_000, tracks: [], featuredTrackId: 0,
                          streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: false)
        var undated = rel; undated.key = "a2"; undated.releaseDate = 0
        let enc = JSONEncoder()
        let rows = [ReleaseRow(key: "a1", projection: String(data: try enc.encode(rel), encoding: .utf8)!, fetchedAt: 0), ReleaseRow(key: "a2", projection: String(data: try enc.encode(undated), encoding: .utf8)!, fetchedAt: 0),
                    ReleaseRow(key: "a3", projection: "not json", fetchedAt: 0)]
        #expect(FeedModel.releaseDates(rows) == ["a1": 1_700_000_000])
    }

    // ---- Common.kt ----
    @Test func aFailureBecomesWhatTheScreenShows() {
        let now: Int64 = 5_000
        #expect(statusOf(nil, now: now, online: true) == .ready); #expect(statusOf(.spent, now: now, online: true) == .ready)
        #expect(statusOf(.paused(until: 9, why: .own), now: now, online: true) == .paused(until: 9, why: .own))
        #expect(statusOf(.rateLimited, now: now, online: true) == .paused(until: now + 3 * 3_600_000, why: .limit))
        #expect(statusOf(.network, now: now, online: true) == .noConnection(slow: true)); #expect(statusOf(.network, now: now, online: false) == .noConnection(slow: false))
        #expect(statusOf(.shape, now: now, online: true) == .changed); #expect(statusOf(.loggedOut, now: now, online: true) == .lapsed)
        #expect(statusOf(.http(status: 500), now: now, online: true) == .failed); #expect(statusOf(.challenge, now: now, online: true) == .failed)
    }

    @Test func theStatusWordsAreTheContractsToTheLetter() {
        let gb = Locale(identifier: "en_GB"), utc = TimeZone(identifier: "UTC")!
        func text(_ s: Status) -> String? { statusText(s, "Couldn't refresh", zone: utc, locale: gb) }
        #expect(text(.loading) == "Refreshing…")
        #expect(text(.noConnection(slow: true)) == "The connection is too slow"); #expect(text(.noConnection(slow: false)) == "No connection")
        #expect(text(.failed) == "Couldn't refresh")
        #expect(text(.paused(until: 15 * 3_600_000 + 5 * 60_000, why: .limit)) == "Paused by Bandcamp's limit until 15:05")
        #expect(text(.paused(until: 15 * 3_600_000 + 5 * 60_000, why: .own)) == "Paused by Bandpass's own limit until 15:05")
        #expect(text(.paused(until: 15 * 3_600_000 + 5 * 60_000, why: .unanswered)) == "Bandcamp isn't answering. Trying again at 15:05")
        #expect(text(.changed) == "Bandcamp changed something: this can't be read right now")
        #expect(text(.ready) == nil); #expect(text(.lapsed) == nil)
        #expect(StatusLine.slow == "Still loading. The connection is slow."); #expect(StatusLine.slowMs == 5_000)
        // EP-16: a press failure reads "<own words>. <status>." when it is the connection or a pause, else only the own words.
        #expect(failedLine(.network, "Couldn't update your wishlist", now: 0, online: false, zone: utc, locale: gb) == "Couldn't update your wishlist. No connection.")
        #expect(failedLine(.paused(until: 15 * 3_600_000, why: .own), "Couldn't play this", now: 0, online: true, zone: utc, locale: gb) == "Couldn't play this. Paused by Bandpass's own limit until 15:00.")
        #expect(failedLine(.shape, "Couldn't play this", now: 0, online: true) == "Couldn't play this")
        #expect(failedLine(nil, "Couldn't play this", now: 0, online: true) == "Couldn't play this")
    }

    @Test func imagesKindsAndWishLines() {
        #expect(imageUrl(12) == "https://f4.bcbits.com/img/0000000012_10.jpg"); #expect(imageUrl(12, size: 9) == "https://f4.bcbits.com/img/0000000012_9.jpg"); #expect(imageUrl(0) == nil)
        func r(_ type: String, kind: String = "", preorder: Bool = false, tracks: Int = 1, price: Double = 0, currency: String = "") -> CollectionRow {
            CollectionRow(list: "owned", key: "\(type)1", type: type, itemId: 1, bandId: 1, albumId: 0, artId: 0, featuredTrackId: 0, title: "T", artist: "A", supporters: 0, purchasable: true, preorder: preorder,
                          trackCount: tracks, price: price, currency: currency, added: 0, position: 0, fetchedAt: 0, kind: kind)
        }
        #expect(kindOf(r("a")) == "Album"); #expect(kindOf(r("t")) == "Track"); #expect(kindOf(r("a", kind: "Subscription")) == "Subscription")
        let us = Locale(identifier: "en_US")
        #expect(wishLine(r("a", tracks: 9, price: 9, currency: "USD"), locale: us) == "Album · 9 tracks · $9")
        #expect(wishLine(r("a", tracks: 1, price: 7.5, currency: "USD"), locale: us) == "Album · 1 track · $7.50")
        #expect(wishLine(r("t", price: 1, currency: "USD"), locale: us) == "Track · $1")
        #expect(wishLine(r("a", preorder: true, price: 9, currency: "USD"), locale: us) == "Album · preorder")
        #expect(wishLine(r("a", tracks: 2), locale: us) == "Album · 2 tracks")
        #expect(wishLine(r("t", price: 3, currency: "??"), locale: us) == "Track · ??3")                 // a code that is no currency stands as written
    }

    @Test func theOrderLabelsOfTheLists() {
        #expect(ListSelection().orderLabel("Purchase order") == "Purchase order")
        #expect(ListSelection(reversed: true).orderLabel("Purchase order") == "Purchase order, reversed")
        #expect(ListSelection(order: .supporters).orderLabel("x") == "Supporters, most first"); #expect(ListSelection(order: .supporters, reversed: true).orderLabel("x") == "Supporters, fewest first")
        #expect(ListSelection(order: .following).orderLabel("x") == "Fans you follow, most first"); #expect(ListSelection(order: .following, reversed: true).orderLabel("x") == "Fans you follow, fewest first")
        #expect(ListSelection(order: .taste).orderLabel("x") == "Closest to your taste first"); #expect(ListSelection(order: .taste, reversed: true).orderLabel("x") == "Furthest from your taste first")
        #expect(ListSelection(order: .random).orderLabel("x") == "Random")
        #expect(Selection().orderLabel == "Newest first"); #expect(Selection(order: .released, reversed: true).orderLabel == "Release date, oldest first")
    }
}
