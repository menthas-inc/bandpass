import Foundation
import MediaPlayer
import Testing
import BPModel
import BPLogic
@testable import BPPlay

final class FakeSink: NowPlayingSink {
    var published: [([String: Any]?, Bool)] = []
    var handlers: RemoteHandlers?
    func publish(_ info: [String: Any]?, playing: Bool) { published.append((info, playing)) }
    func install(_ handlers: RemoteHandlers) { self.handlers = handlers }
    var enabled: [Bool] = []
    func enable(_ on: Bool) { enabled.append(on) }
    var last: [String: Any]? { published.last?.0 }
    var rate: Double? { last?[MPNowPlayingInfoPropertyPlaybackRate] as? Double }
    var elapsed: Double? { last?[MPNowPlayingInfoPropertyElapsedPlaybackTime] as? Double }
}

/// What the lock screen shows: Apple's own player alone, with the cover, the words, the place and the rate kept right.
@Suite(.timeLimit(.minutes(1))) @MainActor struct NowPlayingTests {
    func rig(art: @escaping @Sendable (URL) async -> Data? = { _ in nil }) -> (Rig, FakeSink, NowPlayingCenter) {
        let r = Rig(); let sink = FakeSink()
        return (r, sink, NowPlayingCenter(player: r.player, sink: sink, artwork: art))
    }

    @Test func nothingPlayingPublishesNothing() {
        let (_, sink, c) = rig(); defer { withExtendedLifetime(c) {} }
        #expect(sink.last == nil && sink.handlers != nil)
    }

    /// 039 AC-50: off, the system is told nothing and its controls do nothing; on again, what plays is there at once.
    @Test func turnedOffNothingIsPublishedUntilItIsOnAgain() async {
        let (r, sink, c) = rig()
        await r.start([ref(1), ref(2)])
        #expect(sink.last != nil)
        c.on = false
        #expect(sink.last == nil && sink.published.last?.1 == false && sink.enabled == [false])
        let told = sink.published.count
        r.player.next()
        #expect(sink.published[told...].allSatisfy { $0.0 == nil })
        c.on = true
        #expect(sink.last != nil && sink.enabled == [false, true])
    }

    /// MediaPlayer asks for the picture on its own queue: a main-actor closure there stops the app.
    @Test func theCoverIsReadOffTheMainThread() async {
        let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")
        let (r, sink, c) = rig(art: { _ in png }); defer { withExtendedLifetime(c) {} }
        await r.start([ref(1)])
        #expect(await until { sink.last?[MPMediaItemPropertyArtwork] != nil })
        nonisolated(unsafe) let work = sink.last?[MPMediaItemPropertyArtwork] as? MPMediaItemArtwork
        let drawn = await withCheckedContinuation { k in DispatchQueue.global().async { k.resume(returning: work?.image(at: CGSize(width: 1, height: 1)) != nil) } }
        #expect(drawn)
    }

    @Test func theWordsLengthPlaceAndRateFollowPlayPauseSeekAndStall() async {
        let (r, sink, c) = rig(); defer { withExtendedLifetime(c) {} }
        await r.start([ref(1, title: "Open")])
        #expect(sink.last?[MPMediaItemPropertyTitle] as? String == "Open" && sink.last?[MPMediaItemPropertyArtist] as? String == "Artist")
        #expect(sink.last?[MPMediaItemPropertyAlbumTitle] as? String == "Album 100" && sink.last?[MPMediaItemPropertyPlaybackDuration] as? Double == 180)
        #expect(sink.rate == 0 && sink.elapsed == 0)                // wanted, not yet sounding
        r.engine.position = 10; r.sounding()
        #expect(sink.rate == 1 && sink.elapsed == 10 && sink.published.last?.1 == true)
        r.engine.position = 42; r.player.seek(to: 42)
        #expect(sink.elapsed == 42 && sink.rate == 1)
        r.engine.position = 50; r.engine.sound(false)               // a stall
        #expect(sink.rate == 0 && sink.elapsed == 50)
        r.sounding(); r.engine.position = 60; r.player.pause()
        r.engine.sound(false)
        #expect(sink.rate == 0 && sink.elapsed == 60 && sink.published.last?.1 == false)
    }

    @Test func theCoverComesFromTheGivenLoaderOnceATrackAndOnlyWhenItHasOne() async {
        let asked = Log<String>()
        let (r, sink, c) = rig(art: { asked.add($0.absoluteString); return Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==") }); defer { withExtendedLifetime(c) {} }
        await r.start([ref(1), TrackRef(bandId: 7, type: "a", tralbumId: 100, trackId: 2, title: "No art")])
        await settle()
        #expect(asked.all == ["https://f4.bcbits.com/img/a55_10.jpg"])
        #expect(sink.last?[MPMediaItemPropertyArtwork] != nil)
        r.player.next(); await settle()
        #expect(asked.count == 1 && sink.last?[MPMediaItemPropertyArtwork] == nil)
    }

    @Test func theRemoteCommandsDriveThePlayerAndNothingElseIsOffered() async {
        let (r, sink, c) = rig(); defer { withExtendedLifetime(c) {} }
        await r.start(Array((1...3).map { ref(Int64($0), release: Int64($0)) })); r.sounding()
        let h = sink.handlers!
        h.next(); #expect(r.player.index == 1)
        h.pause(); #expect(!r.player.wantsToPlay)
        h.play(); #expect(r.player.wantsToPlay)
        h.toggle(); #expect(!r.player.wantsToPlay)
        h.seek(30); #expect(r.player.progress.seconds == 30)
        r.engine.position = 1; h.previous(); #expect(r.player.index == 0)
    }

    // The heart and the top three belong to the car's Now Playing, in this order, with these words.
    @Test func theTopThreeFollowTheHeartInOrderAndOnlyThreeShow() async {
        #expect(["Add to Road trip", "In Night"] == [NowPlaying.slotName(NowPlayingSlot(id: "p1", name: "Road trip", holds: false)), NowPlaying.slotName(NowPlayingSlot(id: "p2", name: "Night", holds: true))])
        #expect(NowPlaying.visible((1...4).map { NowPlayingSlot(id: "p\($0)", name: "P\($0)", holds: false) }).count == 3)
    }
}

@Suite(.timeLimit(.minutes(1))) @MainActor struct CarControlsTests {
    final class Feed: @unchecked Sendable {
        var slots: AsyncStream<[NowPlayingSlot]>.Continuation?
        let pressed = Log<String>()
    }
    func make() async -> (Rig, CarControls, Feed, Log<Bool>) {
        let r = Rig(); let feed = Feed(); let sent = Log<Bool>()
        let db = FakeMine()
        let hearts = Hearts(.init(mine: { await db.one($0) }, putMine: { await db.put($0) }, removeMine: { await db.remove($0) }, queueAction: { await db.queue($0) },
                                  fanId: { _ in .ok(1) }, set: { _, _, _, _, _, on in sent.add(on); return .ok(on) }))
        let c = CarControls(player: r.player, hearts: hearts, call: { _ in .fail(.shape) },
                            slots: { _ in let (s, k) = AsyncStream<[NowPlayingSlot]>.makeStream(); feed.slots = k; return s },
                            toggleSlot: { id, ref in feed.pressed.add("\(id):\(ref.trackId)") })
        return (r, c, feed, sent)
    }

    @Test func withNoPlaylistOnlyTheHeartIsThere() async {
        let (r, c, feed, _) = await make()
        await r.start([ref(5)])
        feed.slots?.yield([]); await settle()
        #expect(c.slots.isEmpty && c.heart == .off && !c.heartOn)
    }

    /// 037 AC-3: a guest has no heart and no playlists in the car either.
    @Test func aGuestsTrackHasNoButtons() async {
        let (r, c, feed, sent) = await make()
        r.loggedIn.value = false
        var t = ref(5); t.guest = true
        await r.start([t])
        feed.slots?.yield([NowPlayingSlot(id: "p1", name: "P1", holds: false)]); await settle()
        #expect(!c.hasHeart && c.slots.isEmpty)
        await c.pressHeart()
        #expect(sent.all.isEmpty)
        await r.start([ref(6)]); await settle()
        #expect(c.hasHeart)
    }

    @Test func theHeartFollowsThePlayingTrackAndAPressTogglesIt() async {
        let (r, c, _, sent) = await make()
        await r.start([ref(5), ref(6)])
        await settle()
        await c.pressHeart()
        #expect(sent.all == [true])
        for _ in 0..<200 where !c.heartOn { await settle(5) }
        #expect(c.heartOn)
        r.player.next(); await r.idle()
        for _ in 0..<200 where c.heartOn { await settle(5) }
        #expect(!c.heartOn)                                    // the next track's own heart
    }

    @Test func thePlaylistSlotsShowThreeAndAPressTogglesThatPlaylistForThePlayingTrack() async {
        let (r, c, feed, _) = await make()
        await r.start([ref(5)])
        await settle()
        feed.slots?.yield((1...4).map { NowPlayingSlot(id: "p\($0)", name: "P\($0)", holds: $0 == 2) })
        for _ in 0..<200 where c.slots.isEmpty { await settle(5) }
        #expect(c.slots.map(\.id) == ["p1", "p2", "p3"])
        await c.pressSlot(1)
        await c.pressSlot(7)
        #expect(feed.pressed.all == ["p2:5"])
    }
}
