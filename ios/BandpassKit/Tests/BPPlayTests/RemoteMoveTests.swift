import Foundation
import Testing
import BPModel
@testable import BPPlay

/// 038 B5: Switch here and Carry on here.
@Suite(.timeLimit(.minutes(1))) @MainActor struct RemoteMoveTests {
    private let queue = [ref(1, release: 1), ref(2, release: 2), ref(3, release: 3)]

    private func answer(_ l: Lane, index: Int = 1, positionMs: Int = 42_000, plays: Int = 1, playedS: Int = 30, heard: Bool = true, no: Bool = false) async {
        var s = Lane.state("Pixel 9", index: index, positionMs: positionMs, sounding: false, did: l.net.pressIds.all.last)
        s.plays = plays; s.playedS = playedS; s.heard = heard; s.no = no
        await l.send(.state(s))
    }

    @Test func switchHereAsksTheOtherToLetGoAndStartsOnlyOnItsAnswerAtItsPlace() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1, positionMs: 41_000)
        let move = Task { await l.link.takeHere() }
        await l.quiet()
        #expect(l.net.presses.all == [.yield] && l.link.moving && l.r.player.queue.isEmpty && l.r.asked.count == 0 && l.net.posts.count == 0)
        await answer(l); await move.value; await l.quiet()
        #expect(l.r.player.queue.map(\.trackId) == [1, 2, 3] && l.r.player.index == 1 && l.r.player.wantsToPlay && !l.link.moving && l.link.role == .player)
        await l.r.idle(); #expect(l.r.engine.syncs.first?.first?.startAt == 42)                          // the engine is told where to start
        #expect(l.net.posts.all.first?.claim == true && l.net.posts.all.first?.queue?.count == 3 && l.net.posts.all.first?.index == 1)       // claimed before the track has loaded
        #expect(l.r.askedTracks.all.first == 2)
    }

    @Test func theMovedTrackIsCountedOnceAndLoggedOnceBetweenTheTwoDevices() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1)
        let move = Task { await l.link.takeHere() }
        await l.quiet(); await answer(l, plays: 1, playedS: 30, heard: true); await move.value
        await l.r.idle(); l.r.sounding(); await l.quiet()
        #expect(l.r.plays.all.map(\.count) == [1] && l.r.plays.all.map(\.trackId) == [2])         // its count is taken over, and the sound starting counts nothing more
        l.r.timers.advance(4)
        l.r.player.next(); await l.r.idle()
        #expect(l.r.listens.count == 1 && (l.r.listens.all.first?.seconds ?? 0) >= 34 && l.r.listens.all.first?.key == "t2")
        #expect(l.r.heard.count == 0)                                                               // the heard mark came along, so it is not written again
    }

    @Test func aTrackNotCountedThereIsCountedHereWhenItSounds() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1)
        let move = Task { await l.link.takeHere() }
        await l.quiet(); await answer(l, plays: 0, playedS: 0, heard: false); await move.value
        await l.r.idle(); l.r.sounding(); await l.quiet()
        #expect(l.r.plays.all.map(\.count) == [1])
    }

    @Test func pausedMusicMovesAndStaysPaused() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 2, sounding: false)
        let move = Task { await l.link.takeHere() }
        await l.quiet(); await answer(l, index: 2, positionMs: 7_000, plays: 0, playedS: 0, heard: false); await move.value; await l.quiet()
        #expect(l.r.player.index == 2 && !l.r.player.wantsToPlay && l.r.player.position() == 7 && l.r.session.activations == 0 && l.link.role == .player)
        #expect(l.net.posts.all.first?.claim == true && l.net.posts.all.first?.sounding == false)
    }

    @Test func aBareOutsidePlayWhileRemoteTakesTheMusicHereAndAPlayAsThePlayerDoesNot() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1)
        l.r.player.play(); await l.quiet()                                                         // the lock screen's play
        #expect(l.net.presses.all == [.yield] && l.r.player.queue.isEmpty)
        let p = Lane(); await p.asPlayer(); await p.r.start(queue); p.r.player.pause(); p.r.player.play(); await p.quiet()
        #expect(p.net.presses.count == 0 && p.r.player.wantsToPlay)
    }

    @Test func aRefusedOrUnansweredOrUnreachableYieldLeavesTheMusicWhereItIs() async {
        let words = "Couldn't move the music here. It's still on Pixel 9."
        let refused = Lane(); await refused.asRemote(queue: queue)
        let a = Task { await refused.link.takeHere() }; await refused.quiet(); await answer(refused, no: true); await a.value
        #expect(refused.said.all == [words] && refused.link.role == .remote("Pixel 9") && refused.r.player.queue.isEmpty && !refused.link.moving)
        let silent = Lane(); await silent.asRemote(queue: queue)
        let b = Task { await silent.link.takeHere() }; await silent.quiet()
        silent.r.timers.advance(5.1); await b.value
        #expect(silent.said.all == [words] && silent.link.role == .remote("Pixel 9") && silent.r.player.queue.isEmpty)
        let busy = Lane(); await busy.asRemote(queue: queue); busy.net.pressReply.value = .conflict(player: nil)
        await busy.link.takeHere()
        #expect(busy.said.all == [words] && busy.r.player.queue.isEmpty)
    }

    @Test func carryOnHereStartsTheQueueAtTheLastPlaceAndTakesNothingAlong() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1, positionMs: 41_000)
        var over = RemoteState(player: nil); over.was = "Pixel 9"; await l.send(.state(over))
        #expect(l.link.role == .quiet("Pixel 9", .over))
        await l.link.takeHere()
        #expect(l.net.presses.count == 0 && l.r.player.queue.map(\.trackId) == [1, 2, 3] && l.r.player.index == 1 && l.r.player.wantsToPlay && l.link.role == .player)
        await l.r.idle(); #expect(l.r.engine.syncs.first?.first?.startAt == 41)
        await l.quiet()
        #expect(l.net.posts.all.first?.claim == true)
        await l.r.idle(); l.r.sounding(); await l.quiet()
        #expect(l.r.plays.all.map(\.count) == [1])
    }

    @Test func nothingMovesWhenThereIsNothingToMoveOrNoRemote() async {
        let l = Lane(); await l.asPlayer(); await l.link.takeHere()
        #expect(l.net.presses.count == 0 && l.said.count == 0)
    }
}
