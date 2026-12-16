import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 021 (AC-11 to AC-15, AC-18): the Not for me set synced with the server's. The fake server keeps the set as server/state.mjs does:
/// a row an entry, a change takes a new sequence number, the whole set back. Ported from NegativesSyncTest.kt; the phone's store is MemoryNegatives.
@Suite struct NegativesSyncTests {
    final class FakeServer: Server, @unchecked Sendable {
        var fan: Int64
        private var rows: [Hidden: (seq: Int64, removed: Bool)] = [:]; private var seq: Int64 = 0
        var bodies: [(since: Int64, adds: Int, removes: Int)] = [], down = false, listsDown = false, plays: [Listen] = [], listCalls = 0
        /// Runs after a request is taken and before its answer: another device, or the person, acting meanwhile.
        var meanwhile: (@Sendable (Int) async -> Void)?
        init(fan: Int64 = 9) { self.fan = fan }
        func put(_ h: Hidden, removed: Bool = false) { seq += 1; rows[h] = (seq, removed) }
        func set() -> [Hidden] { rows.filter { !$0.value.removed }.sorted { $0.value.seq < $1.value.seq }.map(\.key) }
        private func version() -> Int64 { rows.values.map(\.seq).max() ?? 0 }
        func me(token: String) async -> Answer<Int64> { .ok(fan) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> { .ok(HeardPage(seq: since, add: [], more: false)) }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> {
            listCalls += 1; return listsDown ? .unreachable : .ok(PlaylistPage(seq: since, playlists: [], tracks: [], more: false))
        }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { plays += rows; return .ok(Int64(rows.count)) }
        func negatives(token: String, since: Int64, add: [Hidden], remove: [Hidden]) async -> Answer<NegPage> {
            if down { return .unreachable }
            #expect(add.count + remove.count <= Wire.maxMarks, "the server refuses a body over 5,000 entries")
            bodies.append((since, add.count, remove.count))
            if add.isEmpty && remove.isEmpty && since == version() { return .ok(NegPage(seq: since, set: nil)) }
            for h in add where rows[h]?.removed != false { put(h) }
            for h in remove where rows[h]?.removed == false { put(h, removed: true) }
            await meanwhile?(bodies.count)
            return .ok(NegPage(seq: version(), set: set()))
        }
    }
    let clock = Box<Int64>.clock()

    final class Phone: @unchecked Sendable {
        let server: FakeServer, device = Device(), set = MemoryNegatives(), lists: MemoryPlaylists?, sync: HeardSync, clock: Box<Int64>
        init(_ server: FakeServer, clock: Box<Int64>, withLists: Bool = false) {
            self.server = server; self.clock = clock
            let d = device, c = clock
            lists = withLists ? MemoryPlaylists(clock: { c.value }, newId: { UUID().uuidString }) : nil
            sync = HeardSync(server: server, store: d, heard: d, lists: lists, listens: withLists ? d : nil, negatives: set, now: { c.value })
        }
        func connect() async -> Outcome { await sync.connect(TOKEN) }
        func run() async -> Outcome { clock.value += 61_000; return await sync.run() }
    }
    func item(_ k: String) -> Hidden { Hidden(kind: "item", id: k) }

