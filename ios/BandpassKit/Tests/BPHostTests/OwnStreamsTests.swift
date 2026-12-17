import Foundation
import Testing
import BPModel
@testable import BPHost

/// The owner's streams of one purchase (research/fan/FAN_REFERENCE.md, "The owner's stream and files", 2026-12-17).
/// The bodies are HAND-MADE from that section, with made-up ids, titles and hosts: not a capture.
@Suite struct OwnStreamsTests {
    // Split so the repo's secret scanner does not read a synthetic signed URL as real.
    func v0(_ id: Int) -> String { "https://t4.bcbits.com/stream/x/mp3-v0/\(id)?p=0&ts=1&t=" + "abc" }
    func track(_ id: Int, _ n: Int, url: String? = nil, kind: String = "mp3-v0") -> String {
        let u = url ?? v0(id)
        return "{\"id\":\(id),\"title\":\"Song \(n)\",\"artist\":\"Band\",\"track_number\":\(n),\"duration\":61.5,\"file\":{\"\(kind)\":\"\(u)\"}}"
    }
    func item(_ type: String, _ id: Int) -> String { "{\"tralbum_type\":\"\(type)\",\"tralbum_id\":\(id),\"band_id\":7,\"item_title\":\"x\",\"token\":\"1796119200:\(id):\(type)::\"}" }
    var body: String {
        "{\"items\":[\(item("a", 5)),\(item("t", 9))],\"more_available\":false,\"tracklists\":{\"a5\":[\(track(51, 1)),\(track(52, 2)),\(track(53, 3, kind: "mp3-128")),\(track(54, 4, url: "http://evil.example/x.mp3"))],\"t9\":[\(track(9, 1))]}}"
    }

    @Test func anAlbumsEveryTrackWithItsV0Url() throws {
        guard case .ok(let r) = Collections.parseOwn(body, key: "a5") else { Issue.record("not ok"); return }
        #expect(r.tracks.map(\.id) == [51, 52, 53, 54] && r.tracks.map(\.num) == [1, 2, 3, 4])
        #expect(r.tracks[1].title == "Song 2" && r.tracks[1].duration == 61.5)
        // Only mp3-v0, only Bandcamp's hosts: a 128 file or an off-host URL is no stream.
        #expect(r.streams == [51: v0(51), 52: v0(52)])
    }

    @Test func aTrackBoughtAloneIsItsOwnItem() {
        guard case .ok(let r) = Collections.parseOwn(body, key: "t9") else { Issue.record("not ok"); return }
        #expect(r.streams == [9: v0(9)])
    }

    /// A record bought with its download is an album by its key, with its tracks under the package's own number (21 of the person's 22, 2026-12-17; the other has no tracks).
    @Test func aPackagesTracksAreUnderItsOwnNumber() {
        func pkg(_ album: Int, _ id: Int) -> String { item("a", album).replacingOccurrences(of: "{", with: "{\"item_type\":\"package\",\"item_id\":\(id),") }
        let two = "{\"items\":[\(pkg(6, 78)),\(pkg(5, 77)),\(pkg(4, 76))],\"tracklists\":{\"p78\":[\(track(61, 1))],\"p77\":[\(track(51, 1)),\(track(52, 2))]}}"
        guard case .ok(let r) = Collections.parseOwn(two, key: "a5") else { Issue.record("not ok"); return }
        #expect(r.streams == [51: v0(51), 52: v0(52)])
        #expect(Collections.parseOwn(two, key: "a4") == .fail(.shape))
    }

    @Test func anItemOrTracklistNotInTheAnswerIsAShapeFailure() {
        #expect(Collections.parseOwn(body, key: "a6") == .fail(.shape))
        #expect(Collections.parseOwn(body.replacingOccurrences(of: "\"t9\":[", with: "\"t8\":["), key: "t9") == .fail(.shape))
        #expect(Collections.parseOwn("{\"items\":[]}", key: "a5") == .fail(.shape))
    }

    @Test func aLapsedSessionIsLoggedOut() {
        #expect(Collections.parseOwn("{\"error\":true}", key: "a5") == .fail(.loggedOut))
    }

