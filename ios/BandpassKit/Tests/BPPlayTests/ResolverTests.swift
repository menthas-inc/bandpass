import Foundation
import Testing
import BPModel
@testable import BPPlay

/// ResolverTest.kt: a bandpass:// item resolves at load time, through the pacer, never stored.
@Suite nonisolated struct ResolverTests {
    let track = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "t", artist: "x", artId: 9)
    // Split so the repo's secret scanner does not read a synthetic signed URL as real.
    let media = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&ts=1&t=" + "abc"
    let redirect = "https://bandcamp.com/stream_redirect" + "?enc=mp3-128&track_id=5&t=a"

    /// The release the page's details call would answer, as the parser and `streams` of BPHost see it.
    func resolver(call: @escaping Call, stream: String? = nil, limit: Int = 0, plays: Int = 0, clock: @escaping @Sendable () -> Int64 = { 0 },
                  keep: @escaping @Sendable (Release) async -> Void = { _ in }, fetched: Log<String>? = nil, gate: Gate? = nil) -> Resolver {
        let url = stream ?? media
        return Resolver(.init(call: call,
            fetch: { call, _, id, _ in fetched?.add("a\(id)"); if let gate { _ = await gate.wait() }; return await call(Request("/api/mobile/24/tralbum_details")).body() },
            parse: { _ in .ok(release(3, limit: limit)) },
            streams: { _ in [5: url] },
            plays: { _ in plays }, clock: clock, keep: keep))
    }
    func ok(_ body: String = "{}") -> Call { { _ in .ok(Reply(id: 0, status: 200, type: "application/json", body: body)) } }
    func thrown(_ r: Resolver, _ ref: TrackRef? = nil) async -> Error? {
        do { _ = try await r.url(ref ?? track); return nil } catch { return error }
    }

    @Test func uriRoundTrips() {
        var bare = track; bare.title = ""; bare.artist = ""; bare.artId = 0
        #expect(TrackRef.parse(track.uri) == bare)
        #expect(TrackRef.parse("https://bandcamp.com/x") == nil)
    }

    @Test func resolvesToTheMediaHost() async throws {
        #expect(try await resolver(call: ok()).url(track) == media)
    }

    @Test func aRedirectIsResolvedInTheEngine() async throws {
        let asked = Log<Request>()
        // The redirect goes through the same paced call as everything else (host-page review, slice A).
        let call: Call = { r in asked.add(r); return .ok(Reply(id: 0, status: 200, type: r.resolve ? "" : "application/json", body: r.resolve ? self.media : "{}")) }
        #expect(try await resolver(call: call, stream: redirect).url(track) == media)
        let last = try #require(asked.all.last)
        #expect(last.resolve && last.path.hasPrefix("/stream_redirect?") && !last.path.contains("null"))
        #expect(last.path == "/stream_redirect?enc=mp3-128&track_id=5&t=a")
    }

    @Test func aFailureIsAnIoError() async {
        let e = await thrown(resolver(call: { _ in .fail(.http(status: 500)) }))
        #expect(e is StreamFailed && !(e is Offline))
    }

    /// The subway, 2026-12-13: no connection is its own failure, so the queue waits for it instead of skipping track after track.
    @Test func noConnectionIsOffline() async {
        #expect(await thrown(resolver(call: { _ in .fail(.network) })) is Offline)
        let redirect = self.redirect
        let call: Call = { r in r.resolve ? .ok(Reply(id: 0, status: 0)) : .ok(Reply(id: 0, status: 200, type: "application/json", body: "{}")) }
        #expect(await thrown(resolver(call: call, stream: redirect)) is Offline)
    }

    /// The release read to play a track is kept, so its album opens with no connection; the queue's next tracks are read as they buffer.
    @Test func theReleaseReadForAStreamIsKept() async throws {
        let kept = Log<String>()
        _ = try await resolver(call: ok(), keep: { kept.add($0.key) }).url(track)
        #expect(kept.all == ["a3"])
    }

    // S3, 2026-11-03: while Bandcamp's limit holds, the next track cannot resolve; that is a pause, not a broken track.
    @Test func aPausedPacerIsAPauseNotABrokenTrack() async throws {
        let paused = try #require(await thrown(resolver(call: { _ in .fail(.paused(until: 9, why: .own)) })) as? CallsPaused)
        #expect(paused.until == 9 && paused.why == .own)          // the player says who paused it, and until when
        #expect(await thrown(resolver(call: { _ in .fail(.rateLimited) })) as? CallsPaused == CallsPaused(until: 0, why: .limit))
    }

    @Test func usedUpFreePlaysRefuse() async throws {
        #expect(await thrown(resolver(call: ok(), limit: 3, plays: 3)) is PlayLimitReached)
        #expect(try await resolver(call: ok(), limit: 3, plays: 2).url(track) == media)
    }

    // PLAY-12, PLAY-15: held ten minutes and no longer, asked again when told, and only the media host is ever handed to the player.
    @Test func aReleaseIsHeldTenMinutesAndAskedAgainWhenOlderOrRefused() async throws {
        let fetched = Log<String>(); let now = Box<Int64>(0)
        let r = resolver(call: ok(), clock: { now.value }, fetched: fetched)
        _ = try await r.url(track); _ = try await r.url(track)
        #expect(fetched.count == 1)
        now.value = 599_999; _ = try await r.url(track)
        #expect(fetched.count == 1)
        now.value = 600_000; _ = try await r.url(track)
        #expect(fetched.count == 2)
        _ = try await r.url(track, fresh: true)
        #expect(fetched.count == 3)
    }

    @Test func askersForOneReleaseShareOneRead() async throws {
        let fetched = Log<String>(); let gate = Gate()
        let r = resolver(call: ok(), fetched: fetched, gate: gate)
        async let a = r.url(track), b = r.url(track), c = r.url(track)
        await settle()
        await gate.release()
        let urls = try await [a, b, c]
        #expect(fetched.count == 1 && Set(urls) == [media])
    }

    @Test func atMostTwentyReleasesAreHeld() async throws {
        let fetched = Log<String>()
        let r = Resolver(.init(call: ok(), fetch: { _, _, id, _ in fetched.add("a\(id)"); return .ok("\(id)") }, parse: { .ok(release(Int64($0)!)) },
                               streams: { _ in [5: self.media] }, plays: { _ in 0 }, clock: { 0 }))
        for id in 1...21 { _ = try await r.url(TrackRef(bandId: 7, type: "a", tralbumId: Int64(id), trackId: 5)) }
        #expect(fetched.count == 21)
        _ = try await r.url(TrackRef(bandId: 7, type: "a", tralbumId: 21, trackId: 5))   // the newest is held
        #expect(fetched.count == 21)
        _ = try await r.url(TrackRef(bandId: 7, type: "a", tralbumId: 1, trackId: 5))    // the oldest went
        #expect(fetched.count == 22)
    }

    @Test func nothingButTheMediaHostIsHandedOn() async {
        let off = "https://example.org/x.mp3", http = "http://t4.bcbits.com/x", fake = "https://evilbcbits.com/x"
        for url in [off, http, fake] {
            let call: Call = { r in r.resolve ? .ok(Reply(id: 0, status: 200, body: url)) : .ok(Reply(id: 0, status: 200, body: "{}")) }
            // A bandcamp.com URL is read through the redirect; what it answers must still be on the media host.
            #expect((await thrown(resolver(call: call, stream: "https://bandcamp.com/stream_redirect?a=1")) as? StreamFailed)?.why == "redirect off the media host")
        }
        #expect((await thrown(resolver(call: ok(), stream: "https://example.org/direct.mp3")) as? StreamFailed)?.why == "redirect off the media host")
    }

    @Test func aTrackThePageDoesNotStreamHasNoStream() async {
        let other = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6)
        #expect(await thrown(resolver(call: ok()), other) is StreamFailed)
    }

    @Test func noFailureNamesAUrl() async {
        let e = await thrown(resolver(call: { _ in .ok(Reply(id: 0, status: 200, body: "{}")) }, stream: "https://bandcamp.com/stream_redirect?x=1"))
        #expect(!String(describing: e).contains("http"))
    }
}
