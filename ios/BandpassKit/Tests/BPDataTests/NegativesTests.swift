import BPModel
import Foundation
import Testing
@testable import BPData

/// Spec 021 (AC-9, AC-11 to AC-14): Not for me on the phone, the set and what the server has seen of it as two flags.
struct NegativesTests {
    let db = memoryDb()
    let set: Negatives
    init() { set = Negatives(db) }
    func item(_ key: String) -> Hidden { Hidden(kind: "item", id: key) }
    func fan(_ id: String) -> Hidden { Hidden(kind: "fan", id: id) }
    func rows() async -> [String: String] { Dictionary(uniqueKeysWithValues: await db.negatives.all().map { ("\($0.kind):\($0.id)", "\($0.mine ? 1 : 0)\($0.seen ? 1 : 0)") }) }
    func adds() async -> [Hidden] { await set.waiting().hidden }
    func removes() async -> [Hidden] { await set.waiting().restored }
    func items() async -> Set<String> { await first(set.items()) }
    func count() async -> Int { await first(set.count()) }

    @Test func aHideWaitsAsAnAddAndAnUndoBeforeAnySyncSendsNothing() async {
        #expect(await set.hide("a1", fan: 9) == .done)
        #expect(await items() == ["a1"]); #expect(await count() == 1)
        #expect(await adds() == [item("a1")]); #expect(await removes() == [])
        await set.restore("a1")
        #expect(await items() == []); #expect(await count() == 0)
        #expect(await adds() == []); #expect(await removes() == [])
        await set.merge([])
        #expect(await rows() == [:])   // the 0,0 row goes at the next answer
    }

    /// Spec 030: a fan taken off Fans to follow is a Not for me of kind fan, sent like the rest, with its own Undo.
    @Test func aFanIsHiddenAndRestoredAsAReleaseIs() async {
        #expect(await set.hideFan(42, fan: 9) == .done); #expect(await set.hideFan(42, fan: 9) == .done)
        #expect(await first(set.fans()) == [42]); #expect(await items() == [])
        #expect(await adds() == [fan("42")])
        #expect(await set.hideFan(43, fan: 8) == .notYours)
        await set.restoreFan(42); #expect(await first(set.fans()) == []); #expect(await adds() == [])
        await set.merge([fan("7"), item("a1")]); #expect(await first(set.fans()) == [7])      // hidden on another device
    }

    @Test func theServersSetIsTakenWholeAndARemovalIsOnlyWhatWasRestoredHere() async {
        _ = await set.hide("a1", fan: 9)
        await set.merge([item("a1"), item("a2"), fan("77")])
        #expect(await rows() == ["item:a1": "11", "item:a2": "11", "fan:77": "11"])
        #expect(await items() == ["a1", "a2"])          // a fan is kept and never among the items
        #expect(await count() == 3)                     // and is counted
        #expect(await adds() == []); #expect(await removes() == [])
        await set.restore("a2")
        #expect(await removes() == [item("a2")])
        await set.merge([item("a1"), fan("77")])        // the removal landed
        #expect(await rows() == ["item:a1": "11", "fan:77": "11"])
        await set.merge([fan("77")])                    // a1 was restored on another device
        #expect(await rows() == ["fan:77": "11"])
    }

    @Test func whatThePersonDidWhileTheRequestWasOutIsKept() async {
        _ = await set.hide("a1", fan: 9); _ = await set.hide("a2", fan: 9)
        // The request carried a1 and a2. While it was out: a3 hidden, a2 undone.
        _ = await set.hide("a3", fan: 9); await set.restore("a2")
        await set.merge([item("a1"), item("a2")])
        #expect(await rows() == ["item:a1": "11", "item:a2": "01", "item:a3": "10"])
        #expect(await adds() == [item("a3")]); #expect(await removes() == [item("a2")])
        // A synced entry restored while a request is out stays a removal.
        await set.restore("a1"); await set.merge([item("a1"), item("a2")])
        #expect(await removes().sorted { $0.id < $1.id } == [item("a1"), item("a2")])
    }

    @Test func clearRemovesEverythingTheServerHasSeenFansIncludedAndAWipedTableRemovesNothing() async {
        _ = await set.belongsTo(9)                                  // as the sync does before it merges
        await set.merge([item("a1"), fan("77")]); _ = await set.hide("a5", fan: 9)
        await set.clear(connected: 9)
        #expect(await count() == 0); #expect(await items() == [])
        #expect(await removes().sorted { $0.kind < $1.kind } == [fan("77"), item("a1")])
        #expect(await adds() == [])
        // A hide after the Clear and before the sync is a new entry, and the answer keeps it.
        _ = await set.hide("a9", fan: 9); await set.merge([item("a8")])               // another device hid a8 meanwhile
        #expect(await rows() == ["item:a9": "10", "item:a8": "11"])
        // An emptied table (a wipe, a rebuilt database) holds no removal at all.
        await db.clearAllTables()
        #expect(await removes() == []); #expect(await adds() == [])
    }

    /// AC-15, the security review: a set is one fan's. Another fan can neither add to it nor claim it while it holds anything, and their Clear only empties this phone.
    @Test func anotherFanCanNeitherHideIntoTheSetNorClaimItAndTheirClearSendsNothing() async {
        #expect(await set.hide("a1", fan: 9) == .done); await set.merge([item("a1"), item("a2")])
        #expect(await set.hide("a7", fan: 12) == .notYours)
        #expect(await set.belongsTo(12) == false); #expect(await set.belongsTo(9))
        #expect(await items() == ["a1", "a2"])
        await set.clear(connected: 12)                              // connected as the other fan: nothing of fan 9's is theirs to remove
        #expect(await rows() == [:]); #expect(await removes() == [])
        #expect(await set.belongsTo(12))                            // an empty set passes to whoever connects next
        // Rows with no owner on record (the settings lost, the table kept) are nobody's to send.
        let orphan = Negatives(db); await db.negatives.put([Negative(kind: "item", id: "a3", mine: true, seen: false)])
        #expect(await orphan.belongsTo(9) == false); #expect(await orphan.hide("a4", fan: 9) == .notYours)
    }

    @Test func theSetHoldsTenThousandReleasesAndRefusesTheNext() async {
        _ = await set.belongsTo(9)
        await db.negatives.put((1...Negatives.cap).map { Negative(kind: "item", id: "a\($0)", mine: true, seen: true) })
        #expect(await set.hide("a999999", fan: 9) == .full)
        #expect(await set.hide("a5", fan: 9) == .done)                                   // one already in the set is not a new entry
        await set.restore("a5"); #expect(await set.hide("a999999", fan: 9) == .done)
    }
}
