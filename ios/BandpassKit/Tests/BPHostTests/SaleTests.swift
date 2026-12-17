import Foundation
import Testing
import WebKit
import BPModel
@testable import BPHost

// 039 slice 3: what a release sells, and the cart. Shapes: research/band/BAND_REFERENCE.md ("What a release sells", "The cart, with lines in it", 2026-12-16 and 17), every value made up.

private let tralbum = #"{"current":{"id":77,"type":"album","band_id":9,"title":"Quiet & loud","minimum_price":7.0},"item_type":"album","trackinfo":[{"track_id":1,"file":{"mp3-128":"https://t4.bcbits.com/stream/SIGNED"}}],"packages":[{"id":501,"type_name":"Vinyl LP","title":"Black 12\"","price":22.5,"currency":"EUR","quantity_available":3,"options":[]},{"id":502,"type_name":"T-Shirt/Apparel","title":"Shirt","price":25,"currency":"EUR","quantity_available":0,"options":[{"id":1,"title":"S"},{"id":2,"title":"M"}]},{"id":503,"type_name":"Cassette","title":"Tape","price":9,"currency":"EUR","quantity_available":null,"options":null},{"id":0,"title":"broken"}]}"#
private let bundle = #"{"bundle_id":116,"enabled":true,"price":70.6,"full_price":141.2,"is_set_price":false,"tralbum_count":19,"selling_band_id":9,"title":"full digital discography"}"#
private let cart = #"{"sync_num":12,"currency":"USD","disp_subtotal":"$31.20","disp_shipping":"$9","disp_tax":null,"email":"someone@example.com","us_state":"ZZ","us_zip":"00000","items":[{"id":41,"cart_id":5,"item_type":"p","item_id":501,"item_title":"Black 12\"","item_title2":"Quiet & loud","band_name":"Nobody","art_id":8,"url":"https://nobody.bandcamp.com/album/quiet","unit_price":22.5,"currency":"EUR","quantity":1,"unavailable":false},{"id":42,"item_type":"t","item_id":1,"item_title":"One","band_name":"Nobody","url":"https://evil.example/track/one","unit_price":"2.00","currency":"EUR","quantity":1}]}"#
private func attr(_ s: String) -> String { s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "\"", with: "&quot;") }
private func html(_ t: String?, _ c: String?, _ b: String?) -> String {
    "<!doctype html><html><head><script type=\"text/javascript\" data-band=\"\(attr(#"{"id":9,"currency":"EUR"}"#))\"\(t.map { " data-tralbum=\"\(attr($0))\"" } ?? "")\(c.map { " data-cart=\"\(attr($0))\"" } ?? "")></script>\(b.map { "<script data-blob=\"\(attr($0))\"></script>" } ?? "")</head><body>x<script>for (const s of document.scripts) s.removeAttribute('data-tralbum')</script></body></html>"
}
private let url = URL(string: "https://nobody.bandcamp.com/album/quiet")!

@MainActor @Suite(.serialized) struct SaleTests {
    /// The page is what a stub of `fetch` in our own world answers: no network.
    private func host(_ body: String, status: Int = 200) -> PageHost {
        let text = JSONValue.string(body).jsonString
        return PageHost(prelude: "window.fetch = async (p, i) => { if (p !== '/album/quiet' || i.credentials !== 'same-origin' || location.origin !== 'https://nobody.bandcamp.com') throw new Error('where'); return new Response(\(text), { status: \(status), headers: { 'retry-after': '7' } }); };",
                        sleep: { ms in if ms >= 1_000 { try? await Task.sleep(for: .seconds(3_600)) } })
    }
    private func read(_ body: String) async -> Got<Sale> { let h = host(body); return await ReleasePage.read(url) { .ok(await h.load($0)) } }

