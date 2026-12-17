import Foundation
import Testing
import BPModel
@testable import BPPlay

/// 038: the same events in the orders a real network gives them. The stream and the posts are two connections, so what was said first may come last.
@Suite(.timeLimit(.minutes(1))) @MainActor struct RemoteOrderTests {
    private let queue = [ref(1, release: 1), ref(2, release: 2), ref(3, release: 3)]
    private let mine = [ref(7, release: 7), ref(8, release: 8)]

    @Test func aStateOfTheOldPlayerThatCrossesTheClaimDoesNotStopWhatWasJustStarted() async {
        let l = Lane(); await l.asRemote(queue: queue)
        let gate = Gate(); l.net.hold.value = gate
        l.r.player.play(mine, source: "Car"); await l.quiet()                                       // picked in the car: this device's own (AC-12)
        #expect(l.net.posts.all.last?.claim == true && l.link.role == .player)
        l.r.timers.advance(1)
        await l.send(.state(Lane.state("Pixel 9", sounding: true)))                                  // sent before the claim was read
        #expect(l.r.player.wantsToPlay && l.link.role == .player && l.said.count == 0)
        await gate.release(); l.net.hold.value = nil; await l.quiet()
        l.r.timers.advance(1)
        await l.send(.state(Lane.state("Pixel 9", sounding: true)), late: 3)                          // and one that was held up on the way until after the answer
        #expect(l.r.player.wantsToPlay && l.link.role == .player && l.said.count == 0)
        await l.send(.state(Lane.state("Pixel 9", sounding: true)))                                  // a later one is the truth (AC-2)
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Pixel 9"))
    }

    @Test func aClaimThatDidNotGetThroughIsTriedAgainForTenSecondsAndThenNoLongerAClaim() async {
        let l = Lane(); await l.connect(); await l.send(.state(RemoteState(player: nil)))
        l.net.reply.value = .failed
        l.r.player.play(mine, source: "S"); await l.quiet()
        let n = l.net.posts.count
        l.r.timers.advance(2.1); await l.quiet()
        #expect(l.net.posts.count == n + 1 && l.net.posts.all.allSatisfy { $0.claim })
        for _ in 0..<5 { l.r.timers.advance(2.1); await l.quiet() }
        l.net.reply.value = .conflict(player: "Mac")                                                // hours on, another device has started since: it is the later one (AC-2)
        await l.send(.state({ var s = Lane.state("Mac", queue: queue); s.v = 4; return s }()))
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Mac") && l.said.all == ["Paused · now playing on Mac"])
    }

    @Test func aStartWhileTheServerIsAwayIsDrawnAsThisDevicesOwnAtOnce() async {
        let l = Lane(); await l.asRemote(queue: queue)
        l.net.close(); await l.quiet(); l.r.timers.advance(15.1); await l.quiet()
        #expect(l.link.role == .quiet("Pixel 9", .answering))
        l.net.reply.value = .failed
        l.r.player.play(mine, source: "S"); await l.quiet()
        #expect(l.link.role == .player && l.link.remote.queue.isEmpty && l.r.player.wantsToPlay && l.link.strip(sounding: true) == nil)
    }

    @Test func whileItIsQuietOnlyPlayDoesAnythingAndItCarriesOnHere() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1)
        await l.send(.state(Lane.state("Pixel 9", index: 1, positionMs: 41_000, quiet: true)))
        let p = l.link.remote
        #expect(l.link.role == .quiet("Pixel 9", .answering) && !p.playing && !p.wantsToPlay && !p.starting)        // the control shows Play, not Pause
        p.next(); p.previous(); p.albumStep(1); p.retry(); p.seek(to: 3); p.remove(at: 0); p.move(from: 0, to: 1); p.clear(); p.jump(to: 2); await l.quiet()
        #expect(l.net.presses.count == 0 && l.said.count == 0)
        p.toggle(); await l.quiet()
        #expect(l.r.player.queue.map(\.trackId) == [1, 2, 3] && l.r.player.index == 1 && l.r.player.wantsToPlay && l.link.role == .player)
    }

    @Test func theSourceLineComesWithTheQueueAndMovesWithIt() async {
        let l = Lane(); await l.connect()
        var s = Lane.state("Pixel 9", queue: queue, index: 1, sounding: true); s.source = "Playing from Dub techno"
        await l.send(.state(s)); await l.send(.state(Lane.state("Pixel 9", index: 1)))
        #expect(l.link.remote.source == "Playing from Dub techno" && l.link.remote.line == "Playing from Dub techno · on Pixel 9")
        let move = Task { await l.link.takeHere() }; await l.quiet()
        await l.send(.state(Lane.state("Pixel 9", index: 1, sounding: false, did: l.net.pressIds.all.last))); await move.value; await l.quiet()
        #expect(l.r.player.source == "Playing from Dub techno" && l.net.posts.all.first?.source == "Playing from Dub techno" && l.link.remote.line.isEmpty)
    }

    @Test func anAlbumPressedFromARemoteKeepsThePlayersOwnSourceLine() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(queue, source: "Playing from your feed"); await l.quiet()
        await l.press("a", .album(mine, source: "whatever the remote shows"))
        #expect(l.r.player.source == "Playing from your feed" && l.said.all.last == "Playing from Mac")
    }

    @Test func playOnTheLockScreenPlaysMusicThatWasPausedElsewhere() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1, sounding: false)
        l.r.player.play(); await l.quiet()
        await l.send(.state(Lane.state("Pixel 9", index: 1, sounding: false, did: l.net.pressIds.all.last))); await l.quiet()
        #expect(l.r.player.wantsToPlay && l.link.role == .player)
    }

    @Test func losingTheMusicDuringACallDoesNotStartItAgainAfterIt() async {
        let l = Lane(); await l.asPlayer(); await l.r.start(queue); l.r.sounding(); await l.quiet()
        l.r.player.interruption(began: true, shouldResume: false)
        await l.send(.lost(to: "Mac"))
        l.r.player.interruption(began: false, shouldResume: true); await l.quiet()
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Mac"))
    }

    @Test func playWithNothingQueuedClaimsNothing() async {
        let l = Lane(); await l.connect(); await l.send(.state(RemoteState(player: nil)))
        l.r.player.play(); await l.quiet()
        #expect(l.net.posts.count == 0 && l.link.role == .none)
    }

    @Test func anAnswerFromBeforeTheLossDoesNotTakeTheRoleBack() async {
        let l = Lane(); await l.asPlayer(); await l.r.start(queue); l.r.sounding(); await l.quiet()
        let gate = Gate(); l.net.hold.value = gate
        l.r.player.seek(to: 9); await l.quiet(); l.r.timers.advance(1)
        await l.send(.lost(to: "Mac")); await gate.release(); l.net.hold.value = nil; await l.quiet()
        #expect(l.link.role == .remote("Mac"))
    }

    @Test func aRefusedPostKeepsTheQueueThatTheStreamAlreadyBrought() async {
        let l = Lane(); await l.connect(); await l.send(.state(RemoteState(player: nil)))
        await l.r.start(queue); l.r.sounding(); await l.quiet()
        let gate = Gate(); l.net.hold.value = gate; l.net.reply.value = .conflict(player: "Mac")
        l.r.player.seek(to: 9); await l.quiet(); l.r.timers.advance(1)
        await l.send(.state(Lane.state("Mac", queue: mine))); await gate.release(); l.net.hold.value = nil; await l.quiet()
        #expect(l.link.role == .remote("Mac") && l.link.remote.queue.map(\.trackId) == [7, 8])
    }

    @Test func aStartWithNoConnectionYetClaimsAsSoonAsThereIsOne() async {
        let l = Lane()
        l.r.player.play(mine, source: "Car"); await l.quiet()                                       // in the car with the app behind: nothing is connected (AC-12)
        #expect(l.link.role == .player && l.net.posts.count == 0)                                  // which is what the app connects on
        l.link.connect(l.net); await l.quiet()
        await l.send(.state(Lane.state("Mac", queue: queue, sounding: false)))
        #expect(l.net.posts.all.first?.claim == true && l.r.player.wantsToPlay && l.link.role == .player && l.said.count == 0)
    }

    @Test func aPressStuckBehindAnotherIsNotSentOnceItWasGivenUpOn() async {
        let l = Lane(); await l.asRemote(queue: queue)
        let gate = Gate(); l.net.pressHold.value = gate
        l.link.remote.pause(); await l.quiet(); l.link.remote.next(); await l.quiet()
        l.r.timers.advance(5.1); await l.quiet()
        #expect(l.said.count == 2)
        await gate.release(); l.net.pressHold.value = nil; await l.quiet()
        #expect(l.net.presses.all == [.pause])
    }

    @Test func aDeviceOpenedWhileThePlayerIsSilentIsOfferedNothingAndBecomesItsRemoteWhenItAnswers() async {
        let l = Lane(); await l.connect()
        await l.send(.state(Lane.state("Pixel 9", queue: queue, quiet: true)))
        #expect(l.link.role == .none && l.link.strip(sounding: false) == nil)
        await l.send(.state(Lane.state("Pixel 9", index: 1)))                                       // the queue came once, with the first
        #expect(l.link.role == .remote("Pixel 9") && l.link.remote.current?.trackId == 2)
    }

    @Test func aPausedPlayerKeepsItsPlaceThroughADeploy() async {
        let l = Lane(); await l.asPlayer(); await l.r.start(queue); l.r.player.pause(); await l.quiet()
        let n = l.net.posts.count
        await l.send(.state({ var s = RemoteState(player: nil); s.fresh = true; return s }()))
        #expect(l.net.posts.count == n + 1 && l.net.posts.all.last?.claim == true && l.net.posts.all.last?.sounding == false && l.net.posts.all.last?.queue?.count == 3 && l.link.role == .player)
    }

    @Test func aStreamThatKeepsEndingAtOnceIsOpenedLessAndLess() async {
        let l = Lane(); await l.connect(); await l.send(.beat)
        for wait in [1.0, 2, 4] {
            let n = l.net.opens.value
            l.net.close(); await l.quiet(); l.r.timers.advance(wait - 0.2); await l.quiet()
            #expect(l.net.opens.value == n)
            l.r.timers.advance(0.3); await l.quiet(); #expect(l.net.opens.value == n + 1)
            await l.send(.beat)
        }
    }

    @Test func aQueueThatChangedWhileAPostWasOnItsWayGoesWithTheNext() async {
        let l = Lane(); await l.asPlayer()
        let gate = Gate(); l.net.hold.value = gate
        l.r.player.play(queue, source: "x"); await l.quiet()                                        // its queue is on its way
        let v = l.net.posts.all.last!.v
        await l.press("a", .remove(v: v, at: 2)); await l.press("b", .remove(v: v, at: 1))          // the second names the old queue, and is refused
        await gate.release(); l.net.hold.value = nil; await l.quiet()
        let sent = l.net.posts.all.filter { $0.queue != nil }.last!
        #expect(sent.queue!.count == 2 && sent.v == l.net.posts.all.last!.v)
    }
}
