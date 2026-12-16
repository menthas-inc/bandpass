import Foundation
import Testing
import BPModel
@testable import BPSync

/// Spec 006 slice B on the phone (AC-9 to AC-17, AC-19): the heard record synced as a union, and nothing sent without a token. Ported from HeardSyncTest.kt.
@Suite struct HeardSyncTests {
    /// The server's heard store for one fan, as server/state.mjs keeps it: a mark once with its first time, in arrival order.
    final class FakeServer: Server, @unchecked Sendable {
        let fanId: Int64
        var rows: [Heard] = [], calls = 0, mode = "ok", good = TOKEN, page = Wire.maxMarks, failOn = 0
        init(fanId: Int64 = 9) { self.fanId = fanId }
        func me(token: String) async -> Answer<Int64> { calls += 1; return mode == "down" ? .unreachable : token != good ? .refused : .ok(fanId) }
        func heard(token: String, since: Int64, add: [Heard], now: Int64) async -> Answer<HeardPage> {
            calls += 1
            if mode == "down" || calls == failOn { return .unreachable }
            if token != good { return .refused }
            for m in add where !rows.contains(where: { $0.key == m.key }) { rows.append(m) }
            let after = Array(rows.dropFirst(Int(since))), out = Array(after.prefix(page)), sent = Set(add.map(\.key))
            return .ok(HeardPage(seq: since + Int64(out.count), add: out.filter { !sent.contains($0.key) }, more: after.count > page))
        }
        func playlists(token: String, since: Int64, lists: [Playlist], tracks: [PlaylistTrack]) async -> Answer<PlaylistPage> { unexpected("playlist port", .unreachable) }
        func listens(token: String, rows: [Listen]) async -> Answer<Int64> { unexpected("listen port", .unreachable) }
    }
    let clock = Box<Int64>.clock()
    func sync(_ s: (any Server)?, _ d: Device) -> HeardSync { let c = clock; return HeardSync(server: s, store: d, heard: d, now: { c.value }) }

