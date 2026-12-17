import Foundation
import Testing
import BPModel
@testable import BPLogic

@Suite struct CartModelTests {
    private let track = Offer(kind: .track, itemId: 1, bandId: 9, title: "One", least: 2, currency: "EUR")
    private func line(_ id: Int64, _ item: Int64 = 1, price: Decimal = 2, artist: String = "Nobody") -> CartLine { CartLine(id: id, kind: .track, itemId: item, release: nil, title: "One", artist: artist, artId: 0, price: price, currency: "EUR", quantity: 1, unavailable: false) }

    @Test func anAmountIsRefusedInWordsBeforeAnythingIsSent() {
        #expect(CartModel.refusal(track, price: 1.99) == .underLeast)
        #expect(CartModel.refusal(track, price: 2) == nil)
        #expect(CartModel.refusal(Offer(kind: .track, itemId: 1, bandId: 9, title: "", least: 0, currency: "EUR"), price: 0) == .noAmount)
        #expect(CartModel.refusal(track, price: nil) == .noAmount)
        #expect(CartModel.amount("2,50", .init(identifier: "de_DE")) == 2.5 && CartModel.amount("2.50", .init(identifier: "en_US")) == 2.5 && CartModel.amount("x", .init(identifier: "en_US")) == nil && CartModel.amount("2.50€", .init(identifier: "en_US")) == nil)
        #expect(CartModel.amount("2.50", .init(identifier: "de_DE")) == 2.5, "a point is a point where the comma is the local mark, with one or two digits after it")
    }

    @Test func anAddShowsOnItsWayThenIsTheCartsOwn() {
        var m = CartModel()
        #expect(!m.known)
        m.read(Cart(sync: 5, currency: "USD"))
        m.adding(line(0), price: 3)
        #expect(m.rows.map(\.busy) == [true] && m.rows[0].line.price == 3)
        m.answered("t1", .done(id: 44, sync: 6))
        #expect(m.rows.map(\.busy) == [false] && m.cart.lines[0].id == 44 && m.cart.sync == 6)
        #expect(m.holds(.track, 1))
    }

    @Test func aNewPriceLeavesOneLineAndARefusalPutsTheOldOneBack() {
        var m = CartModel(); m.read(Cart(sync: 5, lines: [line(40), line(41, 2)], total: "$5", currency: "USD"))
        m.adding(line(0), price: 6)
        #expect(m.rows.count == 2 && m.rows[0].line.price == 6 && m.rows[0].busy)
        m.failed("t1")
        #expect(m.rows.map(\.line.price) == [2, 2] && !m.rows[0].busy)
        m.adding(line(0), price: 6); m.answered("t1", .done(id: 45, sync: 7))
        #expect(m.cart.lines.map(\.id) == [45, 41] && m.cart.lines[0].price == 6)
        #expect(m.cart.total == nil, "the totals are Bandcamp's: an answer without them leaves none, never a sum of ours")
    }

    @Test func anAnswerOutOfStepReplacesTheListAndKeepsWhatIsStillOnItsWay() {
        var m = CartModel(); m.read(Cart(sync: 5, lines: [line(40)]))
        m.adding(line(0, 2), price: 2); m.removing(40)
        m.answered("t2", .whole(Cart(sync: 9, lines: [line(50, 2), line(40), line(51, 3)])))
        #expect(m.cart.lines.map(\.id) == [50, 40, 51])
        #expect(m.rows.map(\.busy) == [false, true, false])
        m.answered("t1", .done(id: 40, sync: 10))
        #expect(m.cart.lines.map(\.id) == [50, 51])
    }

    @Test func aLogOutLeavesNothing() {
        var m = CartModel(); m.read(Cart(sync: 5, lines: [line(40)])); m.adding(line(0, 2), price: 2)
        m.clear()
        #expect(m == CartModel())
    }

    @Test func whatLeftTheCartIsWhatWasThereWhenCheckOutWasPressed() {
        let before = Cart(sync: 5, lines: [line(40), line(41, 2)])
        #expect(CartModel.left(before, now: before).isEmpty)
        #expect(CartModel.left(before, now: Cart(sync: 8, lines: [line(41, 2)])).map(\.id) == [40])
    }

    @Test func theCartGroupsByArtistInItsOwnOrder() {
        var m = CartModel(); m.read(Cart(sync: 1, lines: [line(1, 1), line(2, 2, artist: "B"), line(3, 3)]))
        #expect(m.groups.map(\.artist) == ["Nobody", "B"] && m.groups[0].rows.map(\.line.id) == [1, 3])
    }

