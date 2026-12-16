import Foundation
import Testing
import BPModel
@testable import BPLogic

/// TracksTest.kt and PlaylistPlayableTest.kt: the person, 2026-11-03: a track's page showed "2" and nothing else; a track on an album opens the album.
@Suite struct TracksTests {
    func track(albumId: Int64) -> Release {
        Release(key: "t5", type: "t", id: 5, albumId: albumId, bandId: 7, title: "Song", artist: "Artist", label: "", artId: 0, bandImageId: 0, releaseDate: 0,
                tracks: [ReleaseTrack(id: 5, title: "Song", duration: 60, num: 2, streamable: true)], featuredTrackId: 5, streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: false)
    }
    static let albumBody = #"{"id":9,"type":"a","title":"The Album","tracks":[{"track_id":4,"title":"One","track_num":1},{"track_id":5,"title":"Song","track_num":2}]}"#

    /// What the adapter's parse gives for the bodies of these cases: the id, type, title and each track's id and streamable flag.
    static func parse(_ body: String) -> Got<Release> {
        decode(body) { v in
            guard let id = v["id"]?.int64, let type = v["type"]?.string else { return nil }
            let tracks = (v["tracks"]?.array ?? []).compactMap { t -> ReleaseTrack? in
                guard let tid = t["track_id"]?.int64 else { return nil }
                return ReleaseTrack(id: tid, title: t["title"]?.string ?? "", duration: 0, num: t["track_num"]?.int ?? 0, streamable: t["is_streamable"]?.bool ?? true)
            }
            return Release(key: "\(type)\(id)", type: type, id: id, albumId: type == "a" ? id : 0, bandId: 7, title: v["title"]?.string ?? "", artist: "", label: "", artId: 0, bandImageId: 0,
                           releaseDate: 0, tracks: tracks, featuredTrackId: tracks.first?.id ?? 0, streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: false)
        }
    }

    final class Cache: @unchecked Sendable {
        let lock = NSLock(); var rows: [String: ReleaseRow] = [:]; var fetched = 0
        func source(now: Int64 = 1_800_000_000_000, body: String = TracksTests.albumBody, fails: Failure? = nil) -> ReleaseSource {
            ReleaseSource(cached: { k in self.lock.withLock { self.rows[k] } }, store: { r in self.lock.withLock { self.rows[r.key] = r } },
                          fetch: { _, _, _ in self.lock.withLock { self.fetched += 1 }; return fails.map { .fail($0) } ?? .ok(body) },
                          parse: TracksTests.parse, pages: { _ in Pages(release: "", tracks: [:]) }, now: { now })
        }
    }

    // A feed queue runs to hundreds of tracks: an add goes next, behind earlier adds, not at the far end (2026-11-04).
    @Test func anAddGoesAfterThePlayingTrackAndAfterEarlierAdds() {
        let plain = TrackRef(bandId: 7, type: "a", tralbumId: 1, trackId: 1)
        var added = plain; added.queued = true
        #expect(Tracks.queueAt([plain], 0) == 1)
        #expect(Tracks.queueAt([plain, plain, plain], 0) == 1)
        #expect(Tracks.queueAt([plain, added, added, plain], 0) == 3)
        #expect(Tracks.queueAt([added, plain, plain], 1) == 2)
    }

    // The person, 2026-11-17: a track pressed in an album goes into the queue, and the list it came from carries on after it.
    func lead(_ album: Int64) -> TrackRef { TrackRef(bandId: 7, type: "a", tralbumId: album, trackId: album * 10, lead: true) }
    func album(_ album: Int64, _ tracks: Int64...) -> [TrackRef] { tracks.map { TrackRef(bandId: 7, type: "a", tralbumId: album, trackId: $0) } }

    @Test func anAlbumPressGoesAfterThePlayingItemAndTheRestOfTheListStays() {
        let feed = [lead(1), lead(2), lead(3)]
        let (q, start) = Tracks.insertAlbum(feed, 1, album(2, 22, 23, 24))
        #expect(q == [lead(1), lead(2)] + album(2, 22, 23, 24) + [lead(3)])
        #expect(start == 2)
    }

    @Test func aSecondPressInTheSameAlbumReplacesTheFirstWithoutDuplicates() {
        let once = Tracks.insertAlbum([lead(1), lead(2), lead(3)], 1, album(2, 22, 23, 24)).0
        let (q, start) = Tracks.insertAlbum(once, 3, album(2, 21, 22, 23, 24))              // playing 23, pressed track 1
        #expect(q == [lead(1), lead(2)] + album(2, 21, 22, 23, 24) + [lead(3)])
        #expect(start == 2)
    }

    @Test func withNothingQueuedTheAlbumIsTheQueue() {
        let (q, start) = Tracks.insertAlbum([], -1, album(2, 22, 23))
        #expect(q == album(2, 22, 23)); #expect(start == 0)
    }

