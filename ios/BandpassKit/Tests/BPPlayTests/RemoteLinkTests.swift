import Foundation
import Testing
import BPModel
@testable import BPPlay

/// 038 B3: this device as the player. What it posts, the presses it does, and the ones it drops.
@Suite(.timeLimit(.minutes(1))) @MainActor struct RemoteLinkTests {
    private func three() -> [TrackRef] { [ref(1, release: 1), ref(2, release: 2), ref(3, release: 3)] }

    // MARK: Posts

    @Test func aStartByThePersonClaimsWithTheWholeQueueAndASoundIsAPlainPost() async {
        let l = Lane()
        await l.connect(); await l.send(.state(RemoteState(player: nil)))
        await l.r.start(three(), source: "Playing from your feed")
        await l.quiet()
        let first = l.net.posts.all.first
        #expect(first?.claim == true && first?.queue?.map(\.trackId) == [1, 2, 3] && first?.index == 0 && first?.sounding == false)
        #expect(l.link.role == .player)
        let n = l.net.posts.count
        l.r.sounding(); await l.quiet()
        #expect(l.net.posts.count == n + 1 && l.net.posts.all.last?.claim == false && l.net.posts.all.last?.queue == nil && l.net.posts.all.last?.sounding == true && l.net.posts.all.last?.v == first?.v)
        #expect(l.net.posts.all.dropFirst().allSatisfy { !$0.claim && $0.queue == nil })
    }

    @Test func changesInOneTurnAreOnePostAndAQueueChangeRaisesVByOne() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); await l.quiet()
        let n = l.net.posts.count, v = l.net.posts.all.last?.v ?? -1
        l.r.player.seek(to: 30); l.r.player.next(); l.r.player.pause()
        await l.quiet()
        #expect(l.net.posts.count == n + 1)
        #expect(l.net.posts.all.last?.index == 1 && l.net.posts.all.last?.v == v && l.net.posts.all.last?.queue == nil)
        l.r.player.remove(at: 2); await l.quiet()
        #expect(l.net.posts.all.last?.v == v + 1 && l.net.posts.all.last?.queue?.count == 2)
    }

    @Test func aTrackThatChangesByItselfIsAPlainPostNotAClaim() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); l.r.sounding(); await l.quiet()
        await l.r.idle(); l.r.engine.end(); await l.quiet()
        #expect(l.r.player.index == 1 && l.net.posts.all.last?.index == 1 && l.net.posts.all.last?.claim == false)
    }

    @Test func restoringTheSavedQueueAtLaunchClaimsNothing() async {
        let row = QueueRow(id: 0, state: SavedQueue(source: "S", items: three(), index: 1, positionMs: 5_000).encode())
        let l = Lane(restoring: row)
        await l.connect(); await l.r.player.restore(); await l.quiet()
        #expect(l.net.posts.count == 0 && l.link.role == .none)
    }

    @Test func aDeviceThatIsNotThePlayerAndNotSoundingPostsNothing() async {
        let l = Lane(restoring: QueueRow(id: 0, state: SavedQueue(source: "S", items: three(), index: 0, positionMs: 0).encode()))
        await l.asRemote(); await l.r.player.restore()                                      // its own queue, as a remote's own last queue stays (AC-19)
        let posts = l.net.posts.count
        l.r.player.seek(to: 9); l.r.player.next(); await l.quiet()
        #expect(l.net.posts.count == posts)
    }

    @Test func everyConnectionsFirstPostCarriesTheWholeQueueAndSoDoesOneAfterNoPlayerWhileItSounds() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); l.r.sounding(); await l.quiet()
        l.net.posts.all.forEach { _ in }
        let n = l.net.posts.count
        l.net.close(); await l.quiet(); l.r.timers.advance(1); await l.quiet()
        #expect(l.net.opens.value == 2)
        var s = RemoteState(player: "iPhone"); s.you = true; await l.send(.state(s))
        #expect(l.net.posts.count > n && l.net.posts.all[n].queue?.count == 3)
        let m = l.net.posts.count
        await l.send(.state({ var s = RemoteState(player: nil); s.fresh = true; return s }()))
        #expect(l.net.posts.count > m && l.net.posts.all[m].queue?.count == 3 && l.net.posts.all[m].sounding == true)
    }

    @Test func oneIsInFlightAtATimeAndTheNewestStateWins() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); await l.quiet()
        let n = l.net.posts.count
        let gate = Gate(); l.net.hold.value = gate
        l.r.player.seek(to: 10); await l.quiet()
        #expect(l.net.posts.count == n + 1)
        l.r.player.seek(to: 20); await l.quiet(); l.r.player.seek(to: 30); await l.quiet()
        #expect(l.net.posts.count == n + 1)
        await gate.release(); l.net.hold.value = nil; await l.quiet()
        #expect(l.net.posts.count == n + 2 && l.net.posts.all.last?.positionMs == 30_000)
    }

    @Test func aConflictPausesWhatSoundsAndMakesItTheOthersRemote() async {
        let l = Lane(); await l.connect(); await l.send(.state(RemoteState(player: nil)))
        l.net.reply.value = .conflict(player: "Mac")
        await l.r.start(three()); l.r.sounding(); await l.quiet()
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Mac") && l.said.all == ["Paused · now playing on Mac"])
    }

    @Test func lostFromTheServerPausesAndMakesItTheNewPlayersRemote() async {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); l.r.sounding(); await l.quiet()
        await l.send(.lost(to: "Mac"))
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Mac") && l.said.all == ["Paused · now playing on Mac"])
    }

    // MARK: Presses

    private func playing() async -> Lane {
        let l = Lane(); await l.asPlayer()
        await l.r.start(three()); l.r.sounding(); await l.quiet()
        await l.send(.beat)
        return l
    }

    @Test func aPressIsDoneAndAnsweredAtOnceAndAPauseIsSaid() async {
        let l = await playing()
                await l.press("p1", .pause)
                #expect(!l.r.player.wantsToPlay && l.net.posts.all.last?.did == "p1" && l.net.posts.all.last?.no == false && l.said.all == ["Paused from Mac"])
        await l.press("p2", .play)
                #expect(l.r.player.wantsToPlay && l.net.posts.all.last?.did == "p2" && l.said.all.last == "Playing from Mac")
    }

    @Test func aPressSixSecondsLateDoesNothingAndOneAfterALongSleepIsDone() async {
        let l = await playing()
        await l.press("late", .next, late: 6)
        #expect(l.r.player.index == 0 && l.net.posts.all.last?.did == nil)
        await l.press("edge", .next, late: 4.9)
        #expect(l.r.player.index == 1)
        l.r.timers.advance(3_600); await l.send(.beat)                                  // a clock that runs through sleep: both clocks moved
        await l.press("after", .next)
        #expect(l.r.player.index == 2)
    }

    @Test func theSameIdTwiceIsDoneOnce() async {
        let l = await playing()
        await l.press("x", .next); await l.press("x", .next)
        #expect(l.r.player.index == 1)
    }

    @Test func aChangeNamingAnOldQueueIsRefusedWithNoAndLeavesTheQueue() async {
        let l = await playing()
        let v = l.net.posts.all.last?.v ?? -1
        await l.press("old", .remove(v: v + 5, at: 1))
        #expect(l.r.player.queue.count == 3 && l.net.posts.all.last?.did == "old" && l.net.posts.all.last?.no == true)
        await l.press("new", .remove(v: v, at: 1))
        #expect(l.r.player.queue.map(\.trackId) == [1, 3] && l.net.posts.all.last?.no == false)
    }

    @Test func eachStartingPressReachesThePlayer() async {
        let l = await playing()
        let extra = [ref(7, release: 7)]
        await l.press("a", .add(extra, next: true)); #expect(l.r.player.queue.map(\.trackId) == [1, 7, 2, 3])
        await l.press("b", .add([ref(8, release: 8)], next: false)); #expect(l.r.player.queue.map(\.trackId).last == 8)
        await l.press("c", .start(SavedQueue(source: "S", items: [ref(9, release: 9)], index: 0, positionMs: 0)))
        #expect(l.r.player.queue.map(\.trackId) == [9] && l.r.player.source == "S" && l.net.posts.all.last?.claim == false)
    }

    // MARK: Moving the music away

    @Test func aYieldPausesAnswersWithItsPlaceAndPlaysOnWhenNobodyClaims() async {
        let l = await playing()
        l.r.engine.position = 42; l.r.timers.advance(1)
        await l.press("y", .yield)
        let a = l.net.posts.all.last
                #expect(!l.r.player.wantsToPlay && a?.did == "y" && a?.sounding == false && a?.positionMs == 42_000 && a?.plays == 1)
        l.r.timers.advance(4.9); await l.quiet()
        #expect(!l.r.player.wantsToPlay)
        l.r.timers.advance(0.2); await l.quiet()
        #expect(l.r.player.wantsToPlay && l.link.role == .player)
    }

    @Test func aYieldThatWasClaimedStaysPausedAndWritesNoListenRow() async {
        let l = await playing()
        l.r.timers.advance(4)                                                                 // four seconds heard: the mark is set
        await l.press("y", .yield); l.r.engine.sound(false)                                  // the engine reports the stop, as the real one does
        #expect(l.net.posts.all.last?.heard == true)
        await l.send(.lost(to: "Mac"))
        l.r.timers.advance(10); await l.quiet()
        #expect(!l.r.player.wantsToPlay && l.link.role == .remote("Mac") && l.said.all.contains("Paused · now playing on Mac") == false)
        l.r.player.next(); await l.r.idle()                                                   // the queue moves on here later
        #expect(l.r.listens.count == 0)
    }

    @Test func aYieldOfPausedMusicDoesNotPlayItOn() async {
        let l = await playing()
        await l.press("p", .pause); await l.press("y", .yield)
        l.r.timers.advance(6); await l.quiet()
        #expect(!l.r.player.wantsToPlay)
    }
}
