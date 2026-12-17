import BPModel
import Foundation
import Testing
@testable import BPUI

/// 039 AC-2, AC-3, AC-8: tabs, each with its own history and choices.
@MainActor struct TabsTests {
    func tabs(_ kept: Choices = Choices()) -> Tabs { Tabs(nil, kept: kept) }

    @Test func anOrderAndAFilterSetInOneTabLeaveTheOthersAndTheKeptOnesAsTheyWere() {
        let t = tabs()
        let second = t.open(.feed, behind: true)
        let first = t.front
        first.choices.selection.unheardOnly = true
        first.choices.starts[.feed] = .featured
        #expect(!second.choices.selection.unheardOnly && second.choices.starts.isEmpty)
        #expect(!t.kept.selection.unheardOnly && t.kept.starts.isEmpty)
        let third = t.open(.radio, behind: true)
        #expect(!third.choices.selection.unheardOnly)
        second.choices.selection.albumsOnly = true
        #expect(!t.kept.selection.albumsOnly && !third.choices.selection.albumsOnly && !first.choices.selection.albumsOnly)
    }

    @Test func historyGoesBackAndForwardAndANewPageDropsWhatWasAhead() {
        let t = tabs().front
        t.go(.feed); t.go(.collection); t.go(.collection)
        #expect(t.history == [.home, .feed, .collection] && t.canGoBack && !t.canGoForward)
        t.back(); t.back(); t.back()
        #expect(t.page == .home && !t.canGoBack && t.canGoForward)
        t.forward(); t.go(.wishlist)
        #expect(t.history == [.home, .feed, .wishlist] && !t.canGoForward)
    }

    @Test func aLookBelongsToItsEntryAndGoesWithItWhenTheEntryIsDropped() {
        let t = tabs().front
        t.look.scroll = 120; t.go(.feed); t.scrolled(to: 340, .home, place: 0); t.scrolled(to: 9, .radio, place: 1); t.scrolled(to: 9, .radio, place: 7); t.look.table = true; t.look.query = "dub"
        t.back()
        #expect(t.look.scroll == 340 && !t.look.table)
        t.go(.radio)                                              // a new page drops what was ahead: feed and its look
        t.back(); t.back(); t.go(.collection); t.forward(); t.back(); t.forward()
        #expect(t.history == [.home, .collection] && t.look.query == "" && !t.look.table)
        #expect(Page(.fans) == .fans && Page(.recent) == .at(.recent))
    }

    @Test func aNewTabGoesAfterTheFrontAndAfterThoseAlreadyOpenedFromIt() {
        let t = tabs(), a = t.front
        let b = t.open(.feed, behind: true), c = t.open(.radio, behind: true)
        #expect(t.all.map(\.id) == [a.id, b.id, c.id] && t.front === a)
        let d = t.open(.search, behind: false)
        #expect(t.front === d && t.all.map(\.id) == [a.id, b.id, c.id, d.id])
        #expect(Set(t.all.map(\.id)).count == 4)
    }

    @Test func closingTheFrontShowsTheNextElseTheOneBeforeAndTheLastGoesHomeWithANewId() {
        let t = tabs(), a = t.front
        let b = t.open(.feed, behind: true), c = t.open(.radio, behind: false)
        t.close(c.id); #expect(t.front === b)
        t.select(a.id); t.close(a.id); #expect(t.front === b)
        t.front.go(.wishlist)
        let old = t.front.id
        t.close(old)
        #expect(t.all.count == 1 && t.front.page == .home && t.front.history == [.home] && t.front.id != old && t.front.id != c.id)
    }

    @Test func numbersSelectByPlaceAndNineTheLast() {
        let t = tabs(), a = t.front
        for _ in 0..<9 { t.open(.feed, behind: true) }
        t.select(number: 1); #expect(t.front === a)
        t.select(number: 3); #expect(t.front === t.all[2])
        t.select(number: 9); #expect(t.front === t.all[9])
        let small = tabs(); small.select(number: 5); #expect(small.front.page == .home && small.all.count == 1)
        t.move(a.id, to: 4); #expect(t.all[4] === a)
        t.move(a.id, to: 99); #expect(t.all.last === a)
    }

    @Test func onlyIdsHistoriesPlacesTheFrontNextAndTheActiveTabAreSavedAndIdsAreNotReused() throws {
        let t = tabs(), a = t.front
        a.go(.feed); a.go(.at(.album(type: "a", id: 5, band: 7))); a.back(); a.look.scroll = 80
        let b = t.open(.radio, behind: false)
        t.close(b.id)
        let again = Tabs(t.saved(active: a.id), kept: Choices())
        #expect(!again.unreadable && again.active == a.id && again.front.id == a.id)
        #expect(again.front.history == a.history && again.front.place == 1 && again.front.look.scroll == nil)
        #expect(again.open(.feed, behind: true).id > b.id)
        #expect(!String(decoding: t.saved(active: nil), as: UTF8.self).contains("scroll"))
    }

    @Test func historiesAreSavedFiftyLongAtMost() {
        let owner = Tabs(nil, kept: Choices()); let f = owner.front
        for i in 0..<80 { f.go(.at(.band(Int64(i)))) }
        let again = Tabs(owner.saved(active: nil), kept: Choices())
        #expect(again.front.history.count == 50 && again.front.page == f.page && again.front.place == 49)
        f.back(); f.back(); for _ in 0..<70 { f.back() }
        let low = Tabs(owner.saved(active: nil), kept: Choices())
        #expect(low.front.history.count == 50 && low.front.page == f.page && low.front.place == 0)
    }

    @Test func aFileThatCannotBeReadGivesOneTabAtHomeAndSaysSoAndOddFilesArePutRight() throws {
        let bad = Tabs(Data("nope".utf8), kept: Choices())
        #expect(bad.unreadable && bad.all.count == 1 && bad.front.page == .home)
        #expect(!Tabs(nil, kept: Choices()).unreadable)
        let odd = Tabs(Data(#"{"tabs":[],"front":9,"next":0}"#.utf8), kept: Choices())
        #expect(!odd.unreadable && odd.all.count == 1 && odd.front.page == .home && odd.active == nil)
        let odd2 = Tabs(Data(#"{"tabs":[{"id":3,"history":[],"place":7},{"id":3,"history":[{"feed":{}}],"place":-2},{"id":4,"history":[{"feed":{}},{"home":{}}],"place":9}],"front":99,"next":1,"active":42}"#.utf8), kept: Choices())
        #expect(!odd2.unreadable && odd2.all.map(\.id) == [3, 4] && odd2.front.id == 3 && odd2.active == 42)
        #expect(odd2.all[0].page == .home && odd2.all[1].place == 1)
        #expect(odd2.open(.feed, behind: true).id == 5)
    }
}
