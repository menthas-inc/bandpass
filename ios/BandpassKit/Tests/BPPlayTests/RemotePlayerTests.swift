import Foundation
import Testing
import BPModel
@testable import BPPlay

/// 038 B4: this device as a remote. Every start goes out as one press, nothing is resolved here, and what the player says is what is drawn.
@Suite(.timeLimit(.minutes(1))) @MainActor struct RemotePlayerTests {
    private let queue = [ref(1, release: 1), ref(2, release: 2), ref(3, release: 3)]

    @Test func aStartIsOnePressAndNothingIsResolvedOrLoadedHere() async {
        let l = Lane(); await l.asRemote()
        let out: any PlayerControls = l.link.remote
        out.play([ref(7, release: 7), ref(8, release: 8)], source: "Playing from X", start: 1)
        await l.quiet()
        #expect(l.net.presses.all == [.start(SavedQueue(source: "Playing from X", items: [ref(7, release: 7), ref(8, release: 8)], index: 1, positionMs: 0))])
        #expect(l.r.asked.count == 0 && l.r.engine.syncs.isEmpty && l.r.player.queue.isEmpty && l.r.session.activations == 0)
    }

    @Test func everyControlIsOnePressNamingTheQueueItWasMadeOn() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1)
        let out: any PlayerControls = l.link.remote
        out.toggle(); out.next(); out.previous(); out.albumStep(-1); out.retry(); out.seek(to: 12.5)
        out.jump(to: 2); out.remove(at: 0); out.move(from: 0, to: 2); out.clear()
        out.insertAlbum([ref(9)], source: "Playing X"); out.add([ref(10)]); out.append([ref(11)])
        await l.quiet()
        #expect(l.net.presses.all == [.pause, .next, .previous, .albumStep(-1), .retry, .seek(ms: 12_500), .jump(v: 1, at: 2), .remove(v: 1, at: 0), .move(v: 1, from: 0, to: 2), .clear(v: 1),
                                      .album([ref(9)], source: "Playing X"), .add([ref(10)], next: true), .add([ref(11)], next: false)])
        await l.send(.state(Lane.state("Pixel 9", index: 1, sounding: false)))
        l.link.remote.toggle(); await l.quiet()
        #expect(l.net.presses.all.last == .play)
    }

    @Test func theStateIsDrawnAndThePlaceMovesOnByItselfWhileItSounds() async {
        let l = Lane(); await l.asRemote(queue: queue, index: 1, positionMs: 41_000)
        let p = l.link.remote
        #expect(p.queue.map(\.trackId) == [1, 2, 3] && p.current?.trackId == 2 && p.playing && p.wantsToPlay && !p.starting && p.line == "Playing on Pixel 9")
        #expect(p.progress.seconds == 41 && p.progress.duration == 200)
        l.r.timers.advance(2); #expect(abs(p.progress.seconds - 43) < 0.6)
        await l.send(.state(Lane.state("Pixel 9", positionMs: 50_000, sounding: false, v: 1, ageMs: 4_000)))
        l.r.timers.advance(5); #expect(p.progress.seconds == 50 && !p.playing)                     // a paused place stands still
        await l.send(.state(Lane.state("Pixel 9", positionMs: 50_000, sounding: true, v: 1, ageMs: 4_000)))
        #expect(p.progress.seconds == 54)
    }

    @Test func aPressShowsItsRingUntilTheAnswerAndSaysSoWhenItWasNotTakenInFiveSeconds() async {
        let l = Lane(); await l.asRemote(sounding: false)
        let p = l.link.remote
        p.toggle(); await l.quiet()
        #expect(p.starting && l.net.presses.count == 1)
        await l.send(.state(Lane.state("Pixel 9", sounding: true, did: l.net.pressIds.all.first)))
        #expect(!p.starting && l.said.count == 0)
        p.next(); await l.quiet()
        l.r.timers.advance(4.9); #expect(l.said.count == 0)
        l.r.timers.advance(0.2); await l.quiet()
        #expect(l.said.all == ["Pixel 9 didn't take that. Nothing changed."] && !p.starting && l.net.presses.count == 2)         // the press was sent once and is not sent again
        l.net.pressReply.value = .conflict(player: nil)
        p.pause(); await l.quiet()
        #expect(l.said.all.count == 2)
    }

    @Test func aRefusedChangeSaysTheQueueChanged() async {
        let l = Lane(); await l.asRemote()
        l.link.remote.remove(at: 1); await l.quiet()
        var s = Lane.state("Pixel 9", did: l.net.pressIds.all.first); s.no = true
        await l.send(.state(s))
        #expect(l.said.all == ["The queue changed on Pixel 9. Try again."])
    }

    @Test func theDevicesOwnQueueIsNeverOverwrittenByWhatItShowsAsARemote() async {
        let l = Lane()
        await l.r.start([ref(40, release: 40)], source: "mine"); l.r.player.pause()
        await l.asRemote()
        #expect(l.r.player.queue.map(\.trackId) == [40] && l.r.player.source == "mine" && l.link.remote.queue.count == 3)
    }

    @Test func aRemoteThatFindsItselfSoundingPausesAndSaysWhy() async {
        let l = Lane()
        await l.r.start(queue); l.r.sounding(); l.r.timers.advance(11); await l.connect()           // its start is the older one (AC-2)
        await l.send(.state(Lane.state("Mac", queue: queue)))
        #expect(!l.r.player.wantsToPlay && l.said.all == ["Paused · now playing on Mac"] && l.link.role == .remote("Mac"))
    }

    @Test func untilTheFirstAnswerItIsNotSettledAndTwoSecondsEndTheWait() async {
        let l = Lane(); l.link.connect(l.net); await l.quiet()
        #expect(!l.link.settled)
        l.r.timers.advance(2.1); #expect(l.link.settled)
        let k = Lane(); k.link.connect(k.net); await k.quiet()
        await k.send(.state(RemoteState(player: nil)))
        #expect(k.link.settled && k.link.role == .none)
    }

    // MARK: The role

    @Test func theRoleFollowsWhatTheServerSaysAndTheOfferIsOnlyForADeviceThatWasARemote() async {
        let l = Lane(); await l.asRemote()
        await l.send(.state(Lane.state("Pixel 9", quiet: true)))
        #expect(l.link.role == .quiet("Pixel 9", .answering))
        await l.send(.state(Lane.state("Pixel 9")))
        #expect(l.link.role == .remote("Pixel 9"))
        var over = RemoteState(player: nil); over.was = "Pixel 9"
        await l.send(.state(over))
        #expect(l.link.role == .quiet("Pixel 9", .over))
        // Never a remote: opened after the music ended, it shows its own player and offers nothing (AC-18).
        let k = Lane(); await k.connect(); await k.send(.state(over))
        #expect(k.link.role == .none)
    }

    @Test func aDeployKeepsWhatIsShownForFifteenSecondsThenTheRoleIsOver() async {
        let l = Lane(); await l.asRemote()
        var fresh = RemoteState(player: nil); fresh.fresh = true
        await l.send(.state(fresh))
        l.r.timers.advance(14.5); #expect(l.link.role == .remote("Pixel 9"))
        l.r.timers.advance(1); #expect(l.link.role == .quiet("Pixel 9", .over))
        let k = Lane(); await k.asRemote(); await k.send(.state(fresh)); await k.send(.state(Lane.state("Pixel 9")))
        k.r.timers.advance(20); #expect(k.link.role == .remote("Pixel 9"))
    }

    @Test func aRemoteWhoseOwnConnectionIsGoneFifteenSecondsSaysTheOtherIsNotAnswering() async {
        let l = Lane(); await l.asRemote()
        l.net.close(); await l.quiet()
        l.r.timers.advance(14); #expect(l.link.role == .remote("Pixel 9"))
        l.r.timers.advance(2); #expect(l.link.role == .quiet("Pixel 9", .answering))
        await l.quiet()                                                                       // the second connection is open again
        await l.send(.state(Lane.state("Pixel 9")))
        #expect(l.link.role == .remote("Pixel 9"))
    }

    @Test func theConnectionComesBackAfterOneTwoFourSecondsUpToThirty() async {
        let l = Lane(); await l.connect()
        for (n, wait) in [1.0, 2, 4, 8, 16, 30, 30].enumerated() {
            l.net.close(); await l.quiet()
            #expect(l.net.opens.value == n + 1)
            l.r.timers.advance(wait - 0.1); await l.quiet(); #expect(l.net.opens.value == n + 1)
            l.r.timers.advance(0.2); await l.quiet(); #expect(l.net.opens.value == n + 2)
        }
    }

    @Test func aPostThatIsAnsweredOpensALostConnectionAtOnceAndNotOneThatWasOpenedAndEnded() async {
        let l = Lane(); await l.connect(); l.r.player.play([ref(1)], source: "x"); await l.quiet()
        l.net.reply.value = .failed
        for w in [1.0, 2, 4] { l.net.close(); await l.quiet(); l.r.timers.advance(w); await l.quiet() }
        l.net.close(); await l.quiet(); let n = l.net.opens.value
        l.r.player.seek(to: 5); await l.quiet(); #expect(l.net.opens.value == n)
        l.net.reply.value = nil
        l.r.player.seek(to: 6); await l.quiet(); #expect(l.net.opens.value == n + 1)
        // Two devices with one id end each other's connection: each post must not open it again.
        var s = RemoteState(player: "iPhone"); s.you = true; await l.send(.state(s)); l.net.close(); await l.quiet()
        l.r.player.seek(to: 7); await l.quiet(); #expect(l.net.opens.value == n + 1)
    }

    @Test func theStripSaysWhatIsHappeningAndNothingWithNoPlayerElsewhere() async {
        let l = Lane(); await l.asRemote()
        #expect(l.link.spoken == "Now controlling Pixel 9" && Lane().link.spoken == nil)
        #expect(l.link.strip(sounding: true) == .init(words: "Playing on Pixel 9", device: "Pixel 9", button: "Switch here"))
        #expect(l.link.strip(sounding: false) == .init(words: "Paused on Pixel 9", device: "Pixel 9", button: "Switch here"))
        await l.send(.state(Lane.state("Pixel 9", quiet: true)))
        #expect(l.link.strip(sounding: true) == .init(words: "Pixel 9 isn't answering", device: "Pixel 9", button: "Carry on here", quiet: true))
        var over = RemoteState(player: nil); over.was = "Pixel 9"; await l.send(.state(over))
        #expect(l.link.strip(sounding: false) == .init(words: "Was playing on Pixel 9", device: "Pixel 9", button: "Carry on here", quiet: true))
        let k = Lane(); await k.asPlayer()
        #expect(k.link.strip(sounding: true) == nil && Lane().link.strip(sounding: true) == nil)
    }
}
