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
    func resolver(call: @escaping Call, stream: String? = nil, clock: @escaping @Sendable () -> Int64 = { 0 },
                  keep: @escaping @Sendable (Release) async -> Void = { _ in }, fetched: Log<String>? = nil, gate: Gate? = nil) -> Resolver {
        let url = stream ?? media
        return Resolver(.init(call: call,
            fetch: { call, _, id, _ in fetched?.add("a\(id)"); if let gate { _ = await gate.wait() }; return await call(Request("/api/mobile/24/tralbum_details")).body() },
            parse: { _ in .ok(release(3)) },
            streams: { _ in [5: url] },
            clock: clock, keep: keep))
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

    /// 2026-12-16: Bandpass refuses nothing of its own; when Bandcamp itself refuses the stream (a 4xx), it is an ordinary failed track.
    @Test func aStreamBandcampRefusesIsAnOrdinaryFailure() async {
        let call: Call = { r in r.resolve ? .ok(Reply(id: 0, status: 403, body: "")) : .ok(Reply(id: 0, status: 200, body: "{}")) }
        let e = await thrown(resolver(call: call, stream: "https://bandcamp.com/stream_redirect?a=1"))
        #expect((e as? StreamFailed)?.why == "redirect 403" && !(e is Offline) && !(e is CallsPaused))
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
                               streams: { _ in [5: self.media] }, clock: { 0 }))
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