    @Test func theBodyAndTheAnswerAreTheSharedFixtures() {
        let fx = wireFixture["negatives"]!
        let body = json(Wire.negativesBody(since: 0, add: [item("a100"), Hidden(kind: "fan", id: "77")], remove: [item("a200")]))
        #expect(body == fx["body"])
        #expect(Set(body.object!.keys) == ["since", "add", "remove"])                    // these fields and no other (006 AC-14)
        #expect(Wire.negativesPage(fx["answer"]!.jsonString) == NegPage(seq: 4, set: [item("a100"), Hidden(kind: "fan", id: "77")]))
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        #expect(Wire.negativesPage(#"{"seq":3}"#) == NegPage(seq: 3, set: nil))
        for bad in [#"{"seq":"3"}"#, #"{"seq":-1}"#, #"{"seq":1,"set":[["album","a1"]]}"#, #"{"seq":1,"set":[["item","x1"]]}"#, #"{"seq":1,"set":[["fan","7a"]]}"#,
                    #"{"seq":1,"set":[["item","a1","more"]]}"#, #"{"seq":1,"set":{"item":"a1"}}"#, "nonsense"] { #expect(Wire.negativesPage(bad) == nil, "\(bad)") }
        let big = (1...(Wire.maxSet + 1)).map { #"["item","a\#($0)"]"# }.joined(separator: ",")
        #expect(Wire.negativesPage(#"{"seq":1,"set":[\#(big)]}"#) == nil)
    }

    @Test func aHideGoesUpAndWhatAnotherDeviceHidComesBack() async {
        let s = FakeServer(), p = Phone(s, clock: clock); s.put(item("a50")); s.put(Hidden(kind: "fan", id: "77"))
        _ = await p.connect()
        #expect(p.set.items == ["a50"]); #expect(p.set.count == 2)                       // the fan is kept and counted, never an item
        _ = await p.set.hide("a1", fan: 9)
        #expect(await p.run() == .ok)
        #expect(s.set() == [item("a50"), Hidden(kind: "fan", id: "77"), item("a1")])
        p.set.restore("a50"); _ = await p.run()
        #expect(s.set() == [Hidden(kind: "fan", id: "77"), item("a1")])
        s.put(item("a1"), removed: true); _ = await p.run()                              // restored on the laptop
        #expect(p.set.items == [])
        let calls = s.bodies.count; _ = await p.run()
        #expect(s.bodies.count == calls + 1); #expect(s.bodies.last!.adds + s.bodies.last!.removes == 0)   // nothing new: one small request, no set back
    }

    @Test func aClearOfTwelveThousandGoesUpInOneSyncAndWhatAnotherDeviceAddedMeanwhileStays() async {
        let s = FakeServer(), p = Phone(s, clock: clock)
        _ = await p.connect()
        p.set.put((1...12_000).map { Negative(kind: "item", id: "a\($0)", mine: true, seen: false) }); _ = await p.set.belongsTo(9)
        _ = await p.run()
        #expect(s.set().count == 12_000)
        p.set.clear(connected: 9)
        s.meanwhile = { [unowned s] _ in if s.set().allSatisfy({ $0.id != "a99999" }) { s.put(Hidden(kind: "item", id: "a99999")) } }
        s.bodies.removeAll(); _ = await p.run()
        #expect(s.set() == [item("a99999")])
        #expect(s.bodies.map(\.removes) == [5_000, 5_000, 2_000])
        #expect(p.set.flags == ["item:a99999": "11"])
    }

    @Test func whatThePersonDoesWhileARequestIsOutGoesUpNext() async {
        let s = FakeServer(), p = Phone(s, clock: clock)
        _ = await p.connect(); _ = await p.set.hide("a1", fan: 9)
        let did = Box(false)
        s.meanwhile = { [set = p.set] _ in if !did.value { did.value = true; set.restore("a1"); _ = await set.hide("a2", fan: 9) } }
        _ = await p.run()
        #expect(p.set.items == ["a2"])
        #expect(s.set() == [item("a2")])                                                  // the same sync's next round carried both
    }

    @Test func aFaultHereHoldsBackNoOtherPartAndTheirsHoldsBackNotThisOne() async {
        let s = FakeServer(), p = Phone(s, clock: clock, withLists: true)
        _ = await p.connect(); _ = await p.set.hide("a1", fan: 9); p.device.listen(Listen(key: "t5", at: clock.value, seconds: 42, outcome: "ended"))
        s.down = true; let lists = s.listCalls
        #expect(await p.run() == .unreachable)
        #expect(p.device.stateValue!.error == SyncState.unreachable)
        #expect(s.listCalls == lists + 1); #expect(s.plays.count == 1)                    // the playlists and the plays still ran
        #expect(p.set.flags == ["item:a1": "10"])                                         // and the hide still waits
        s.down = false; s.listsDown = true; p.device.listen(Listen(key: "t6", at: clock.value + 1, seconds: 4, outcome: "ended"))
        #expect(await p.run() == .unreachable)
        #expect(s.set() == [item("a1")]); #expect(Set(s.plays.map(\.key)) == ["t5", "t6"])
        s.listsDown = false
        #expect(await p.run() == .ok); #expect(p.device.stateValue!.error == nil)
    }

    @Test func aSetMadeAsOneFanIsNeitherSentNorMergedAsAnother() async {
        let s = FakeServer(fan: 9), p = Phone(s, clock: clock)
        _ = await p.connect(); _ = await p.set.hide("a1", fan: 9); _ = await p.run()
        await p.sync.disconnect()
        let other = FakeServer(fan: 12); other.put(item("a70"))
        let c = clock
        let again = HeardSync(server: other, store: p.device, heard: NoHeard(), negatives: p.set, now: { c.value })
        #expect(await again.connect(TOKEN) == .ok)
        #expect(other.bodies.isEmpty)
        #expect(p.set.items == ["a1"]); #expect(other.set() == [item("a70")])
        #expect(p.device.stateValue!.negOther)
        #expect(HeardSync.statusLine(p.device.stateValue, waiting: 0, now: clock.value) == "This phone's Not for me list belongs to another Bandcamp account.")
    }

    @Test func disconnectKeepsTheSetAndAPendingClearGoesUpAfterTheNextConnect() async {
        let s = FakeServer(), p = Phone(s, clock: clock)
        _ = await p.connect(); _ = await p.set.hide("a1", fan: 9); _ = await p.set.hide("a2", fan: 9); _ = await p.run()
        p.set.clear(connected: nil)                                                       // cleared while disconnected or before: still this fan's to remove
        await p.sync.disconnect()
        #expect(p.set.flags == ["item:a1": "01", "item:a2": "01"])
        #expect(p.device.stateValue == nil)
        _ = await p.connect()
        #expect(s.set() == []); #expect(p.set.flags == [:])
    }

    @Test func aChangeWaitingIsCountedOnTheSyncLine() {
        let state = SyncState(fanId: 9, syncedAt: clock.value, error: SyncState.unreachable)
        #expect(HeardSync.statusLine(state, waiting: 2, now: clock.value) == "2 changes waiting. Cannot reach the server.")
    }
}