    // The person, 2026-11-03: share what is playing.
    let pages = Pages(release: "https://artist.bandcamp.com/album/the-album", tracks: [5: "https://artist.bandcamp.com/track/song"])

    @Test func aLeadTrackSharesItsAlbumAndAChosenTrackItself() {
        var ref = TrackRef(bandId: 7, type: "a", tralbumId: 9, trackId: 5, title: "Song", artist: "Artist")
        #expect(Tracks.shareText(ref, "The Album", pages) == "Song by Artist\nhttps://artist.bandcamp.com/track/song")
        ref.lead = true
        #expect(Tracks.shareText(ref, "The Album", pages) == "The Album by Artist\nhttps://artist.bandcamp.com/album/the-album")
    }

    @Test func aTrackWithNoLinkOfItsOwnFallsBackAndNoLinkAtAllSharesNothing() {
        let ref = TrackRef(bandId: 7, type: "a", tralbumId: 9, trackId: 6, title: "Other", artist: "Artist")
        #expect(Tracks.shareText(ref, "The Album", pages) == "Other by Artist\nhttps://artist.bandcamp.com/album/the-album")
        #expect(Tracks.shareText(ref, "The Album", Pages(release: "", tracks: [:])) == nil)
    }

    @Test func aTrackOnAnAlbumOpensTheWholeAlbum() async {
        let whole = await Tracks.wholeOf(Cache().source(), track(albumId: 9), bandId: 7)
        #expect(whole.title == "The Album")
        #expect(whole.tracks.map(\.id) == [4, 5])
    }

    @Test func aSingleTrackAndAnAlbumStayAsTheyAre() async {
        let src = Cache().source()
        let single = track(albumId: 0)
        #expect(await Tracks.wholeOf(src, single, bandId: 7) == single)
        var already = single; already.type = "a"; already.id = 9; already.albumId = 9
        #expect(await Tracks.wholeOf(src, already, bandId: 7) == already)
    }

    @Test func anAlbumThatCannotBeReadLeavesTheTrack() async {
        let t = track(albumId: 9)
        #expect(await Tracks.wholeOf(Cache().source(fails: .network), t, bandId: 7) == t)
    }

    /// The audit, 2026-12-14: a read that fails says why, so a press can say "No connection" rather than "Couldn't play this".
    @Test func aFailedReadSaysWhy() async {
        #expect(await Tracks.read(Cache().source(fails: .network), "a", 3, 7) == .fail(.network))
        #expect(await Tracks.share(Cache().source(fails: .network), TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 5, title: "Song", artist: "Artist")) == .fail(.network))
    }

    // The person, 2026-11-19: a preorder read weeks ago kept its tracks greyed on the cover's back after they came out.
    @Test func aHeldReleaseWithUnplayableTracksIsReadAgainAfterADay() async throws {
        let held = Release(key: "a3", type: "a", id: 3, albumId: 3, bandId: 7, title: "Out now", artist: "Artist", label: "", artId: 0, bandImageId: 0, releaseDate: 0,
                           tracks: [ReleaseTrack(id: 1, title: "One", duration: 60, num: 1, streamable: true), ReleaseTrack(id: 2, title: "Two", duration: 60, num: 2, streamable: false)],
                           featuredTrackId: 1, streamingLimit: 0, price: nil, currency: nil, purchasable: true, preorder: true)
        let cache = Cache(); let now: Int64 = 1_800_000_000_000
        let twoDays = now - 2 * 86_400_000
        let enc = JSONEncoder()
        var other = held; other.key = "a4"; other.id = 4; other.tracks = Array(held.tracks.prefix(1))
        cache.rows["a3"] = ReleaseRow(key: "a3", projection: String(data: try enc.encode(held), encoding: .utf8)!, fetchedAt: twoDays)
        cache.rows["a4"] = ReleaseRow(key: "a4", projection: String(data: try enc.encode(other), encoding: .utf8)!, fetchedAt: twoDays)
        let body = #"{"id":3,"type":"a","tracks":[{"track_id":1,"is_streamable":true},{"track_id":2,"is_streamable":true}]}"#
        let src = cache.source(now: now, body: body)
        #expect(await Tracks.releaseOf(src, "a", 3, 7)?.tracks.map(\.streamable) == [true, true])
        _ = await Tracks.releaseOf(src, "a", 4, 7)                                           // all playable: the held copy stands
        #expect(cache.fetched == 1)
        #expect(cache.rows["a3"]?.fetchedAt == now)
        // Past thirty days even a playable copy is read again.
        let old = ReleaseRow(key: "a4", projection: cache.rows["a4"]!.projection, fetchedAt: now - 31 * 86_400_000)
        cache.rows["a4"] = old
        _ = await Tracks.releaseOf(src, "a", 4, 7)
        #expect(cache.fetched == 2)
    }

