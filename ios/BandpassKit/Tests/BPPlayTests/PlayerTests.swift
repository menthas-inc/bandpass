import Foundation
import Observation
import Testing
import BPModel
import BPLogic
@testable import BPPlay

/// The player over a fake engine and a fake clock. Where Kotlin's PlaybackService had no test of its own, each case pins a PLAY row.
@Suite(.timeLimit(.minutes(1))) @MainActor struct PlayerTests {
    let tracks = (1...10).map { ref(Int64($0), release: Int64($0)) }

    // MARK: Starting

    @Test func aPlayResolvesTheFirstTrackAndHandsItToTheEngine() async {
        let r = Rig()
        #expect(r.session.activations == 0)                    // opening the app never takes the audio session
        await r.start(Array(tracks.prefix(3)))
        #expect(r.session.activations == 1)
        #expect(r.engine.loaded == [1, 2, 3] && r.engine.playRequested)
        #expect(r.player.current?.trackId == 1 && r.player.starting && !r.player.playing)
        r.sounding()
        #expect(r.player.playing && !r.player.starting)
    }

    @Test func theEngineHoldsTheCurrentItemAndTheNextTwoAtMost() async {
        let r = Rig()
        await r.start(tracks)
        #expect(r.engine.loaded == [1, 2, 3])
    }

    @Test func threeAreResolvedAheadWhileTheAppIsInFront() async {
        let r = Rig()
        await r.start(tracks)
        #expect(r.askedTracks.all == [1, 2, 3, 4])
    }

    @Test func tenAreResolvedAheadOnceTheAppGoesToTheBackgroundEachInsideABackgroundTask() async {
        let r = Rig()
        await r.start(tracks + (11...15).map { ref(Int64($0), release: Int64($0)) })
        r.player.appMoved(toBackground: true)
        await r.idle()
        #expect(r.askedTracks.all == Array(1...11).map(Int64.init))
        #expect(r.backgroundBegun.value >= 7 && r.backgroundBegun.value == r.backgroundEnded.value)
        let before = r.backgroundBegun.value
        r.player.appMoved(toBackground: false)
        r.engine.end(); r.engine.end(); await r.idle()
        #expect(r.backgroundBegun.value == before)           // in front again: no task, and no more than three ahead
    }

    @Test func resolvesNeverRunAtOnce() async {
        let r = Rig()
        await r.start(tracks)
        #expect(r.peak.value == 1)
    }

    // MARK: Presses

    @Test func aPressOnAnotherTrackWhileTheFirstStillResolvesPlaysOnlyTheLastPress() async {
        let r = Rig(); let gate = Gate(); r.gates.value = [1: gate]
        r.player.play([ref(1)], source: "a")
        await blocked(gate)
        r.player.play([ref(2)], source: "b")
        await r.player.idle()
        #expect(r.engine.loaded == [2] && r.player.source == "b")
        await gate.release(); await r.idle()
        #expect(r.engine.loaded == [2] && !r.engine.everLoaded.contains(1))
        #expect(r.player.current?.trackId == 2)
    }

    @Test func anAheadResolveCancelledByAJumpAndLandingLateDisturbsNothing() async {
        let r = Rig(); let b = Gate(), c = Gate(); r.gates.value = [2: b, 3: c]
        r.player.play(Array(tracks.prefix(3)), source: "s"); await blocked(b)      // 1 is playing, 2 is being asked
        r.player.jump(to: 2); await blocked(c)                                       // 3 is asked at once; 2 is let go of
        await b.release(); await settle(100)
        #expect(r.askedTracks.all.filter { $0 == 3 }.count == 1 && r.player.starting)
        await c.release(); await r.idle()
        #expect(r.engine.loaded.first == 3 && r.askedTracks.all.filter { $0 == 3 }.count == 1)
    }

    @Test func aResolveThatLandsAfterItsItemWasRemovedIsDropped() async {
        let r = Rig(); let gate = Gate(); r.gates.value = [2: gate]
        r.player.play(Array(tracks.prefix(3)), source: "s"); await blocked(gate)
        r.player.remove(at: 1)
        await gate.release(); await r.idle()
        #expect(r.player.queue.map(\.trackId) == [1, 3])
        #expect(!r.engine.everLoaded.contains(2))
        #expect(r.engine.loaded == [1, 3])
    }

    @Test func theQueueEditedWhileTheNextItemResolvesKeepsEveryItemInItsPlace() async {
        let r = Rig(); let gate = Gate(); r.gates.value = [2: gate]
        r.player.play(Array(tracks.prefix(2)), source: "s"); await blocked(gate)
        r.player.insert([ref(9, release: 9)], at: 1)
        await gate.release(); await r.idle()
        #expect(r.player.queue.map(\.trackId) == [1, 9, 2])
        #expect(r.engine.loaded == [1, 9, 2])
        #expect(r.askedTracks.all.filter { $0 == 2 }.count == 1)
    }

    @Test func aSkipPastAnUnresolvedItemWaitsForItAndThenPlaysIt() async {
        let r = Rig(); let gate = Gate(); r.gates.value = [2: gate]
        r.player.play(Array(tracks.prefix(3)), source: "s"); await blocked(gate)
        r.sounding()
        r.player.next()
        #expect(r.player.current?.trackId == 2 && r.engine.loaded.isEmpty)   // the old track does not play on under the new one
        #expect(r.player.starting)
        await gate.release(); await r.idle()
        #expect(r.engine.loaded.first == 2 && r.engine.playRequested)
    }

    @Test func anExpiredNextItemIsAskedAgainBeforeItsTurn() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(2)))
        let old = r.engine.items[1].url
        r.timers.advance(10 * 60 + 1)
        await r.idle()
        #expect(r.engine.loaded == [1, 2] && r.engine.items[1].url != old)
        #expect(r.askedTracks.all.filter { $0 == 2 }.count == 2)
    }

    @Test func nothingIsAskedUntilThePersonPressesPlay() async {
        let r = Rig()
        await r.player.restore()
        #expect(r.asked.count == 0 && r.session.activations == 0)
    }

    // MARK: Moving about the queue

    @Test func nextAndPreviousMoveByTheQueueAndPreviousFirstReturnsToTheStartOfATrackPlayedPastThreeSeconds() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(3)))
        r.sounding()
        r.player.next()
        #expect(r.player.index == 1)
        r.engine.position = 3.5
        r.player.previous()
        #expect(r.player.index == 1 && r.engine.seeks.last == 0)
        r.engine.position = 2.9
        r.player.previous()
        #expect(r.player.index == 0)
        r.player.previous()
        #expect(r.player.index == 0 && r.engine.seeks.last == 0)
    }

    @Test func anItemTheEngineMovedOnToByItselfBecomesTheCurrentOne() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(3)))
        r.sounding()
        r.engine.end()
        #expect(r.player.index == 1)
        await r.idle()
        #expect(r.engine.loaded == [2, 3])
    }

    @Test func theLastTrackEndingStopsTheQueueAndPlayStartsItAgain() async {
        let r = Rig()
        await r.start([ref(1)])
        r.sounding(); r.engine.end()
        #expect(!r.player.wantsToPlay && r.player.index == 0)
        r.sounding()
        r.player.toggle(); await r.idle()
        #expect(r.player.wantsToPlay && r.engine.loaded == [1] && r.engine.playRequested)
    }

    @Test func aTrackThatFinishedWithMoreQueuedButNotLoadedGoesOnToIt() async {
        let r = Rig(); let gate = Gate(); r.gates.value = [2: gate]
        r.player.play(Array(tracks.prefix(2)), source: "s"); await blocked(gate)
        r.sounding(); r.engine.end()
        #expect(r.player.index == 1 && r.player.wantsToPlay && r.player.starting)
        await gate.release(); await r.idle()
        #expect(r.engine.loaded == [2])
    }

    @Test func albumStepFollowsTracksAlbumStep() async {
        let r = Rig()
        let q = [ref(1, release: 1), ref(2, release: 1), ref(3, release: 2), ref(4, release: 2), ref(5, release: 3)]
        await r.start(q)
        r.player.albumStep(1); #expect(r.player.index == 2)
        r.player.albumStep(1); #expect(r.player.index == 4)
        r.player.albumStep(1); #expect(r.player.index == 4)
        r.player.albumStep(-1); #expect(r.player.index == 2)
    }

    @Test func aPressInsideAnAlbumGoesAfterThePlayingItemAndTheListCarriesOn() async {
        let r = Rig()
        await r.start([ref(1, release: 1), ref(2, release: 2)])
        r.player.insertAlbum([ref(7, release: 5), ref(8, release: 5)], source: "Playing from your feed")
        #expect(r.player.queue.map(\.trackId) == [1, 7, 8, 2] && r.player.index == 1)
        r.player.playNext([ref(9, release: 6)])
        #expect(r.player.queue.map(\.trackId) == [1, 7, 9, 8, 2])
        #expect(r.player.queue.first { $0.trackId == 9 }?.queued == true)
    }

    @Test func removingMovingAndAppendingKeepTheCurrentTrackCurrent() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(4)), at: 2)
        r.player.remove(at: 0)
        #expect(r.player.index == 1 && r.player.current?.trackId == 3)
        r.player.move(from: 2, to: 0)
        #expect(r.player.index == 2 && r.player.current?.trackId == 3)
        r.player.append([ref(9, release: 9)])
        #expect(r.player.queue.map(\.trackId) == [4, 2, 3, 9])
        r.player.remove(at: 2)
        #expect(r.player.current?.trackId == 9 && r.player.index == 2)
    }

    // MARK: Pause, play, seek

    @Test func theSessionIsTakenWhenAPlayStartsAndAPauseAndAPlayAreHonoured() async {
        let r = Rig()
        await r.start([ref(1)])
        r.sounding()
        r.player.toggle()
        #expect(!r.player.wantsToPlay && !r.engine.playRequested)
        r.player.toggle()
        #expect(r.player.wantsToPlay && r.engine.playRequested)
    }

    @Test func aSeekMovesTheEngineAndIsNotListening() async {
        let r = Rig()
        await r.start([ref(1)])
        r.sounding()
        r.player.seek(to: 100)
        #expect(r.engine.seeks == [100] && r.player.position() == 100)
        r.timers.advance(2); await r.idle()
        #expect(r.heard.count == 0)                           // two seconds sounded, whatever the position
        r.timers.advance(1); await r.idle()
        #expect(r.heard.all.map { $0.map(\.key).sorted() } == [["a100", "t1"]])
    }

    // MARK: Heard, listens, plays

    @Test func heardAtThreeSecondsOfSoundNotBeforeAndNotWhilePaused() async {
        let r = Rig()
        await r.start([ref(5, release: 3)])
        r.timers.advance(10); await r.idle()
        #expect(r.heard.count == 0)                           // nothing sounds yet
        r.sounding()
        r.timers.advance(2.9); await r.idle()
        #expect(r.heard.count == 0)
        r.engine.sound(false); r.timers.advance(10); r.engine.sound(true); await r.idle()
        #expect(r.heard.count == 0)
        r.timers.advance(0.2); await r.idle()
        #expect(r.heard.all.count == 1 && Set(r.heard.all[0].map(\.key)) == ["t5", "a3"])
        #expect(r.synced.value >= 1)
        r.timers.advance(5); await r.idle()
        #expect(r.heard.count == 1)                           // once
    }

    @Test func aPlayIsLoggedWhenItEndsHowItEndedAndNotWhenItWasNotHeard() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(4)))
        r.sounding(); r.timers.advance(2)
        r.player.next(); await r.idle(); r.sounding()
        #expect(r.listens.count == 0)                         // two seconds: not heard
        r.timers.advance(5)
        r.engine.end(); await r.idle()
        let row = r.listens.all.first
        #expect(row?.key == "t2" && row?.seconds == 5 && row?.outcome == "ended" && row?.album == "a2" && row?.duration == 180)
        #expect(r.drops.all == [row!.at - 90 * 86_400_000])
        r.timers.advance(4)
        r.player.next(); await r.idle()
        #expect(r.listens.all.last?.outcome == "skipped" && r.listens.all.last?.seconds == 4)
    }

    @Test func aListenCarriesTheOriginOfItsList() async {
        let r = Rig()
        var t = ref(1); t.origin = Origins.forYou
        await r.start([t]); r.sounding(); r.timers.advance(4)
        r.engine.end(); await r.idle()
        #expect(r.listens.all.first?.origin == "local@1")
    }

    /// 037 AC-4: a guest's play is written nowhere; once someone is logged in, or for a fan's own queue through a lapse, it is.
    @Test func aGuestsPlayIsWrittenNowhereUntilSomeoneIsLoggedIn() async {
        func play(guest: Bool, loggedIn: Bool) async -> Rig {
            let r = Rig(); r.loggedIn.value = loggedIn
            var t = ref(1); t.guest = guest
            await r.start([t]); r.sounding(); r.timers.advance(4)
            r.engine.end(); await r.idle()
            return r
        }
        let guest = await play(guest: true, loggedIn: false)
        #expect(guest.heard.count == 0 && guest.listens.count == 0 && guest.drops.count == 0 && guest.synced.value == 0)
        let after = await play(guest: true, loggedIn: true), lapsed = await play(guest: false, loggedIn: false)
        #expect(after.heard.count == 1 && after.listens.count == 1)
        #expect(lapsed.heard.count == 1 && lapsed.listens.count == 1)
    }

    @Test func aPlayCountsOnceTheFirstTimeATrackSounds() async {
        let r = Rig()
        r.playCounts.value = [1: 2]
        await r.start([ref(1)])
        #expect(r.plays.count == 0)                           // asked for, not yet sounding
        r.sounding(); await r.idle()
        r.engine.sound(false); r.engine.sound(true); await r.idle()
        #expect(r.plays.all == [Plays(trackId: 1, count: 3)])
    }

    // MARK: The saved queue

    @Test func theQueueIsSavedOnATransitionAndOnAPauseAsIdsAndWordsOnly() async {
        let r = Rig()
        var a = ref(1); a.lead = true; a.origin = "feed"; a.scene = 4; a.sceneName = "UK bass"; a.albumId = 9; a.queued = true
        await r.start([a, ref(2)], source: "Playing from your feed")
        r.sounding(); await r.idle()
        r.player.next(); await r.idle()
        r.engine.position = 12.5
        r.engine.sound(false); await r.idle()
        let saved = SavedQueue.decode(r.queues.all.last!.state)!
        #expect(saved.source == "Playing from your feed" && saved.index == 1 && saved.positionMs == 12_500 && saved.items.count == 2 && saved.items[0] == a)
        #expect(r.queues.all.allSatisfy { !$0.state.contains("http") })
    }

    @Test func aSavedQueueComesBackPausedAtItsPositionAndNothingIsAskedUntilPlay() async {
        let q = SavedQueue(source: "Playing from your wishlist", items: [ref(1), ref(2)], index: 1, positionMs: 42_000)
        let r = Rig(restoring: QueueRow(state: q.encode()))
        await r.player.restore()
        #expect(r.player.queue.map(\.trackId) == [1, 2] && r.player.index == 1 && r.player.source == "Playing from your wishlist")
        #expect(!r.player.wantsToPlay && r.player.position() == 42 && r.player.progress.seconds == 42)
        #expect(r.asked.count == 0 && r.session.activations == 0)
        r.player.play(); await r.idle()
        #expect(r.engine.items.first?.startAt == 42 && r.engine.loaded.first == 2 && r.session.activations == 1)
    }

    @Test func aRestoreDoesNotReplaceAQueueTheyAlreadyStarted() async {
        let r = Rig(restoring: QueueRow(state: SavedQueue(source: "old", items: [ref(9)], index: 0, positionMs: 0).encode()))
        await r.start([ref(1)])
        await r.player.restore()
        #expect(r.player.queue.map(\.trackId) == [1])
    }

    // MARK: Interruptions, routes, resets

    @Test func aCallPausesAndTheSystemsShouldResumePlaysAgain() async {
        let r = Rig()
        await r.start([ref(1)]); r.sounding()
        r.player.interruption(began: true, shouldResume: false)
        #expect(!r.engine.playRequested && !r.player.wantsToPlay)
        r.player.interruption(began: false, shouldResume: true)
        #expect(r.player.wantsToPlay && r.engine.playRequested)
    }

    @Test func withoutShouldResumeItStaysPaused() async {
        let r = Rig()
        await r.start([ref(1)]); r.sounding()
        r.player.interruption(began: true, shouldResume: false)
        r.player.interruption(began: false, shouldResume: false)
        #expect(!r.player.wantsToPlay && !r.engine.playRequested)
    }

    @Test func anInterruptionDoesNotResumeWhatWasNotPlayingOrWhatThePersonTookOver() async {
        let r = Rig()
        await r.start([ref(1)]); r.sounding()
        r.player.pause()
        r.player.interruption(began: true, shouldResume: false)
        r.player.interruption(began: false, shouldResume: true)
        #expect(!r.player.wantsToPlay)
        r.player.play(); r.player.interruption(began: true, shouldResume: false); r.player.pause()
        r.player.interruption(began: false, shouldResume: true)
        #expect(!r.player.wantsToPlay)
    }

    @Test func unpluggedHeadphonesPauseAndNothingResumesBehindTheirBack() async {
        let r = Rig()
        await r.start([ref(1)]); r.sounding()
        r.player.routeLost()
        #expect(!r.player.wantsToPlay && !r.engine.playRequested)
        r.player.interruption(began: false, shouldResume: true)
        #expect(!r.player.wantsToPlay)
    }

    @Test func aMediaServicesResetRebuildsTheEngineAndCarriesOnFromWhereItWas() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(2))); r.sounding()
        r.engine.position = 61
        let old = r.engine
        r.player.mediaServicesReset(); await r.idle()
        #expect(r.engines == 2 && r.engine !== old)
        #expect(r.engine.items.first?.startAt == 61 && r.engine.playRequested && r.player.wantsToPlay)
        #expect(old.onEvent == nil)
    }

    // MARK: Errors and the note's words

    @Test func aFailureIsRetriedOnceAskingFreshThenTheQueueMovesOnWithTheNote() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(3)))
        r.engine.fail([IOFailure()]); await r.idle()
        #expect(r.asked.all.contains("1!") && r.player.index == 0)
        r.engine.fail([IOFailure()]); await r.idle()
        #expect(r.player.index == 1 && r.player.note == "Couldn't play this track")
    }

    @Test func aTrackAtItsPlayLimitIsSkippedAtOnceAndDoesNotCountTowardStopping() async {
        let r = Rig()
        r.failures.value = [1: PlayLimitReached(), 2: PlayLimitReached(), 3: PlayLimitReached(), 4: IOFailure()]
        await r.start(Array(tracks.prefix(6)))
        for _ in 0..<8 { await r.idle() }
        // Three used-up tracks, then one that fails twice: the queue moves on, it does not stop.
        #expect(r.player.index == 4 && r.player.wantsToPlay && r.engine.loaded.first == 5)
        #expect(r.player.note == "Couldn't play this track")
    }

    @Test func threeFailedTracksInARowStopTheQueueWithItsNote() async {
        let r = Rig()
        r.failures.value = Dictionary(uniqueKeysWithValues: (1...8).map { (Int64($0), IOFailure() as Error) })
        await r.start(tracks)
        for _ in 0..<12 { await r.idle() }
        #expect(!r.player.wantsToPlay && r.player.note == "Couldn't play these tracks" && r.player.index == 3)
    }

    @Test func pausedCallsHoldTheTrackSayWhoAndUntilWhenAndStartAgainWhenItEnds() async {
        let r = Rig()
        let until = r.timers.clock.value + 60_000
        r.failures.value = [1: CallsPaused(until: until, why: .own)]
        await r.start([ref(1), ref(2)]); await r.idle()
        #expect(!r.player.wantsToPlay && r.player.index == 0)
        #expect(r.player.note == statusText(.paused(until: until, why: .own), ""))
        r.failures.value = [:]
        r.timers.advance(61); await r.idle()
        #expect(r.player.wantsToPlay && r.player.note == nil && r.engine.loaded.first == 1)
    }

    @Test func aPauseWithNoEndHoldsWithBandcampsWords() async {
        let r = Rig()
        r.failures.value = [1: CallsPaused(until: 0, why: .limit)]
        await r.start([ref(1)]); await r.idle()
        #expect(r.player.note == "Paused by Bandcamp's limit" && !r.player.wantsToPlay)
    }

    @Test func noConnectionWaitsAndPlaysAgainWhenItIsBack() async {
        let r = Rig(); r.online.value = false
        r.failures.value = [1: Offline()]
        await r.start([ref(1), ref(2)]); await r.idle()
        #expect(r.player.note == "No connection. Plays again when it's back" && !r.player.wantsToPlay && r.player.index == 0)
        r.failures.value = [:]; r.online.value = true
        r.player.networkChanged(online: true); await r.idle()
        #expect(r.player.wantsToPlay && r.player.note == nil && r.engine.loaded.first == 1)
    }

    @Test func aSlowConnectionTriesAgainInFifteenSeconds() async {
        let r = Rig()
        r.failures.value = [1: Offline()]
        await r.start([ref(1)]); await r.idle()
        #expect(r.player.note == "The connection is too slow. Trying again shortly" && !r.player.wantsToPlay)
        r.failures.value = [:]
        r.timers.advance(14); await r.idle()
        #expect(!r.player.wantsToPlay)
        r.timers.advance(1.5); await r.idle()
        #expect(r.player.wantsToPlay && r.engine.loaded.first == 1)
    }

    @Test func aStreamThatLosesTheNetworkMidTrackWaitsToo() async {
        let r = Rig(); r.online.value = false
        await r.start([ref(1)]); r.sounding()
        r.engine.fail([IOFailure(), URLError(.networkConnectionLost)]); await r.idle()
        #expect(r.player.note == "No connection. Plays again when it's back" && !r.player.wantsToPlay)
    }

    @Test func aTrackThatWillNotStartSaysSlowAfterFiveSecondsAndNoConnectionWhenOffline() async {
        let r = Rig()
        await r.start([ref(1)])
        r.timers.advance(4.9); #expect(r.player.note == nil)
        r.timers.advance(0.2); #expect(r.player.note == "Slow connection. Loading…")
        r.sounding(); #expect(r.player.note == nil)
        r.engine.sound(false); r.online.value = false
        r.timers.advance(5.1); #expect(r.player.note == "No connection. Still trying…")
    }

    @Test func pressingPlayAfterAFailureAsksAgainAndNoteGoesWithTheNextTrack() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(3)))
        r.engine.fail([IOFailure()]); await r.idle()
        r.engine.fail([IOFailure()]); await r.idle()
        #expect(r.player.note == "Couldn't play this track")
        r.sounding(); r.engine.end(); await r.idle()
        #expect(r.player.note == nil)
    }

    @Test func retryAsksFreshAndStarts() async {
        let r = Rig()
        await r.start([ref(1)])
        r.player.pause()
        r.player.retry(); await r.idle()
        #expect(r.asked.all.last == "1!" && r.player.wantsToPlay && r.engine.playRequested)
    }

    @Test func aNextItemThatFailsIsDroppedAndAskedAgainBeforeItsTurn() async {
        let r = Rig()
        await r.start(Array(tracks.prefix(3)))
        r.engine.onEvent?(.failed(r.engine.items[1].uid, [IOFailure()])); await r.idle()
        #expect(r.player.index == 0 && r.engine.loaded == [1, 2, 3] && r.askedTracks.all.filter { $0 == 2 }.count == 2)
    }

    // MARK: What the screens read

    @Test func progressIsItsOwnObservableAndTheRestDoesNotRedrawWithIt() async {
        let r = Rig()
        await r.start([ref(1)]); r.sounding()
        let redrawn = Box(false)
        withObservationTracking { _ = r.player.index; _ = r.player.playing; _ = r.player.note; _ = r.player.starting } onChange: { redrawn.value = true }
        let moved = Box(false)
        withObservationTracking { _ = r.player.progress.seconds } onChange: { moved.value = true }
        r.engine.position = 7
        r.timers.advance(0.5)
        #expect(moved.value && !redrawn.value && r.player.progress.seconds == 7 && r.player.progress.duration == 180)
    }
}