    @Test func aReleasePageSaysWhatItSellsAndNothingOfItRuns() async {
        let r = await host(html(tralbum, cart, bundle)).load(url)
        #expect(r.type == "application/json" && r.status == 200, "\(r)")
        #expect(!r.body.contains("SIGNED") && !r.body.contains("someone@") && !r.body.contains("ZZ") && !r.body.contains("00000"), "neither a stream's address nor the person's own leaves the page")
        let s = ok(await read(html(tralbum, cart, bundle)))
        #expect(s.least == 7)
        #expect(s.packages.map(\.itemId) == [501, 502, 503])
        #expect(s.packages[0] == Offer(kind: .package, itemId: 501, bandId: 9, title: "Vinyl LP", note: "Black 12\"", least: 22.5, currency: "EUR", left: 3))
        #expect(s.packages[1].left == 0 && s.packages[1].choices && !s.packages[2].choices && s.packages[2].left == nil)
        #expect(s.discography == Offer(kind: .discography, itemId: 116, bandId: 9, title: "full digital discography", least: Decimal(string: "70.6")!, currency: "EUR", releases: 19))
    }

    @Test func theCartIsReadWithoutThePersonsOwnData() async {
        let c = ok(await read(html(tralbum, cart, nil))).cart!
        #expect(c.sync == 12 && c.currency == "USD" && c.total == "$31.20" && c.shipping == "$9" && c.tax == nil)
        #expect(c.lines.map(\.id) == [41, 42])
        #expect(c.lines[0].kind == .package && c.lines[0].price == 22.5 && c.lines[0].release?.host() == "nobody.bandcamp.com")
        #expect(c.lines[1].release == nil, "an address off Bandcamp is dropped")
        #expect(c.lines[1].price == 2)
        // And straight from the wire, where nothing cut them out first.
        let w = String(describing: CartWire.read(JSONValue(parsing: cart)!)!)
        #expect(!w.contains("someone@") && !w.contains("ZZ") && !w.contains("00000"))
    }

    @Test func anEmptyCartIsACartAndAPageWithoutOneSaysNothingOfIt() async {
        #expect(ok(await read(html(tralbum, #"{"email":null}"#, nil))).cart == Cart())
        #expect(ok(await read(html(tralbum, nil, nil))).cart == nil)
        #expect(ok(await read(html(tralbum, "[", bundle.replacingOccurrences(of: "true", with: "false")))).discography == nil)
    }

    @Test func aPageThatIsNotAReleaseIsTheChallengeAndOnlyAReleasesAddressIsOpened() async {
        let r = await host("<html><body>Client Challenge</body></html>").load(url)
        #expect(r.status == 200 && r.type == "text/html" && r.body.isEmpty)
        let limited = await host("", status: 429).load(url)
        #expect(limited.status == 429 && limited.retryAfter == "7")
        // A release that moved to its artist's own domain is an answer, not the challenge: it pauses nothing.
        let gone = await host("", status: 404).load(url), rig = PacerRig()
        #expect(await rig.pacer.page(pace: .press) { gone }.body() == .fail(.http(status: 404)))
        #expect(rig.state.pausedUntil == 0)
        for bad in ["http://nobody.bandcamp.com/album/x", "https://bandcamp.com/album/x", "https://nobody.bandcamp.com/music", "https://nobody.bandcamp.com.evil.com/album/x", "https://damswindle.com/album/x", "https://a@nobody.bandcamp.com/album/x", "https://nobody.bandcamp.com:8443/album/x"] {
            #expect(!PageHost.opens(URL(string: bad)), "\(bad)")
            #expect(await host(html(tralbum, cart, nil)).load(URL(string: bad)!).status == 0)
        }
        #expect(PageHost.opens(url) && PageHost.opens(URL(string: "https://nobody.bandcamp.com/track/one")))
    }

    // ---- the wire ----

    private let lp = Offer(kind: .package, itemId: 501, bandId: 9, title: "Vinyl LP", least: 22.5, currency: "EUR", left: 3)

