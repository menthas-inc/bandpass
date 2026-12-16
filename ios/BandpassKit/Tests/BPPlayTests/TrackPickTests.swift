import Foundation
import Testing
import BPModel
import BPLogic
@testable import BPPlay

/// TrackPickTest.kt (spec 036 A6): the track an album plays: the pick if it streams, else the featured, else the first; never a skip for a pick.
/// And what the player does with what was served (the Kotlin's media-item replacement is the queue entry taking the served track here).
@Suite nonisolated struct TrackPickResolverTests {
    func media(_ id: Int64) -> String { "https://t4.bcbits.com/stream/x/mp3-128/\(id)?p=0&ts=1&t=" + "abc" }
    let lead = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6, title: "t", artist: "x", lead: true, how: "featured")
    func pick(_ id: Int64, _ how: String = "fit") -> TrackRef { var r = lead; r.pick = id; r.how = how; return r }

    /// An album of tracks 5 (number 1), 6, 7 (number 3); `off`: tracks that do not stream.
    func resolver(off: Set<Int64> = [], limit: Int = 0, plays: [Int64: Int] = [:]) -> Resolver {
        let tracks = [(5, 1), (6, 2), (7, 3)].map { ReleaseTrack(id: Int64($0.0), title: "track \($0.0)", duration: 60, num: $0.1, streamable: !off.contains(Int64($0.0))) }
        let rel = Release(key: "a3", type: "a", id: 3, albumId: 0, bandId: 7, title: "Album", artist: "Band", label: "", artId: 9, bandImageId: 0, releaseDate: 0, tracks: tracks, featuredTrackId: 6,
                          streamingLimit: limit, price: nil, currency: nil, purchasable: true, preorder: false)
        let ok: Call = { _ in .ok(Reply(id: 0, status: 200, type: "application/json", body: "{}")) }
        let m = media
        return Resolver(.init(call: ok, fetch: { call, _, _, _ in await call(Request("/api/mobile/24/tralbum_details")).body() }, parse: { _ in .ok(rel) },
                              streams: { _ in Dictionary(uniqueKeysWithValues: [5, 6, 7].filter { !off.contains(Int64($0)) }.map { (Int64($0), m(Int64($0))) }) }, plays: { plays[$0] ?? 0 }))
    }
    func thrown(_ r: Resolver, _ ref: TrackRef) async -> Error? { do { _ = try await r.url(ref); return nil } catch { return error } }

    @Test func aPickThatStreamsIsServedAndSaysSo() async throws {
        let r = resolver()
        #expect(try await r.url(pick(7)) == media(7))
        let s = await r.served(pick(7))
        #expect(s?.0 == Picks.Served(id: 7, how: "fit")); #expect(s?.1 == "track 7")
        #expect(await r.served(pick(7)) == nil)                                         // taken once
    }

    /// AC-3: not in the release, or not streamed: the featured track; no pick is a reason to skip.
    @Test func aPickNotInTheReleaseOrNotStreamedPlaysTheFeaturedTrack() async throws {
        let a = resolver()
        #expect(try await a.url(pick(99)) == media(6)); #expect(await a.served(pick(99))?.0 == Picks.Served(id: 6, how: "featured"))
        let b = resolver(off: [7])
        #expect(try await b.url(pick(7, "taste")) == media(6)); #expect(await b.served(pick(7, "taste"))?.1 == "track 6")
    }

    @Test func whenTheFeaturedTrackDoesNotStreamEitherTheFirstThatDoesPlays() async throws {
        let r = resolver(off: [6, 7])
        #expect(try await r.url(pick(7)) == media(5)); #expect(await r.served(pick(7))?.0 == Picks.Served(id: 5, how: "first"))
        #expect(await thrown(resolver(off: [5, 6, 7]), pick(7)) is StreamFailed)         // nothing streams: the release's own failure
    }

    @Test func firstIsTheLowestNumberedTrackThatPlays() async throws {
        #expect(try await resolver().url(pick(TrackRef.first, "first")) == media(5))
        let r = resolver(off: [5])
        #expect(try await r.url(pick(TrackRef.first, "first")) == media(6))
    }

    /// The free-plays check is of the track served: a used-up pick is passed over, not a skip.
    @Test func theFreePlaysCheckReadsTheServedTrack() async throws {
        #expect(try await resolver(limit: 3, plays: [7: 3]).url(pick(7)) == media(6))
        #expect(try await resolver(limit: 3, plays: [6: 3]).url(pick(7)) == media(7))
        #expect(await thrown(resolver(limit: 3, plays: [5: 3, 6: 3, 7: 3]), pick(7)) is PlayLimitReached)
    }

    /// AC-7: a track chosen by hand is never moved: no pick, the release is read as today, nothing is served.
    @Test func aTrackPressedByHandIsNeverMoved() async throws {
        let hand = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 7, title: "t", artist: "x")
        let r = resolver()
        #expect(try await r.url(hand) == media(7)); #expect(await r.served(hand) == nil)
        #expect(await thrown(resolver(off: [7]), hand) is StreamFailed)                  // fails as before, rather than moving to another
    }
}

