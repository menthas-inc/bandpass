import Foundation
import Testing
import BPModel
@testable import BPLogic

/// 039 AC-38, AC-17: the shelves of the Collection, and a playlist's order by drag and by menu.
@Suite struct CollectionShelvesTests {
    var utc: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }
    func at(_ y: Int, _ m: Int = 6) -> Int64 { Int64(utc.date(from: DateComponents(year: y, month: m, day: 1))!.timeIntervalSince1970) }
    func row(_ key: String, band: Int64 = 1, artist: String = "A", added: Int64 = 0) -> CollectionRow {
        CollectionRow(list: "owned", key: key, type: String(key.prefix(1)), itemId: Int64(key.dropFirst())!, bandId: band, albumId: 0, artId: 0, featuredTrackId: 0, title: "T\(key)", artist: artist,
                      supporters: 0, purchasable: false, preorder: false, trackCount: 1, price: 0, currency: "", added: added, position: 0, fetchedAt: 0)
    }

    @Test func artistsAreGroupedByBandMostBoughtFirstAndTiesKeepTheMostRecentPurchaseFirst() {
        let rows = [row("a1", band: 7, artist: "Seven"), row("a2", band: 8, artist: "Eight"), row("a3", band: 8, artist: "Eight"), row("t4", band: 9, artist: "Nine"), row("a5", band: 7, artist: "Seven")]
        let a = CollectionShelves.artists(rows)
        #expect(a.map(\.bandId) == [7, 8, 9]); #expect(a.map(\.count) == [2, 2, 1]); #expect(a.map(\.name) == ["Seven", "Eight", "Nine"])
    }

    @Test func aBandThatIsNotKnownIsLeftOut() {
        #expect(CollectionShelves.artists([row("a1", band: 0)]).isEmpty)
    }

    @Test func theShelvesHoldTheirKinds() {
        let rows = [row("a1", added: at(2026)), row("t2", added: at(2025)), row("a3", added: at(2025, 1)), row("a4", added: at(2024))]
        let s = CollectionShelves.make(rows, heard: ["a3"], calendar: utc)
        #expect(s.recent == ["a1", "t2", "a3", "a4"])
        #expect(Set(s.never) == ["a1", "t2", "a4"])
        #expect(s.whole == ["a1", "a3", "a4"])
        #expect(s.years.map(\.year) == [2026, 2025, 2024]); #expect(Set(s.years[1].keys) == ["t2", "a3"])
    }

    @Test func aShelfHoldsThirtyAtMostAndNothingIsMadeOfNothing() {
        let rows = (1...40).map { row("a\($0)", added: at(2026)) }
        #expect(CollectionShelves.make(rows, heard: [], calendar: utc).recent.count == 30)
        let none = CollectionShelves.make([], heard: [], calendar: utc)
        #expect(none.recent.isEmpty && none.never.isEmpty && none.whole.isEmpty && none.years.isEmpty && none.artists.isEmpty)
    }

    @Test func anAlbumHeardThroughItsTrackIsNotNeverPlayed() {
        var r = row("t2"); r.albumId = 5
        #expect(CollectionShelves.make([r], heard: ["a5"], calendar: utc).never.isEmpty)
    }

    @Test func theShuffleIsTheSameEachTimeAndTheSaltChangesIt() {
        let keys = (1...20).map { "a\($0)" }
        #expect(CollectionShelves.stable(keys, salt: "x") == CollectionShelves.stable(keys.reversed(), salt: "x"))
        #expect(CollectionShelves.stable(keys, salt: "x") != CollectionShelves.stable(keys, salt: "y"))
        #expect(Set(CollectionShelves.stable(keys, salt: "x")) == Set(keys))
    }

    @Test func moveDownDoesWhatADragOntoTheNextRowDoes() {
        for i in 0..<4 { #expect(PlaylistMove.target(.down, from: i, of: 5) == PlaylistMove.drop(from: i, onto: i + 1)) }
        for i in 1..<5 { #expect(PlaylistMove.target(.up, from: i, of: 5) == PlaylistMove.drop(from: i, onto: i - 1)) }
        #expect(PlaylistMove.target(.top, from: 3, of: 5) == PlaylistMove.drop(from: 3, onto: 0))
    }

    @Test func nothingMovesPastTheEndsOrOntoItself() {
        #expect(PlaylistMove.target(.up, from: 0, of: 5) == nil); #expect(PlaylistMove.target(.top, from: 0, of: 5) == nil)
        #expect(PlaylistMove.target(.down, from: 4, of: 5) == nil); #expect(PlaylistMove.drop(from: 2, onto: 2) == nil)
        #expect(PlaylistMove.target(.down, from: 9, of: 5) == nil)
    }

    @Test func aMovedListIsTheOneTheStoreWouldMake() {
        var a = ["a", "b", "c", "d"]; let to = PlaylistMove.target(.down, from: 1, of: 4)!
        a.insert(a.remove(at: 1), at: to); #expect(a == ["a", "c", "b", "d"])
    }
}