    @Test func anAddIsBandcampsOwnPost() async {
        let sent = Sent()
        let r = await CartWire.add(lp, price: 25, cart: Cart(sync: 12, lines: [], currency: "USD")) { sent.add($0); return reply(#"{"req":"add","id":43,"sync_num":13,"disp_subtotal":"$40"}"#) }
        #expect(r == .ok(.done(id: 43, sync: 13)))
        let q = sent.requests[0]
        #expect(q.path == "/cart/cb" && q.method == "POST" && q.headers == ["x-requested-with": "XMLHttpRequest"] && q.crumbFor == nil)
        var f = q.form!; f["local_id"] = nil; f["req_id"] = nil
        #expect(f == ["req": "add", "item_type": "p", "item_id": "501", "unit_price": "25.00", "quantity": "1", "band_id": "9", "cart_length": "0", "is_cardable": "false", "sync_num": "12"])
        _ = await CartWire.add(Offer(kind: .discography, itemId: 116, bandId: 9, title: "", least: 900, currency: "JPY", releases: 19), price: 900, cart: Cart()) { sent.add($0); return reply("{}") }
        #expect(sent.requests[1].form?["unit_price"] == "900" && sent.requests[1].form?["releases"] == "19" && sent.requests[1].form?["sync_num"] == "1")
    }

    @Test func aPriceUnderTheLeastOrOfNothingIsNeverSent() async {
        let sent = Sent(), call: Call = { sent.add($0); return reply("{}") }
        #expect(await CartWire.add(lp, price: 22.49, cart: Cart(), call: call) == .fail(.shape))
        #expect(await CartWire.add(Offer(kind: .track, itemId: 1, bandId: 9, title: "", least: 0, currency: "EUR"), price: 0, cart: Cart(), call: call) == .fail(.shape))
        #expect(await CartWire.add(Offer(kind: .package, itemId: 502, bandId: 9, title: "", least: 1, currency: "EUR", left: 0), price: 5, cart: Cart(), call: call) == .fail(.shape))
        #expect(await CartWire.add(Offer(kind: .package, itemId: 502, bandId: 9, title: "", least: 1, currency: "EUR", choices: true), price: 5, cart: Cart(), call: call) == .fail(.shape))
        #expect(sent.requests.isEmpty)
    }

    @Test func anAnswerOutOfStepIsTheWholeCart() async {
        let r = await CartWire.remove(42, cart: Cart(sync: 3)) { _ in reply(#"{"req":"del","resync":true,"cart_data":\#(cart)}"#) }
        guard case .ok(.whole(let c)) = r else { Issue.record("expected the cart, got \(r)"); return }
        #expect(c.sync == 12 && c.lines.count == 2)
        #expect(await CartWire.remove(42, cart: Cart(sync: 3)) { _ in reply(#"{"req":"del","sync_num":4}"#) } == .ok(.done(id: 42, sync: 4)))
        #expect(await CartWire.remove(42, cart: Cart(sync: 3)) { _ in reply(#"{"error":"no such item"}"#) } == .fail(.http(status: 403, reason: "no such item")))
        #expect(await CartWire.remove(42, cart: Cart(sync: 3)) { _ in reply(#"{"req":"del"}"#) } == .fail(.shape))
    }
}

@Suite struct PageTurnTests {
    @Test func aPageAndACallNeverOverlapAndCountTogether() async {
        let rig = PacerRig()
        let pacer = rig.pacer
        async let a = pacer.page(pace: .press) { try? await Task.sleep(for: .milliseconds(50)); return Reply(id: 0, status: 200, type: "application/json", body: "{}") }
        async let b = pacer.call(Request("/x"), pace: .press)
        _ = await (a, b)
        #expect(rig.state.hourCount == 2)
    }
    @Test func aPagesChallengeBacksOffAndItsLimitPauses() async {
        let rig = PacerRig()
        #expect(await rig.pacer.page(pace: .press) { Reply(id: 0, status: 200, type: "text/html") } == .fail(.challenge))
        #expect(rig.state.pausedUntil > rig.now)
        rig.state = PacingState()
        #expect(await rig.pacer.page(pace: .press) { Reply(id: 0, status: 429) } == .fail(.rateLimited))
        guard case .fail(.paused) = await rig.pacer.page(pace: .press, { Reply(id: 0, status: 200) }) else { Issue.record("expected a pause"); return }
    }
}