/// What plays is what the player, the heard mark, the saved queue and the listen row show; the entry opened again is the track served.
@Suite(.timeLimit(.minutes(1))) @MainActor struct TrackPickPlayerTests {
    func lead(_ track: Int64 = 6, release: Int64 = 3) -> TrackRef { var r = ref(track, release: release, title: "The Mirror"); r.lead = true; r.album = ""; r.pick = 7; r.how = "fit"; return r }

    @Test func theServedTrackIsTheOneTheQueueAndTheEngineSay() async {
        let r = Rig(); r.serve.value[6] = (Picks.Served(id: 7, how: "fit"), "Track seven")
        await r.start([lead()])
        let c = r.player.current!
        #expect(c.trackId == 7 && c.title == "Track seven" && c.album == "The Mirror" && c.how == "fit" && c.pick == 0)
        #expect(r.engine.loaded == [7])
        // The saved queue carries the served track, and no stream.
        let saved = SavedQueue.decode(r.queues.all.last!.state)!
        #expect(saved.items[0].trackId == 7 && saved.items[0].how == "fit" && saved.items[0].pick == 0)
    }

    @Test func theHeardMarkAndTheListenRowAreOfTheServedTrack() async {
        let r = Rig(); r.serve.value[6] = (Picks.Served(id: 7, how: "fit"), "Track seven")
        await r.start([lead()]); r.sounding(); r.timers.advance(5); await r.idle()
        #expect(r.heard.all.flatMap { $0 }.map(\.key).sorted() == ["a3", "t7"])
        r.engine.end(); await r.idle()
        #expect(r.listens.all.first?.key == "t7" && r.listens.all.first?.how == "fit")
        #expect(r.plays.all.first?.trackId == 7)
    }

    /// Review 2: the same entry asked again is the track served, not a new choice.
    @Test func theEntryOpenedAgainStaysOnTheTrackServed() async {
        let r = Rig(); r.serve.value[6] = (Picks.Served(id: 7, how: "fit"), "Track seven")
        await r.start([lead()])
        r.engine.fail([IOFailure()]); await r.idle()
        #expect(r.asked.all.contains("7!") && r.player.current?.trackId == 7)
        #expect(r.serve.value[6] != nil && !r.asked.all.contains("6!"))
    }

    /// A hand-made track is untouched by the port, even when something is held for the same id.
    @Test func aTrackChosenByHandIsNotChanged() async {
        let r = Rig(); r.serve.value[1] = (Picks.Served(id: 9, how: "fit"), "Other")
        await r.start([ref(1)])
        #expect(r.player.current?.trackId == 1 && r.player.current?.title == "Song 1")
    }
}
