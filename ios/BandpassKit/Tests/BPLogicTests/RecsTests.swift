import Foundation
import Testing
import BPModel
@testable import BPLogic

/// RecsTest.kt: spec 021 (AC-2, AC-5, AC-6): what a list of recommendations draws, its three filters and its lines.
@Suite struct RecsTests {
    let rows = [recRow(1), recRow(2, new: true), recRow(3), recRow(4, new: true), recRow(5)]
    func keys(_ v: RecView) -> [String] { v.rows.map(\.row.key) }

    @Test func onlyAnAlbumWithItsTitleBandAndLeadTrackIsDrawnOrCounted() {
        let v = Recs.view([recRow(1), recRow(2, title: ""), recRow(3, band: 0), recRow(4, track: 0)], RecSelection(), RecFacts())
        #expect(keys(v) == ["a101"]); #expect(v.total == 1); #expect(v.drawable == 1)
    }

    @Test func ownedAndWishedAlbumsAreLeftOutWhateverTheFilters() {
        let v = Recs.view(rows, RecSelection(), RecFacts(mine: ["a101", "a102"]))
        #expect(keys(v) == ["a103", "a104", "a105"])
        #expect(v.shown == 3); #expect(v.total == 3); #expect(v.drawable == 5)
        #expect(v.counts == RecCounts(unheard: 3, newToMe: 3, newOnly: 1))                  // each filter alone, over what is left
    }

    @Test func eachFilterAloneAndTogetherAndThePlayingRowStaysUnderUnheardOnly() {
        var facts = RecFacts(heard: ["a101", "a102"], playing: "a102", bands: [3])
        #expect(keys(Recs.view(rows, RecSelection(unheardOnly: true), facts)) == ["a102", "a103", "a104", "a105"])
        #expect(keys(Recs.view(rows, RecSelection(newToMe: true), facts)) == ["a101", "a102", "a104", "a105"])
        #expect(keys(Recs.view(rows, RecSelection(newOnly: true), facts)) == ["a102", "a104"])
        let playingFacts = facts
        facts.playing = nil
        let all = Recs.view(rows, RecSelection(unheardOnly: true, newToMe: true, newOnly: true), facts)
        #expect(keys(all) == ["a104"]); #expect(all.shown == 1); #expect(all.total == 5)
        #expect(all.counts == RecCounts(unheard: 3, newToMe: 4, newOnly: 2))
        #expect(Recs.view(rows, RecSelection(), playingFacts).rows.prefix(3).map(\.heard) == [true, true, false])
        // With no band known as the person's, New to me keeps everything it is given.
        #expect(Recs.view(rows, RecSelection(newToMe: true), RecFacts()).shown == 5)
    }

    /// 025 AC-19: a track sold on its own is heard, hidden and played by its own key, as a track anywhere else is.
    @Test func aTrackRowIsLeftOutHeardHiddenAndPlayedAsATrack() {
        let album = RecRow(rank: 1, albumId: 9, bandId: 7, title: "Album", artist: "A", artId: 55, trackId: 90, reason: "a reason", isNew: false)
        let single = RecRow(rank: 2, albumId: 0, bandId: 8, title: "Single", artist: "B", artId: 56, trackId: 9, reason: "a reason", isNew: false)
        let both = [album, single]
        #expect(keys(Recs.view(both, RecSelection(), RecFacts())) == ["a9", "t9"])
        #expect(keys(Recs.view(both, RecSelection(), RecFacts(mine: ["t9"]))) == ["a9"])
        #expect(Recs.view(both, RecSelection(), RecFacts(heard: ["t9"])).rows.map(\.heard) == [false, true])
        let refs = Recs.refs(both, origin: "local@1")
        #expect(refs[0] == TrackRef(bandId: 7, type: "a", tralbumId: 9, trackId: 90, title: "Album", artist: "A", artId: 55, lead: true, origin: "local@1"))
        #expect(refs[1] == TrackRef(bandId: 8, type: "t", tralbumId: 9, trackId: 9, title: "Single", artist: "B", artId: 56, lead: true, origin: "local@1"))
        #expect(refs.map(\.releaseKey) == ["a9", "t9"])                                       // what the heard mark and the playing row go by
    }

    @Test func theThreeEmptyStatesAreToldApart() {
        #expect(Recs.view([recRow(1, title: "")], RecSelection(), RecFacts()).empty == .noList)
        #expect(Recs.view([recRow(1)], RecSelection(), RecFacts(mine: ["a101"])).empty == .nothingLeft)
        #expect(Recs.view([recRow(1)], RecSelection(newOnly: true), RecFacts()).empty == .filtered)
        #expect(Recs.view([recRow(1)], RecSelection(), RecFacts()).empty == nil)
    }

    @Test func theNoteSaysWhichLineOfTheSpecApplies() {
        let now: Int64 = 1_800_000_000_000, day: Int64 = 86_400_000
        let utc = TimeZone(identifier: "UTC")!
        let state = SyncState(fanId: 9, syncedAt: now, recsTag: "t", recsBuiltAt: now - day, recsTriedAt: now)
        func standing(_ s: SyncState, _ drawable: Int) -> RecStanding { Recs.standing(s, drawable: drawable, now: now, zone: utc) }
        func with(_ edit: (inout SyncState) -> Void) -> SyncState { var s = state; edit(&s); return s }
        #expect(standing(state, 3) == RecStanding(note: nil, list: true))                     // fresh
        let old = standing(with { $0.recsBuiltAt = now - 5 * day }, 3).note!
        #expect(old.wholeMatch(of: /Last built \d{1,2} [A-Z][a-z]{2}/) != nil)
        let kept = standing(with { $0.recsStanding = SyncState.unreachable }, 3)
        #expect(kept.list); #expect(kept.note!.hasSuffix(", the server did not answer")); #expect(!kept.retry)
        #expect(standing(with { $0.recsStanding = SyncState.none; $0.recsTag = "" }, 0) == RecStanding(note: "No list yet.", list: false))
        #expect(standing(state, 0) == RecStanding(note: "No list yet.", list: false))        // a list, and no album of it can be drawn
        #expect(standing(with { $0.recsStanding = SyncState.unreachable; $0.recsTag = "" }, 0) == RecStanding(note: "The server did not answer", list: false, retry: true))
        #expect(standing(SyncState(fanId: 9), 0) == RecStanding(note: nil, list: false, loading: true))   // never asked yet
        #expect(standing(with { $0.error = SyncState.refused }, 3) == RecStanding(note: "Not connected. That token no longer works.", list: true))
        #expect(standing(with { $0.error = SyncState.other }, 3) == RecStanding(note: "This token belongs to another Bandcamp account.", list: false))
        // No connection is the cause, not the server (the audit, 2026-12-14).
        #expect(Recs.standing(with { $0.recsStanding = SyncState.unreachable; $0.recsTag = "" }, drawable: 0, now: now, zone: utc, online: false) == RecStanding(note: "No connection", list: false, retry: true))
    }
}