/// Owned music streams as MP3 V0 (2026-12-17): the owner's collection_items answer, not tralbum_details, which says 128 to everybody.
/// The answers are hand-made, with made-up ids; `ownStreams` stands for BPHost's `Collections.fetchOwn`, which has its own tests.
@Suite nonisolated struct OwnedStreamsTests {
    let track = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "t", artist: "x", artId: 9)
    // Split so the repo's secret scanner does not read a synthetic signed URL as real.
    let v0 = "https://t4.bcbits.com/stream/x/mp3-v0/5?p=0&ts=1&t=" + "abc"
    let low = "https://t4.bcbits.com/stream/x/mp3-128/5?p=0&ts=1&t=" + "abc"
    /// Polls what a test can observe, with a bound, never a fixed wait.
    func polled(_ cond: @Sendable () -> Bool) async -> Bool {
        for _ in 0..<500 { if cond() { return true }; try? await Task.sleep(for: .milliseconds(10)) }
        return cond()
    }
    let purchase = OwnedPurchase(fanId: 42, key: "a3", at: 100, same: 1, cached: true)

    final class Rig: @unchecked Sendable {
        let asked = Log<String>(), kept = Log<String>(), mine = Log<OwnedPurchase>()
        let now = Box<Int64>(0)
        /// While set, the details call waits for it.
        let hold = Box<Gate?>(nil)
        func resolver(_ owner: OwnedPurchase?, answer: Got<OwnStreams>, v0: String, low: String) -> Resolver {
            Resolver(.init(
                call: { [asked] r in asked.add(r.path); return .ok(Reply(id: 0, status: 200, type: "application/json", body: "{}")) },
                fetch: { [asked, hold] call, _, _, _ in asked.add("details"); if let g = hold.value { _ = await g.wait() }; return .ok("{}") },
                parse: { _ in .ok(release(3)) }, streams: { _ in [5: low] }, clock: { [now] in now.value },
                keep: { [kept] in kept.add($0.key) },
                owned: { _ in owner },
                ownStreams: { [asked, mine] _, o in asked.add("own"); mine.add(o); return answer }))
        }
    }
    func answer(_ keys: [Int64: String]? = nil) -> Got<OwnStreams> {
        .ok(OwnStreams(tracks: [ReleaseTrack(id: 5, title: "t", duration: 60, num: 1, streamable: true), ReleaseTrack(id: 6, title: "u", duration: 60, num: 2, streamable: true)],
                       streams: keys ?? [5: v0, 6: v0 + "6"]))
    }

    @Test func anOwnedAlbumPlaysItsV0InOneCallWhenItsReleaseIsCached() async throws {
        let rig = Rig()
        #expect(try await rig.resolver(purchase, answer: answer(), v0: v0, low: low).url(track) == v0)
        #expect(rig.asked.all == ["own"] && rig.kept.count == 0)
    }

    /// The sound does not wait for the album page's details: they are read after, once, and kept.
    @Test func anUncachedReleasesStreamComesBeforeItsDetailsAreRead() async throws {
        let rig = Rig(); let gate = Gate(); rig.hold.value = gate
        var p = purchase; p.cached = false
        #expect(try await rig.resolver(p, answer: answer(), v0: v0, low: low).url(track) == v0)   // the details call is held open and the url is back
        #expect(rig.kept.count == 0)
        await gate.release()
        #expect(await polled { rig.kept.all == ["a3"] })
        #expect(rig.asked.all == ["own", "details"])
    }

    @Test func twoQuickPlaysOfOneReleaseReadItsDetailsOnce() async throws {
        let rig = Rig(); let gate = Gate(); rig.hold.value = gate
        var p = purchase; p.cached = false
        let r = rig.resolver(p, answer: answer(), v0: v0, low: low)
        _ = try await r.url(track); rig.now.value = 600_001; _ = try await r.url(track)   // the hold ran out: the owner is asked again while the first details read is open
        await gate.release()
        #expect(await polled { rig.kept.count >= 1 })
        await settle()
        #expect(rig.asked.all.filter { $0 == "details" }.count == 1)
    }

    @Test func notOwnedIsTodaysCallOnly() async throws {
        let rig = Rig()
        #expect(try await rig.resolver(nil, answer: answer(), v0: v0, low: low).url(track) == low)
        #expect(rig.asked.all == ["details"])
    }

    @Test func aTrackNotInTheAnswerFallsBackTo128() async throws {
        let rig = Rig()
        #expect(try await rig.resolver(purchase, answer: answer([6: v0 + "6"]), v0: v0, low: low).url(track) == low)
        #expect(rig.asked.all == ["own", "details"])
    }

    @Test func aRefusedOrChangedOwnerAnswerFallsBackTo128() async throws {
        for f in [Failure.http(status: 500), .shape, .loggedOut] {
            let rig = Rig()
            #expect(try await rig.resolver(purchase, answer: .fail(f), v0: v0, low: low).url(track) == low)
            #expect(rig.asked.all == ["own", "details"])
        }
    }

    @Test func aTrackOwnedAloneWhileItsAlbumIsNotPlaysItsV0() async throws {
        let rig = Rig()
        let single = TrackRef(bandId: 7, type: "t", tralbumId: 5, trackId: 5, albumId: 3)
        let p = OwnedPurchase(fanId: 42, key: "t5", at: 100, same: 1, cached: true)
        #expect(try await rig.resolver(p, answer: answer(), v0: v0, low: low).url(single) == v0)
        #expect(rig.mine.all == [p] && rig.asked.all == ["own"])
    }

    @Test func offlinePausedAndLimitedAreNotTriedASecondTime() async {
        for f in [Failure.network, .paused(until: 9, why: .own), .rateLimited] {
            let rig = Rig()
            var p = purchase; p.cached = false
            do { _ = try await rig.resolver(p, answer: .fail(f), v0: v0, low: low).url(track); Issue.record("no failure for \(f)") }
            catch { #expect(error is Offline || error is CallsPaused, "\(f): \(error)") }
            #expect(rig.asked.all == ["own"])
        }
    }

    @Test func theOwnersV0IsHeldTenMinutesLikeAnyStream() async throws {
        let rig = Rig()
        let r = rig.resolver(purchase, answer: answer(), v0: v0, low: low)
        _ = try await r.url(track); _ = try await r.url(TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6))
        #expect(rig.asked.all == ["own"])
    }
}