    @Test func theSharedFixture_everyValidMarkIsAMark_everyInvalidOneIsNot() {
        let fx = Repo.json("tests/fixtures/heard-pairs.json")
        let valid = fx["valid"]!.array!.map { Wire.mark($0) }
        #expect(valid.allSatisfy { $0 != nil })
        #expect(json(Wire.heardBody(since: 0, add: valid.compactMap { $0 }))["add"] == fx["valid"])
        for bad in fx["invalid"]!.array! { #expect(Wire.mark(bad) == nil, "\(bad.jsonString)") }
    }

    @Test func aRequestBodyIsItsNamedFieldsAndNothingElse() {
        #expect(Wire.heardBody(since: 7, add: [Heard(key: "a1", at: 5), Heard(key: "t22", at: 6)]) == #"{"since":7,"add":[["a1",5],["t22",6]]}"#)
    }

    @Test func withNoTokenOrNoServerNothingIsSent() async {
        let s = FakeServer(), d = Device(); d.mark("a1", clock.value)
        #expect(await sync(s, d).run(fan: 9) == .none)
        d.tokenValue = TOKEN; d.stateValue = SyncState(fanId: 9)
        #expect(await sync(nil, d).run(fan: 9) == .none)
        #expect(await sync(nil, d).connect(TOKEN) == .unreachable)
        #expect(s.calls == 0)
    }

    @Test func twoDevicesThatMarkedThingsWhileApartEndWithTheUnion() async {
        let s = FakeServer(), phone = Device(), laptop = Device()
        phone.mark("a1", clock.value - 500); laptop.mark("t2", clock.value - 400); laptop.mark("a1", clock.value - 100)
        #expect(await sync(s, phone).connect(TOKEN) == .ok)
        #expect(await sync(s, laptop).connect(TOKEN) == .ok)
        clock.value += 120_000
        #expect(await sync(s, phone).run(fan: 9) == .ok)
        #expect(phone.heardKeys == ["a1", "t2"]); #expect(laptop.heardKeys == ["a1", "t2"])
        #expect(s.rows.first { $0.key == "a1" }!.at == clock.value - 120_000 - 500)            // the first time is the one kept
        #expect(phone.stateValue == SyncState(fanId: 9, heardSeq: 2, pushedAt: clock.value, syncedAt: clock.value))
    }

    @Test func onlyWhatWasMarkedSinceTheLastPushIsSent_andWhatWasPulledIsNeverSentBack() async {
        let s = FakeServer(), d = Device(), sync = sync(s, d); _ = await sync.connect(TOKEN)
        s.rows.append(Heard(key: "a50", at: 50_000))
        clock.value += 120_000; d.mark("a2", clock.value - 2_000)
        #expect(await sync.run(fan: nil) == .ok)
        #expect(s.rows.map(\.key) == ["a50", "a2"]); #expect(d.heardKeys == ["a2", "a50"])
        let before = s.rows.count; clock.value += 120_000
        _ = await sync.run(); #expect(s.rows.count == before)
    }

    @Test func aSyncThatFailsPartWayWritesNothingItPulled() async {
        let s = FakeServer(); s.rows.append(Heard(key: "a900", at: 9_000)); s.page = 1
        let d = Device(); d.tokenValue = TOKEN; d.stateValue = SyncState(fanId: 9); d.mark("t1", clock.value)
        s.failOn = 2
        #expect(await sync(s, d).run(fan: 9) == .unreachable)
        #expect(d.heardKeys == ["t1"]); #expect(d.stateValue == SyncState(fanId: 9, error: SyncState.unreachable))
        s.failOn = 0; clock.value += 120_000
        #expect(await sync(s, d).run(fan: 9) == .ok)
        #expect(d.heardKeys == ["t1", "a900"]); #expect(d.stateValue!.error == nil)
    }

    @Test func aRefusedTokenIsNotKept_andAReplacedOneGoesQuietUntilTheAppNextStarts() async {
        let s = FakeServer(), d = Device()
        s.good = "bp_" + String(repeating: "b", count: 43)
        #expect(await sync(s, d).connect(TOKEN) == .refused); #expect(await sync(s, d).connect("hello") == .refused)
        #expect(d.tokenValue == nil); #expect(s.calls == 1)                                      // the malformed one never left
        s.good = TOKEN; let sy = sync(s, d); _ = await sy.connect(TOKEN)
        s.good = "bp_" + String(repeating: "c", count: 43); clock.value += 120_000; d.mark("a1", clock.value)
        #expect(await sy.run(fan: 9) == .refused); #expect(d.stateValue!.error == SyncState.refused)
        let n = s.calls; clock.value += 120_000
        #expect(await sy.run(fan: 9) == .quiet); #expect(s.calls == n)
        #expect(await sync(s, d).run(fan: 9) == .refused)                                        // a new process tries once more
        #expect(d.heardKeys.contains("a1"))
    }

    @Test func aTokenForAnotherAccountPushesAndPullsNothing() async {
        let s = FakeServer(fanId: 9), d = Device(), sy = sync(s, d); _ = await sy.connect(TOKEN)
        let n = s.calls; clock.value += 120_000; d.mark("a1", clock.value)
        #expect(await sy.run(fan: 4) == .otherAccount); #expect(s.calls == n)
        #expect(d.stateValue!.error == SyncState.other)
        clock.value += 61_000
        #expect(await sy.run(fan: 9) == .ok); #expect(d.stateValue!.error == nil)
    }

    @Test func atMostOneSyncAMinute_andDisconnectKeepsEveryMark() async {
        let s = FakeServer(), d = Device(); d.mark("a1", clock.value); let sy = sync(s, d); _ = await sy.connect(TOKEN)
        let n = s.calls
        #expect(await sy.run(fan: 9) == .none); #expect(s.calls == n)
        clock.value += 61_000
        #expect(await sy.run(fan: 9) == .ok); #expect(s.calls == n + 1)
        await sy.disconnect()
        #expect(d.tokenValue == nil); #expect(d.stateValue == nil); #expect(d.heardKeys == ["a1"])
        clock.value += 61_000; #expect(await sy.run(fan: 9) == .none); #expect(s.calls == n + 1)
    }

    @Test func aTokenThatCanNoLongerBeOpenedAsksForANewOne() async {
        // The Keychain's key is gone (a restore, cleared credentials): the standing is there, the token is not.
        let s = FakeServer(), d = Device(); d.stateValue = SyncState(fanId: 9, heardSeq: 3, pushedAt: 5, syncedAt: 6)
        #expect(await sync(s, d).run(fan: 9) == .refused)
        #expect(s.calls == 0)
        #expect(d.saved!.error == SyncState.refused)                                            // so the admin screen shows the field again
    }

    @Test func aPageForAnotherAccountIsCheckedOnceAMinuteLikeEverythingElse() async {
        let s = FakeServer(fanId: 9), d = Device(), sy = sync(s, d); _ = await sy.connect(TOKEN)
        clock.value += 120_000
        #expect(await sy.run(fan: 4) == .otherAccount); let writes = d.saves
        #expect(await sy.run(fan: 4) == .none); #expect(d.saves == writes)
    }

    @Test func aTokenThePhoneCannotKeepIsNotConnected() async {
        let s = FakeServer(), d = Device(); d.keeps = false
        #expect(await sync(s, d).connect(TOKEN) == .unreachable); #expect(d.stateValue == nil)
    }

    @Test func anAnswerOfAnotherShapeIsNoAnswer() {
        let now = clock.value
        #expect(Wire.heardPage(#"{"seq":"x","add":[],"more":false}"#, now: now) == nil)
        #expect(Wire.heardPage(#"{"seq":1,"add":[["<b>",5]],"more":false}"#, now: now) == nil)
        #expect(Wire.heardPage(#"{"seq":1,"add":[["a1",\#(now + 2 * 86_400_000)]],"more":false}"#, now: now) == nil)
        #expect(Wire.heardPage("not json", now: now) == nil)
        #expect(Wire.heardPage(#"{"seq":3,"add":[["a1",5]],"more":true}"#, now: now) == HeardPage(seq: 3, add: [Heard(key: "a1", at: 5)], more: true))
        #expect(Wire.fan(#"{"fanId":42}"#) == 42); #expect(Wire.fan(#"{"fanId":"42"}"#) == nil); #expect(Wire.fan("{}") == nil)
    }

    @Test func theStatusLineSaysWhatTheExtensionSays() {
        let base = SyncState(fanId: 9, heardSeq: 3, pushedAt: 0, syncedAt: 0)
        func with(_ f: (inout SyncState) -> Void) -> SyncState { var s = base; f(&s); return s }
        #expect(HeardSync.statusLine(nil, waiting: 0, now: 1_000) == "Not connected")
        #expect(HeardSync.statusLine(base, waiting: 0, now: 1_000) == "First sync running")
        #expect(HeardSync.statusLine(with { $0.syncedAt = 1_000 }, waiting: 0, now: 31_000) == "Synced just now")
        #expect(HeardSync.statusLine(with { $0.syncedAt = 1_000 }, waiting: 0, now: 1_000 + 2 * 60_000) == "Synced 2 min ago")
        #expect(HeardSync.statusLine(with { $0.syncedAt = 1_000 }, waiting: 0, now: 1_000 + 3 * 3_600_000) == "Synced 3 h ago")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.unreachable }, waiting: 3, now: 5_000) == "3 changes waiting. Cannot reach the server.")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.unreachable }, waiting: 1, now: 5_000) == "1 change waiting. Cannot reach the server.")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.unreachable }, waiting: 0, now: 5_000) == "Cannot reach the server.")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.unreachable }, waiting: 2, now: 5_000, online: false) == "2 changes waiting. No connection.")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.refused }, waiting: 0, now: 5_000) == "Not connected. That token no longer works.")
        #expect(HeardSync.statusLine(with { $0.error = SyncState.other }, waiting: 0, now: 5_000) == "This token belongs to another Bandcamp account.")
        #expect(!HeardSync.statusLine(base, waiting: 0, now: 1).contains("—"))
    }
}