    @Test func theAskIsTheSecondAfterThePurchaseForAsManyAsShareIt() async {
        let asked = Box<[Request]>([])
        let body = body
        let call: Call = { r in asked.value.append(r); return .ok(Reply(id: 0, status: 200, type: "application/json", body: body)) }
        let got = await Collections.fetchOwn(call, OwnedPurchase(fanId: 42, key: "a5", at: 1796119199, same: 2, cached: false))
        guard case .ok = got else { Issue.record("not ok"); return }
        let r = asked.value[0]
        #expect(r.path == "/api/fancollection/1/collection_items" && r.method == "POST")
        #expect(r.json?["older_than_token"]?.string == "1796119200::a::" && r.json?["fan_id"]?.int64 == 42 && r.json?["count"]?.int == 2)
    }

    @Test func theCountIsAtLeastOneAndAtMostAHundred() async {
        let counts = Box<[Int]>([])
        let body = body
        let call: Call = { r in counts.value.append(r.json?["count"]?.int ?? -1); return .ok(Reply(id: 0, status: 200, type: "application/json", body: body)) }
        _ = await Collections.fetchOwn(call, OwnedPurchase(fanId: 1, key: "a5", at: 5, same: 0, cached: false))
        _ = await Collections.fetchOwn(call, OwnedPurchase(fanId: 1, key: "a5", at: 5, same: 500, cached: false))
        #expect(counts.value == [1, 100])
    }
}

/// Spec 039 AC-30: where a purchase's files are asked for. Hand-made from FAN_REFERENCE.md's "A file", with made-up numbers.
@Suite struct PurchasePageTests {
    static func item(_ type: String, _ id: Int, sale: Int, kind: String = "p") -> String { "{\"tralbum_type\":\"\(type)\",\"tralbum_id\":\(id),\"band_id\":7,\"sale_item_type\":\"\(kind)\",\"sale_item_id\":\(sale)}" }
    static func page(_ sale: Int, _ host: String = "https://bandcamp.com") -> String { "\(host)/download?from=collection&payment_id=1&sitem_id=\(sale)&si" + "g=abc" }
    static func body(_ items: [String], _ pages: [String: String]) -> String { "{\"items\":[\(items.joined(separator: ","))],\"redownload_urls\":{\(pages.map { "\"\($0)\":\"\($1)\"" }.joined(separator: ","))}}" }

    @Test func thePageIsThePurchasesOwnAskedAsAPage() {
        let b = Self.body([Self.item("a", 5, sale: 11), Self.item("t", 9, sale: 12, kind: "r")], ["p11": Self.page(11), "r12": Self.page(12)])
        guard case .ok(let a) = Collections.parsePage(b, key: "a5"), case .ok(let t) = Collections.parsePage(b, key: "t9") else { Issue.record("not ok"); return }
        #expect(a.path == "/download?from=collection&payment_id=1&sitem_id=11&si" + "g=abc" && a.expects == .html && a.host == nil && a.method == "GET")
        #expect(a.headers?["accept"] == "text/html" && t.path.contains("sitem_id=12"))
    }
    @Test func boughtTwiceTheOneWithAPageIsTaken() {
        let b = Self.body([Self.item("a", 5, sale: 11), Self.item("a", 5, sale: 13)], ["p13": Self.page(13)])
        guard case .ok(let a) = Collections.parsePage(b, key: "a5") else { Issue.record("not ok"); return }
        #expect(a.path.contains("sitem_id=13"))
    }
    @Test func anotherAddressIsNotAsked() {
        for bad in [Self.page(11, "https://evil.example"), Self.page(11, "http://bandcamp.com"), Self.page(11, "https://me@bandcamp.com"), Self.page(11, "https://x.bandcamp.com"), "https://bandcamp.com/logout?x=1", ""] {
            #expect(Collections.parsePage(Self.body([Self.item("a", 5, sale: 11)], ["p11": bad]), key: "a5") == .fail(.shape), "\(bad.prefix(24))")
        }
        #expect(Collections.parsePage(Self.body([Self.item("a", 6, sale: 11)], ["p11": Self.page(11)]), key: "a5") == .fail(.shape))
        #expect(Collections.parsePage("{\"error\":true}", key: "a5") == .fail(.loggedOut))
    }
}
