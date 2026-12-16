import BPModel
import Foundation
import Testing
@testable import BPData

/// Spec 027 (AC-10, AC-11): the links to the last twenty Like this requests made on this phone.
struct LikeLinksTests {
    let db = memoryDb()
    let now = Counter(1_000)
    var links: LikeLinks { let now = now; return LikeLinks(db, now: { Int64(now.next()) }) }
    func album(_ id: Int64) -> LikeSeed { .release(type: "a", id: id, albumId: 0, title: "Album \(id)", artist: "Artist") }
    func label(_ releases: [Int64]) -> LikeSeed { .band(Band(id: 9, name: "Warp Records", location: "", imageId: 0, kind: .label, roster: [], releases: releases.map { BandRelease(key: "a\($0)", type: "a", id: $0, title: "R\($0)", artist: "Warp", artId: 0, bandId: 9, releasedAt: $0) })) }
    func listed(_ l: LikeLinks) async -> [String] { await first(l.listed()).map(\.title) }

    @Test func aRecordIsAnAddressAtThePressAndALinkOnceAnAnswerNamedIt() async {
        let links = links
        let id = await links.asked(album(1))
        #expect(id.count == 16 && id.allSatisfy { "0123456789abcdef".contains($0) }, "\(id)")
        #expect(await links.one(id) == LikeLink(id: id, seeds: "a1", kind: "", bandId: 0, title: "", artist: "", at: 1_000))
        #expect(await listed(links) == [])                                  // no words yet: not drawn (the web's rule)
        await links.named(id, title: "Album one", artist: "The Artist", what: "a")
        #expect(await listed(links) == ["Album one"])
        #expect(await links.one(id) == LikeLink(id: id, seeds: "a1", kind: "a", bandId: 0, title: "Album one", artist: "The Artist", at: 1_000))   // and what the server said it answered for
        #expect(await links.asked(album(1)) == id); #expect(await links.one(id)?.kind == "a")                  // asked again: that is kept with the words
        #expect(await links.one("0123456789abcdef") == nil)
    }

    @Test func twentyAreKeptNewestFirstAndASeedAskedAgainMovesUpWithItsIdAndItsWords() async {
        let links = links
        var ids: [String] = []
        for n in 1...22 { let id = await links.asked(album(Int64(n))); await links.named(id, title: "Album \(n)", artist: "Artist"); ids.append(id) }
        #expect(await listed(links) == (3...22).reversed().map { "Album \($0)" })
        #expect(await links.one(ids[0]) == nil); #expect(await links.one(ids[1]) == nil)                 // the oldest two are gone
        #expect(await links.asked(album(5)) == ids[4])                                                    // asked again: the same record
        #expect(await listed(links).first == "Album 5"); #expect(await listed(links).count == 20)        // at the top, still named while the server is asked
        #expect(ids[4] != ids[5])
    }

    @Test func aTrackOfAnAlbumIsItsAlbumsRecordAndASingleIsItsOwn() async {
        let links = links
        let a = await links.asked(.release(type: "a", id: 100, albumId: 0, title: "Colourgrade", artist: "Tirzah"))
        #expect(await links.asked(.release(type: "t", id: 6, albumId: 100, title: "Gravity", artist: "Tirzah")) == a)
        let single = await links.asked(.release(type: "t", id: 6, albumId: 0, title: "Single", artist: "Tirzah"))
        #expect(a != single); #expect(await links.one(single)?.seeds == "t6")
    }

    @Test func anArtistOrALabelIsOneSeedByItsOwnIdAndIsNamedByThePhone() async {
        let links = links
        let id = await links.asked(label([1, 2, 3]))
        #expect(await links.one(id) == LikeLink(id: id, seeds: "a3,a2,a1", kind: "b", bandId: 9, title: "Warp Records", artist: "", at: 1_000))
        await links.named(id, title: "Warp Records", artist: "", what: "a"); #expect(await links.one(id)?.kind == "b")   // an answer names nothing of a set
        #expect(await listed(links) == ["Warp Records"])                                                  // the phone's own lookup names it: the answer has no words for a set
        #expect(await links.asked(label([1, 2, 3, 4])) == id)                                             // a new release since: the same link, asked by what is newest now
        #expect(await links.one(id)?.seeds == "a4,a3,a2,a1"); #expect(await listed(links).count == 1)
    }

    /// A shared or pasted link opens its screen before Bandcamp's search has named the seed. A seed with no record takes that
    /// screen's id; one already listed keeps its own record and id, and the screen moves to it: a record is never dropped
    /// from under a screen further down the back stack (the lead's review, 2026-12-03).
    @Test func aLinksScreenIdIsTakenOnlyByASeedWithNoRecordYet() async {
        let links = links
        #expect(await links.asked(album(1), id: "feedfacefeedface") == "feedfacefeedface")
        let old = await links.asked(album(2)); await links.named(old, title: "Album two", artist: "Artist")
        #expect(await links.asked(album(2), id: "0123456789abcdef") == old)
        #expect(await links.one("0123456789abcdef") == nil)
        #expect(await links.one(old) == LikeLink(id: old, seeds: "a2", kind: "", bandId: 0, title: "Album two", artist: "Artist", at: 1_002))
        #expect(await listed(links).count == 1)
    }

    @Test func aRecordReadsBackAsTheSeedItWasAskedBy() async throws {
        let links = links
        let warp = label([1, 2, 3])
        #expect(LikeLinks.seed(try #require(await links.one(await links.asked(warp)))) == warp)
        let id = await links.asked(.release(type: "t", id: 6, albumId: 100, title: "Gravity", artist: "Tirzah")); await links.named(id, title: "Colourgrade", artist: "Tirzah")
        let back = LikeLinks.seed(try #require(await links.one(id)))
        #expect(back == LikeSeed(title: "Colourgrade", artist: "Tirzah", seeds: [.init("a", 100)])); #expect(back.heading == "Like Colourgrade by Tirzah")
        await links.named(id, title: "Colourgrade", artist: "Tirzah", what: "a")
        #expect(LikeLinks.seed(try #require(await links.one(id))).heading == "Like the album Colourgrade by Tirzah")   // opened again, it is headed as it was answered
        // A row of another shape (only this app writes the table) gives nothing to ask by.
        #expect(LikeLinks.seed(LikeLink(id: "x", seeds: "nonsense,a,7", kind: "a", bandId: 0, title: "T", artist: "", at: 1)).seeds == [])
    }
}
