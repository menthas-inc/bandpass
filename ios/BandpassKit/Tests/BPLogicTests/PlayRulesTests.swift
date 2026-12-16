import Foundation
import Testing
import BPModel
@testable import BPLogic

/// PlayRulesTest.kt: heard at three seconds (the desktop's rule), with its release; the free-play limit as src/worker/player.ts has it.
@Suite struct PlayRulesTests {
    struct IOFailure: Error {}
    let ref = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5)

    @Test func heardAtThreeSecondsNotBefore() {
        #expect(!PlayRules.heard(2_999))
        #expect(PlayRules.heard(3_000))
    }

    @Test func heardMarksTheTrackAndItsRelease() {
        #expect(PlayRules.heardKeys(ref) == ["t5", "a3"])
        var single = ref; single.type = "t"; single.tralbumId = 5
        #expect(PlayRules.heardKeys(single) == ["t5"])
    }

    // S3, 2026-11-03: paused, the queue ran through every track, retrying and skipping each.
    @Test func aFailedTrackIsRetriedOnceThenSkippedButAPauseHoldsTheQueue() {
        #expect(PlayRules.onError([IOFailure()], retried: false) == .retry)
        #expect(PlayRules.onError([IOFailure()], retried: true) == .skip)
        #expect(PlayRules.onError([PlayLimitReached()], retried: false) == .skip)
        #expect(PlayRules.onError([IOFailure(), CallsPaused(until: 0, why: .limit)], retried: false) == .hold)
        // 021, the host-page review: a list whose tracks keep failing stops after three in a row, where each next one would ask Bandcamp again.
        #expect(PlayRules.onError([IOFailure()], retried: true, skipped: 2) == .skip)
        #expect(PlayRules.onError([IOFailure()], retried: true, skipped: 3) == .stop)
        #expect(PlayRules.onError([IOFailure()], retried: false, skipped: 3) == .retry)
        #expect(PlayRules.onError([PlayLimitReached()], retried: false, skipped: 9) == .skip)   // a used-up track asks nothing
    }

    /// The subway, 2026-12-13: with no connection every next track fails the same way, so the queue waits for the network.
    @Test func noConnectionWaitsInsteadOfSkipping() {
        #expect(PlayRules.onError([IOFailure(), Offline()], retried: true, skipped: 3) == .wait)
        #expect(PlayRules.onError([IOFailure(), URLError(.cannotFindHost)], retried: false) == .wait)
        #expect(PlayRules.onError([URLError(.timedOut)], retried: false) == .wait)
        #expect(PlayRules.onError([CallsPaused(until: 0, why: .limit), Offline()], retried: false) == .hold)
        // The audit, 2026-12-14: a drop mid-track (a reset socket, a broken TLS read, the player's own network codes) waits too.
        #expect(PlayRules.onError([IOFailure(), URLError(.networkConnectionLost)], retried: true, skipped: 2) == .wait)
        #expect(PlayRules.onError([URLError(.secureConnectionFailed)], retried: true) == .wait)
        #expect(PlayRules.onError([IOFailure()], retried: true, network: true) == .wait)
        #expect(PlayRules.onError([URLError(.badURL)], retried: false) == .retry)               // not every URLError is the connection
    }

    @Test func theLimitCountsAtStartAndOnlyWhenThereIsOne() {
        #expect(PlayRules.mayPlay(limit: 0, plays: 99))
        #expect(PlayRules.mayPlay(limit: 3, plays: 2))
        #expect(!PlayRules.mayPlay(limit: 3, plays: 3))
    }

    /// 006 AC-30: a play is logged only once it crossed the heard mark, with how it ended; ids and numbers only.
    @Test func aPlayIsLoggedOnceHeard() {
        let ref = TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 5, title: "Song", artist: "Artist")
        #expect(PlayRules.listen(ref, heard: false, seconds: 2, ended: false, at: 9) == nil)
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9) == Listen(key: "t5", at: 9, seconds: 42, outcome: "ended", album: "a100"))
        #expect(PlayRules.listen(ref, heard: true, seconds: 100_000, ended: false, at: 9) == Listen(key: "t5", at: 9, seconds: 86_400, outcome: "skipped", album: "a100"))
        // 021: a play started from a list carries the list's code; every other play has none.
        var fromList = ref; fromList.origin = Origins.forYou
        #expect(PlayRules.listen(fromList, heard: true, seconds: 42, ended: true, at: 9) == Listen(key: "t5", at: 9, seconds: 42, outcome: "ended", origin: "local@1", album: "a100"))
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9)?.origin == nil)
    }

    /// 036 AC-12: the listen row says how the played track was chosen; a track chosen by hand says nothing.
    @Test func aPlayCarriesTheWordOfHowItsTrackWasChosen() {
        var ref = TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 5, how: "taste")
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9)?.how == "taste")
        ref.how = ""
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9)?.how == nil)
    }

    /// The shared contract: a play names its album (the release itself, or a track's album) and the track's length in whole seconds, or nil when not known.
    @Test func aPlayNamesItsAlbumAndTheTracksLength() {
        let ref = TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 5, title: "Song", artist: "Artist")
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9, duration: 215) == Listen(key: "t5", at: 9, seconds: 42, outcome: "ended", album: "a100", duration: 215))
        #expect(PlayRules.listen(TrackRef(bandId: 7, type: "t", tralbumId: 5, trackId: 5, albumId: 80), heard: true, seconds: 42, ended: true, at: 9)?.album == "a80")
        #expect(PlayRules.listen(TrackRef(bandId: 7, type: "t", tralbumId: 5, trackId: 5), heard: true, seconds: 42, ended: true, at: 9)?.album == nil)
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9)?.duration == nil)
        #expect(PlayRules.listen(ref, heard: true, seconds: 42, ended: true, at: 9, duration: 86_401)?.duration == nil)
    }
}