    // The person, 2026-11-19: the player's |<< and >>| jump over albums, as ↑ and ↓ step the run on the web.
    @Test func anAlbumStepJumpsToTheNextReleaseOrBackToTheStartOfTheLastOne() {
        let q = [
            TrackRef(bandId: 1, type: "a", tralbumId: 10, trackId: 1, lead: true), TrackRef(bandId: 1, type: "a", tralbumId: 10, trackId: 2), TrackRef(bandId: 1, type: "a", tralbumId: 10, trackId: 3), // a feed album, opened
            TrackRef(bandId: 1, type: "t", tralbumId: 20, trackId: 20, albumId: 30), TrackRef(bandId: 1, type: "a", tralbumId: 30, trackId: 31),                                                     // a track from album 30, then album 30 itself
            TrackRef(bandId: 1, type: "t", tralbumId: 40, trackId: 40),                                                                                                                              // a single
        ]
        #expect(Tracks.albumStep(q, 1, 1) == 3)
        #expect(Tracks.albumStep(q, 3, 1) == 5)
        #expect(Tracks.albumStep(q, 5, 1) == nil)
        #expect(Tracks.albumStep(q, 5, -1) == 3)
        #expect(Tracks.albumStep(q, 4, -1) == 0)
        #expect(Tracks.albumStep(q, 2, -1) == nil)
    }

    /// PlaylistPlayableTest.kt: feature spec item 15 "Over time": a track whose release becomes unplayable stays in the playlist, dimmed, and is not queued.
    @Test func aTrackThatIsNoLongerStreamableOrGoneSaysSoAndOneAtItsLimitToo() {
        func pt(_ id: Int64, release: Int64 = 100) -> PlaylistTrack { PlaylistTrack(playlistId: "p", trackId: id, bandId: 7, type: "a", tralbumId: release, title: "Song \(id)", artist: "Artist", album: "Album", artId: 0, position: Int(id), addedAt: 0) }
        let rel = Release(key: "a100", type: "a", id: 100, albumId: 100, bandId: 7, title: "Album", artist: "Artist", label: "", artId: 0, bandImageId: 0, releaseDate: 0,
                          tracks: [(1, true), (2, false), (4, true)].map { ReleaseTrack(id: $0.0, title: "Song \($0.0)", duration: 60, num: 1, streamable: $0.1) },
                          featuredTrackId: 0, streamingLimit: 3, price: nil, currency: nil, purchasable: true, preorder: false)
        let why = Tracks.unplayable([pt(1), pt(2), pt(3), pt(4), pt(5, release: 200)], ["a100": rel], plays: [4: 3])
        #expect(why == [2: "Unavailable", 3: "Unavailable", 4: "Play limit reached"])
    }

    /// refsOf and leadOf (PLAY-25).
    @Test func refsAreTheStreamableTracksAndTheLeadIsTheFeaturedOneElseTheFirst() {
        var rel = track(albumId: 0)
        rel.type = "a"; rel.id = 9; rel.bandId = 0; rel.artId = 4; rel.title = "Album"
        rel.tracks = [ReleaseTrack(id: 1, title: "One", duration: 1, num: 1, streamable: false), ReleaseTrack(id: 2, title: "Two", duration: 1, num: 2, streamable: true), ReleaseTrack(id: 3, title: "Three", duration: 1, num: 3, streamable: true)]
        rel.featuredTrackId = 3
        #expect(Tracks.refsOf(rel, bandId: 7).map(\.trackId) == [2, 3]); #expect(Tracks.refsOf(rel, bandId: 7).allSatisfy { $0.bandId == 7 && $0.album == "Album" && $0.artId == 4 })
        #expect(Tracks.leadOf(rel, bandId: 7)?.trackId == 3); #expect(Tracks.leadOf(rel, bandId: 7)?.lead == true)
        rel.featuredTrackId = 1
        #expect(Tracks.leadOf(rel, bandId: 7)?.trackId == 2)
        rel.tracks = []
        #expect(Tracks.leadOf(rel, bandId: 7) == nil)
    }

    /// The car's feed (AC-31): the phone's range and filters, the order replaced, never reversed, Random new each day.
    @Test func theCarsFeedKeepsThePhonesFiltersAndTakesTheOrder() {
        let now: Int64 = 1_790_000_000_000
        let items = [feedItem("a1", now / 1000 - 100, supporters: 1), feedItem("a2", now / 1000 - 200, supporters: 9), feedItem("a3", now / 1000 - 300, supporters: 5)]
        var phone = Selection(order: .newest, reversed: true, range: .week, notOwned: true, seed: 5)
        let sel = Tracks.carSelection(phone, order: .supporters, now: now)
        #expect(sel.order == .supporters); #expect(!sel.reversed); #expect(sel.notOwned); #expect(sel.seed == now / 86_400_000)
        #expect(Tracks.carSelection(phone, order: nil, now: now) == phone)
        phone.order = .newest
        let got = Tracks.feed(items: items, runs: [], selection: phone, order: .supporters, owned: ["a3"], heard: [], following: [], buyers: [:], releases: [], now: now)
        #expect(got.map(\.key) == ["a2", "a1"])
    }
}