/// 2026-12-17: the owner's mp3-v0 address is a bandcamp.com redirect that answers 404 without the login, so it is asked as the owner,
/// and refused it falls back to the 128 stream, which the release then keeps for its ten minutes.
@Suite nonisolated struct OwnerRedirectTests {
    let track = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5)
    let purchase = OwnedPurchase(fanId: 42, key: "a3", at: 100, same: 1, cached: true)
    // Split so the repo's secret scanner does not read synthetic signed URLs as real.
    let v0 = "https://bandcamp.com/stream_" + "redirect?enc=mp3-v0&track_id=5&t=a"
    let media = "https://t4.bcbits.com/stream/x/mp3-v0/5?p=0&t=" + "abc"
    func low(_ id: Int64) -> String { "https://t4.bcbits.com/stream/x/mp3-128/\(id)?p=0&t=" + "abc" }

    final class Rig: @unchecked Sendable {
        let asked = Log<Request>(), details = Log<String>()
        func resolver(owner: Bool = true, v0: String, low: @escaping @Sendable (Int64) -> String, answer: @escaping @Sendable (Request) -> Got<Reply>) -> Resolver {
            let own = Got<OwnStreams>.ok(OwnStreams(tracks: [5, 6].map { ReleaseTrack(id: $0, title: "t", duration: 60, num: Int($0), streamable: true) }, streams: [5: v0, 6: v0 + "6"]))
            return Resolver(.init(
                call: { [asked] r in asked.add(r); return r.resolve ? answer(r) : .ok(Reply(id: 0, status: 200, type: "application/json", body: "{}")) },
                fetch: { [details] _, _, _, _ in details.add("details"); return .ok("{}") },
                parse: { _ in .ok(release(3, tracks: [5, 6])) }, streams: { _ in [5: low(5), 6: low(6)] }, clock: { 0 },
                owned: { _ in owner ? OwnedPurchase(fanId: 42, key: "a3", at: 100, same: 1, cached: true) : nil }, ownStreams: { _, _ in own }))
        }
    }
    func resolver(_ rig: Rig, v0: String? = nil, answer: @escaping @Sendable (Request) -> Got<Reply>) -> Resolver { rig.resolver(v0: v0 ?? self.v0, low: { self.low($0) }, answer: answer) }

    @Test func theOwnersRedirectIsAskedAsTheOwner() async throws {
        let rig = Rig(); let media = media
        #expect(try await resolver(rig) { _ in .ok(Reply(id: 0, status: 200, body: media)) }.url(track) == media)
        #expect(rig.asked.all.last?.resolve == true && rig.asked.all.last?.asOwner == true && rig.details.count == 0)
    }

    @Test func aRefusedRedirectPlaysThe128StreamAndTheReleaseStaysOnIt() async throws {
        let rig = Rig()
        let r = resolver(rig) { _ in .ok(Reply(id: 0, status: 404, type: "text/plain")) }
        #expect(try await r.url(track) == low(5))
        #expect(rig.details.count == 1)
        #expect(try await r.url(TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6)) == low(6))     // held: no second V0 try, no second details read
        #expect(rig.asked.all.filter(\.resolve).count == 1 && rig.details.count == 1)
    }

    @Test func aTargetOffTheMediaHostFallsBackToo() async throws {
        let rig = Rig()
        #expect(try await resolver(rig) { _ in .ok(Reply(id: 0, status: 200, body: "https://example.org/x.mp3")) }.url(track) == low(5))
    }

    @Test func limitChallengePauseAndOfflineKeepTheirBehaviourWithNoFallback() async {
        for f in [Failure.rateLimited, .paused(until: 9, why: .own), .network, .challenge] {
            let rig = Rig()
            do { _ = try await resolver(rig) { _ in .fail(f) }.url(track); Issue.record("no failure for \(f)") }
            catch { #expect(error is CallsPaused || error is Offline || error is StreamFailed, "\(f): \(error)") }
            #expect(rig.details.count == 0, "\(f)")
        }
    }

    @Test func the128RedirectIsStillAskedWithoutTheCookie() async throws {
        let rig = Rig(); let media = media
        let r = rig.resolver(owner: false, v0: v0, low: { _ in "https://bandcamp.com/stream_" + "redirect?enc=mp3-128&track_id=5&t=a" }) { _ in .ok(Reply(id: 0, status: 200, body: media)) }
        #expect(try await r.url(track) == media)
        #expect(rig.asked.all.last?.resolve == true && rig.asked.all.last?.asOwner == false)
    }
}