    @Test func theAlbumIsOfferedWhenItsTracksCostHalfOfItOrMore() {
        #expect(CartModel.offersAlbum(tracks: [2, 1.5], album: 7) && !CartModel.offersAlbum(tracks: [2], album: 7) && !CartModel.offersAlbum(tracks: [], album: 0))
    }

    @Test func amountsToPressAreTheLeastAndAFewAboveIt() {
        #expect(CartModel.amounts(track) == [2, 3, 4])
        #expect(CartModel.amounts(Offer(kind: .track, itemId: 1, bandId: 9, title: "", least: 0, currency: "EUR")) == [1, 3, 5, 10])
        #expect(CartModel.amounts(Offer(kind: .album, itemId: 1, bandId: 9, title: "", least: 20, currency: "EUR")) == [20, 25, 30, 40])
        #expect(CartModel.amounts(Offer(kind: .album, itemId: 1, bandId: 9, title: "", least: 1000, currency: "JPY")) == [1000, 1250, 1500, 2000])
    }

    private func release(_ type: String, _ id: Int64, price: Double? = 7, purchasable: Bool = true, preorder: Bool = false) -> Release {
        Release(key: "\(type)\(id)", type: type, id: id, albumId: 0, bandId: 9, title: "Quiet", artist: "Nobody", label: "", artId: 1, bandImageId: 0, releaseDate: 0, tracks: [], featuredTrackId: 0, price: price, currency: "EUR", purchasable: purchasable, preorder: preorder)
    }
    @Test func whatIsOfferedIsWhatThePersonDoesNotOwnWithThePagesOwnLeastPrice() {
        let lp = Offer(kind: .package, itemId: 501, bandId: 9, title: "Vinyl LP", least: 22.5, currency: "EUR", left: 3), all = Offer(kind: .discography, itemId: 116, bandId: 9, title: "All", least: 70, currency: "EUR", releases: 19)
        let sale = Sale(least: 8, packages: [lp], discography: all)
        #expect(CartModel.offers(track: track, record: release("a", 77), sale: sale, owned: []).map(\.key) == ["t1", "a77", "p501", "b116"])
        #expect(CartModel.offers(track: track, record: release("a", 77), sale: sale, owned: [])[1].least == 8)
        #expect(CartModel.offers(track: track, record: release("a", 77), sale: nil, owned: []).map(\.least) == [2, 7], "the digital price already known, while the page is read and when it cannot be")
        #expect(CartModel.offers(track: track, record: release("a", 77), sale: sale, owned: ["a77", "t1"]).map(\.key) == ["p501", "b116"])
        #expect(CartModel.offers(track: track, record: nil, sale: nil, owned: []).map(\.key) == ["t1"])
        #expect(CartModel.offers(track: nil, record: release("a", 77, preorder: true), sale: nil, owned: []).isEmpty && CartModel.offers(track: nil, record: release("a", 77, purchasable: false), sale: nil, owned: []).isEmpty)
        #expect(CartModel.offers(track: nil, record: release("t", 5), sale: Sale(least: 1), owned: []).map(\.key) == ["t5"])
    }

    @Test func aLineIsBoughtOnceItIsListed() {
        let left = [line(40), CartLine(id: 41, kind: .package, itemId: 501, release: nil, title: "LP", artist: "Nobody", artId: 0, price: 20, currency: "EUR", quantity: 1, unavailable: false)]
        func row(_ key: String, _ artist: String, _ added: Int64) -> CartModel.Bought { .init(key: key, artist: artist, added: added) }
        #expect(CartModel.missing(left, purchases: [], since: 100).count == 2)
        #expect(CartModel.missing(left, purchases: [row("t1", "Nobody", 100), row("a7", "Nobody", 90)], since: 100).count == 2, "a purchase no newer than the press counts for nothing")
        #expect(CartModel.missing(left, purchases: [row("t1", "Other", 101)], since: 100).map(\.id) == [41])
        #expect(CartModel.missing(left, purchases: [row("t1", "Other", 101), row("a7", "nobody", 102)], since: 100).isEmpty)
    }

    /// Seen live 2026-12-17: `disp_subtotal` "1.61" with the cart's currency beside it, `disp_shipping` and `disp_tax` "0.00".
    @Test func aBareTotalTakesTheCartsCurrencyAndNothingIsNotShown() {
        #expect(CartModel.shown("1.61", "EUR") == "€1.61")
        #expect(CartModel.shown("0.00", "EUR") == nil && CartModel.shown(nil, "EUR") == nil)
        #expect(CartModel.shown("$31.20", "USD") == "$31.20")
    }
}
