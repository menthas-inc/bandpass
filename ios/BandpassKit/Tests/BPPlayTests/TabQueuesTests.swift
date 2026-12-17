import Foundation
import Testing
import BPModel
@testable import BPPlay

/// 039 AC-4 to AC-7: a queue a tab over the one player.
@Suite(.timeLimit(.minutes(1))) @MainActor struct TabQueuesTests {
    let a = [ref(1), ref(2), ref(3)], b = [ref(11), ref(12)]

    func play(_ r: Rig, _ tabs: TabQueues, _ tab: Int, _ refs: [TrackRef], at: Int = 0) async {
        tabs.turn(to: tab); await r.start(refs, source: "Tab \(tab)", at: at); r.sounding()
    }

    @Test func playingInBLeavesAsQueueAndPlaceToTheSecond() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); r.player.next(); await r.idle(); r.engine.position = 12.5
        r.sounding(); r.timers.advance(5); await r.idle()
        let listened = r.listens.count
        await play(r, tabs, 2, b)
        #expect(r.listens.count == listened + 1)
        #expect(tabs.active == 2 && r.player.row == 2 && r.player.queue.map(\.trackId) == [11, 12])
        let rest = tabs.rest(1)
        #expect(rest?.items.map(\.trackId) == [1, 2, 3] && rest?.index == 1 && rest?.positionMs == 12_500 && rest?.source == "Tab 1")
        #expect(tabs.rest(2) == nil)
        await r.idle()
        #expect(SavedQueue.decode(r.rows.value[1]!.state)?.positionMs == 12_500)
    }

    @Test func playingATabAgainGoesOnFromItsPlaceAndDoesNotAskBandcampUntilPlay() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); r.player.next(); await r.idle(); r.engine.position = 12.5
        await play(r, tabs, 2, b)
        let before = r.asked.count, sessions = r.session.activations
        tabs.turn(to: 1)
        #expect(r.player.row == 1 && r.player.queue.map(\.trackId) == [1, 2, 3] && r.player.index == 1 && r.player.position() == 12.5)
        #expect(!r.player.wantsToPlay && !r.player.playing && r.asked.count == before && r.session.activations == sessions)
        #expect(tabs.rest(1) == nil && tabs.rest(2)?.items.map(\.trackId) == [11, 12])
        tabs.resume(2)
        await r.idle()
        #expect(r.player.row == 2 && r.player.wantsToPlay && r.player.queue.map(\.trackId) == [11, 12])
    }

    @Test func nextWalksTheQueueOfTheTabThatPlays() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); await play(r, tabs, 2, b)
        r.player.next(); await r.idle()
        #expect(r.player.current?.trackId == 12 && tabs.rest(1)?.index == 0)
    }

    @Test func closingTheTabThatPlaysKeepsItGoingAndItsRowGoesWhenAnotherPlays() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); await play(r, tabs, 2, b)
        tabs.close(2)
        #expect(r.player.playing && r.player.queue.map(\.trackId) == [11, 12] && tabs.active == 2 && r.droppedRows.all.isEmpty)
        await play(r, tabs, 1, a)
        await r.idle()
        #expect(r.droppedRows.all == [2] && r.rows.value[2] == nil && tabs.rest(2) == nil && tabs.active == 1)
    }

    @Test func closingARestingTabDropsItsQueueAndItsRow() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); await play(r, tabs, 2, b)
        await r.idle()
        #expect(r.rows.value[1] != nil)
        tabs.close(1); await r.idle()
        #expect(tabs.rest(1) == nil && r.rows.value[1] == nil && r.droppedRows.all == [1] && r.player.playing)
    }

    @Test func atTheEndOfBNothingPlaysAndATabDoesNotTakeOver() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); await play(r, tabs, 2, b)
        let before = r.asked.count
        r.engine.end(); await r.idle(); r.engine.end(); await r.idle()
        #expect(!r.player.wantsToPlay && tabs.active == 2 && r.player.row == 2 && r.asked.count == before)
        #expect(tabs.rest(1)?.index == 0)
    }

    @Test func theTabsOwnButtonTogglesWhenActiveAndPlaysOnFromItsPlaceOtherwise() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a)
        tabs.resume(1); #expect(!r.player.wantsToPlay)
        tabs.resume(1); #expect(r.player.wantsToPlay)
        await play(r, tabs, 2, b)
        tabs.resume(1); await r.idle()
        #expect(tabs.active == 1 && r.player.wantsToPlay && r.player.current?.trackId == 1)
    }

    @Test func afterARestartEveryTabIsThereAndPausedAndRowZeroStillRestoresForAnIPhone() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); r.player.next(); await r.idle(); r.engine.position = 7
        await play(r, tabs, 2, b); r.engine.position = 3; r.engine.sound(false); await r.idle()
        let rows = r.rows.value
        let again = Rig(), t2 = TabQueues(again.player)
        again.rows.value = rows
        await t2.restore(active: 2, tabs: [1, 2, 3])
        #expect(t2.active == 2 && again.player.row == 2 && again.player.queue.map(\.trackId) == [11, 12] && again.player.position() == 3)
        #expect(!again.player.wantsToPlay && again.asked.count == 0 && again.session.activations == 0)
        #expect(t2.rest(1)?.index == 1 && t2.rest(1)?.positionMs == 7_000 && t2.rest(3) == nil)
        let phone = Rig(restoring: QueueRow(id: 0, state: SavedQueue(source: "s", items: a, index: 2, positionMs: 0).encode()))
        await phone.player.restore()
        #expect(phone.player.row == 0 && phone.player.index == 2)
        await phone.start([ref(9)]); await phone.idle()
        #expect(phone.queues.all.allSatisfy { $0.id == 0 })
    }

    @Test func aPlayPressedWhileTheQueuesAreStillReadIsNotCutOff() async {
        let r = Rig(), tabs = TabQueues(r.player)
        r.rows.value = [1: QueueRow(id: 1, state: SavedQueue(source: "s", items: a, index: 1, positionMs: 0).encode()), 2: QueueRow(id: 2, state: SavedQueue(source: "s", items: b, index: 0, positionMs: 0).encode())]
        async let restored: Void = tabs.restore(active: 1, tabs: [1, 2])
        await play(r, tabs, 3, [ref(21)])
        await restored; await r.idle()
        #expect(tabs.active == 3 && r.player.wantsToPlay && r.player.current?.trackId == 21)
        #expect(tabs.rest(1)?.index == 1 && tabs.rest(2)?.items.count == 2 && tabs.rest(3) == nil)
    }

    @Test func theQueueOfATabClosedWhileItPlayedGoesAtTheNextStart() async {
        let r = Rig(), tabs = TabQueues(r.player)
        r.rows.value = [5: QueueRow(id: 5, state: SavedQueue(source: "s", items: a, index: 0, positionMs: 0).encode())]
        await tabs.restore(active: 5, tabs: [1]); await r.idle()
        #expect(tabs.active == nil && r.player.queue.isEmpty && r.rows.value[5] == nil)
    }

    @Test func carryingOnATabWithNoQueueLeavesTheMusicAlone() async {
        let r = Rig(), tabs = TabQueues(r.player)
        await play(r, tabs, 1, a); tabs.resume(2)
        #expect(tabs.active == 1 && r.player.wantsToPlay)
    }
}
