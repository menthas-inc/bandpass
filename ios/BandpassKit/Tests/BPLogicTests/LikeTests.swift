import Foundation
import Testing
import BPModel
@testable import BPLogic

/// LikeTest.kt: spec 020 slice B (AC-8, AC-9, AC-11, AC-22, AC-24 to AC-26): what is asked by, the thin read, the cut on the phone, and the words.
@Suite struct LikeTests {
    typealias K = LikeSeed.SeedKey
    func item(_ id: Int64, band: Int64? = nil, label: Int64 = 0, k: Int64 = 3, type: String = "a", track: Int64 = 5) -> LikeItem {
        LikeItem(type: type, id: id, title: "Album \(id)", artist: "Artist \(band ?? id)", band: band ?? id, label: label, art: 55, track: track, fans: 10, k: k)
    }
    func page(_ items: [LikeItem], thin: Bool = false, looked: Int64 = 37, version: String = "like@020.1") -> LikePage {
        LikePage(builtAt: 1_700_000_000_000, version: version, known: looked, looked: looked, thin: thin, items: items)
    }
    func seeded(_ p: LikePage, title: String = "", artist: String = "", type: String = "") -> LikePage { var q = p; q.seedTitle = title; q.seedArtist = artist; q.seedType = type; return q }
    let seed = LikeSeed.release(type: "a", id: 100, albumId: 0, title: "Colourgrade", artist: "Tirzah")

    // ---- what is asked by ----
    @Test func aReleaseIsAskedByItsIdAndATrackOfAnAlbumByItsAlbum() {
        #expect(seed.seeds == [K("a", 100)])
        #expect(LikeSeed.release(type: "t", id: 6, albumId: 0, title: "Single", artist: "Tirzah").seeds == [K("t", 6)])
        #expect(LikeSeed.release(type: "t", id: 6, albumId: 100, title: "Gravity", artist: "Tirzah").seeds == [K("a", 100)])
        #expect(seed.heading == "Like Colourgrade by Tirzah")
        #expect(LikeSeed.release(type: "a", id: 100, albumId: 0, title: "Colourgrade", artist: "").heading == "Like Colourgrade")
        #expect(seed.band == 0)
        // A track playing from inside an album: the album is what is asked by, so the album is what the heading names.
        #expect(LikeSeed.release(type: "a", id: 100, albumId: 0, title: "Gravity", artist: "Tirzah", album: "Colourgrade").heading == "Like Colourgrade by Tirzah")
        #expect(LikeSeed.release(type: "t", id: 6, albumId: 100, title: "Gravity", artist: "Tirzah", album: "Colourgrade").heading == "Like Colourgrade by Tirzah")
        #expect(LikeSeed.release(type: "t", id: 6, albumId: 0, title: "Single", artist: "Tirzah", album: "Somewhere").heading == "Like Single by Tirzah")
    }

    /// 027 AC-12: the heading is the answer's own words for what it answered; with none the phone's own stand.
    @Test func theHeadingTakesTheAnswersWordsWhenItHasThem() {
        let track = LikeSeed.release(type: "t", id: 6, albumId: 100, title: "Gravity", artist: "Tirzah")
        #expect(track.named(title: "Colourgrade", artist: "Tirzah").heading == "Like Colourgrade by Tirzah")
        #expect(track.named(title: "Colourgrade", artist: "Tirzah").seeds == track.seeds)    // what is asked by does not move
        #expect(track.named(title: "Colourgrade", artist: "").heading == "Like Colourgrade")
        #expect(track.named(title: "", artist: "Tirzah") == track)
        let warp = LikeSeed.band(Band(id: 9, name: "Warp Records", location: "", imageId: 0, kind: .label, roster: [], releases: [BandRelease(key: "a1", type: "a", id: 1, title: "R", artist: "Warp", artId: 0, bandId: 9, releasedAt: 1)]))
        #expect(warp.named(title: "R", artist: "Warp") == warp)                              // a set's name is the phone's own lookup's
        // The server says what it answered for, and the heading says it as the web's does; when it does not say, the words alone.
        #expect(track.named(title: "Colourgrade", artist: "Tirzah", what: "a").heading == "Like the album Colourgrade by Tirzah")
        #expect(track.named(title: "Single", artist: "Tirzah", what: "t").heading == "Like the track Single by Tirzah")
        #expect(track.named(title: "Colourgrade", artist: "", what: "a").heading == "Like the album Colourgrade")
        #expect(warp.named(title: "R", artist: "Warp", what: "a") == warp)
        // A record opened again before any answer named it has ids and no words.
        #expect(LikeSeed(title: "", artist: "", seeds: [K("a", 100)]).heading == "Like this")
    }

    @Test func theListCarriesTheAnswersWordsForTheSeed() async {
        let a = Asks([.ok(seeded(page([item(1)]), title: "Colourgrade", artist: "Tirzah"))])
        guard case .listed(let got) = await a.run(seed) else { Issue.record("no list"); return }
        #expect(got.title == "Colourgrade" && got.artist == "Tirzah"); #expect(got.what == "")
        #expect(got.page?.items.map(\.key) == ["a1"])                                        // 026: the whole answer comes with the list, for its orders
        let typed = Asks([.ok(seeded(page([item(1)]), title: "Colourgrade", type: "a"))])
        guard case .listed(let t) = await typed.run(seed) else { Issue.record("no list"); return }
        #expect(t.what == "a")
        // A thin seed: the words of the answer whose list is drawn.
        let thin = Asks([.ok(seeded(page([item(1)], thin: true), title: "First")), .ok(seeded(page([item(2)]), title: "Second"))], lists: [100: [7, 8]])
        guard case .listed(let s) = await thin.run(seed) else { Issue.record("no list"); return }
        #expect(s.title == "Second")
    }

    /// 027 AC-11: a screen draws the list in memory only when it is its own; a link's screen whose seed had a record already moves to that record's.
    @Test func aScreenKnowsWhetherTheListInMemoryIsItsOwn() {
        let list = LikeList(heading: seed.heading, seed: seed, id: "x")
        #expect(Like.shown(list, "x") == .mine)
        #expect(Like.shown(list, "y") == .other); #expect(Like.shown(nil, "x") == .other)
        var moved = list; moved.from = "m"
        #expect(Like.shown(moved, "m") == .moved(to: "x")); #expect(Like.shown(moved, "x") == .mine); #expect(Like.shown(moved, "y") == .other)
    }

    // ---- what stands over the list (AC-25, AC-26) ----
    @Test func whatStandsOverTheListFollowsThePress() {
        let utc = TimeZone(identifier: "UTC")!; let day: Int64 = 86_400_000
        let now = Int64(DateComponents(calendar: Calendar(identifier: .gregorian), timeZone: utc, year: 2026, month: 11, day: 19, hour: 12).date!.timeIntervalSince1970 * 1000)
        let row = RecRow(rank: 1, albumId: 1, bandId: 1, title: "Album", artist: "Artist", artId: 0, trackId: 5, reason: "", isNew: false)
        let open = LikeList(heading: seed.heading, seed: seed)
        #expect(Like.standing(open, 0, now, utc) == RecStanding(note: "Finding similar…", list: false))
        var thinList = open; thinList.asking = Like.thin
        #expect(Like.standing(thinList, 0, now, utc) == RecStanding(note: "This one is new to Bandpass. Reading who bought it…", list: false))
        var listed = open; listed.asking = nil; listed.rows = [row]; listed.builtAt = now - day
        #expect(Like.standing(listed, 1, now, utc) == RecStanding(note: nil, list: true))
        var older = listed; older.builtAt = now - 4 * day
        #expect(Like.standing(older, 1, now, utc) == RecStanding(note: "Last built 15 Nov", list: true))
        // The server away: the line with Retry, over that seed's last list when there is one, alone when there is not.
        let away = Like.line(.away)
        var awayList = listed; awayList.line = away; awayList.retry = true
        #expect(Like.standing(awayList, 1, now, utc) == RecStanding(note: away, list: true, retry: true))
        var alone = open; alone.asking = nil; alone.line = away; alone.retry = true
        #expect(Like.standing(alone, 0, now, utc) == RecStanding(note: away, list: false, retry: true))
        var pressed = listed; pressed.asking = Like.asking
        #expect(Like.standing(pressed, 1, now, utc) == RecStanding(note: "Finding similar…", list: true))   // Retry, pressed
        // Every row hidden since the list was drawn.
        #expect(Like.standing(listed, 0, now, utc) == RecStanding(note: "Everything similar is already yours.", list: false))
    }

    @Test func anArtistOrLabelIsAskedByItsTwentyNewestReleasesAndReadsThree() {
        var releases = (1...25).map { BandRelease(key: "a\($0)", type: "a", id: Int64($0), title: "R\($0)", artist: "Warp", artId: 0, bandId: 9, releasedAt: Int64($0) * 100) }
        releases.append(BandRelease(key: "t99", type: "t", id: 99, title: "Newest", artist: "Warp", artId: 0, bandId: 9, releasedAt: 9_000))
        var g = SplitMix64(seed: 1)
        let s = LikeSeed.band(Band(id: 9, name: "Warp Records", location: "", imageId: 0, kind: .label, roster: [], releases: releases.shuffled(using: &g)))
        #expect(s.seeds.count == 20); #expect(Array(s.seeds.prefix(3)) == [K("t", 99), K("a", 25), K("a", 24)])
        #expect(s.readable == Array(s.seeds.prefix(3)))                                      // three buyer lists at most (AC-9)
        #expect(s.heading == "Like Warp Records"); #expect(s.band == 9)
        #expect(seed.readable == [K("a", 100)])
    }

    // ---- the ask and the thin read ----
    final class Asks: @unchecked Sendable {
        let lock = NSLock()
        var answers: [Liked]; let lists: [Int64: [Int64]]; let fails: [Int64: Failure]
        var asked: [([K], [Int64])] = [], read: [K] = [], said: [String] = []
        init(_ answers: [Liked], lists: [Int64: [Int64]] = [:], fails: [Int64: Failure] = [:]) { self.answers = answers; self.lists = lists; self.fails = fails }
        func run(_ seed: LikeSeed, me: Int64? = nil, cut: (@Sendable (LikePage) -> [RecRow])? = nil) async -> LikeOutcome {
            await Like.ask(seed, me: me,
                like: { s, b in self.lock.withLock { self.asked.append((s, b)); return self.answers[min(self.asked.count - 1, self.answers.count - 1)] } },
                buyers: { t, id in self.lock.withLock {
                    self.read.append(K(t, id))
                    if let f = self.fails[id] { return .fail(f) }
                    if let ids = self.lists[id] { return .ok(ids) }
                    return .fail(.network)
                } },
                cut: cut ?? { p in Like.rows(p, seed, []) }, onThin: { self.lock.withLock { self.said.append("thin") } })
        }
    }
    func listedIds(_ o: LikeOutcome) -> [Int64]? { if case .listed(let l) = o { return l.rows.map(\.albumId) } else { return nil } }

    @Test func aSeedTheServerKnowsIsOneAskAndNoBuyerListIsRead() async {
        let a = Asks([.ok(page([item(1), item(2)]))])
        let got = await a.run(seed)
        guard case .listed(let l) = got else { Issue.record("no list"); return }
        #expect(l.rows.map(\.albumId) == [1, 2]); #expect(l.builtAt == 1_700_000_000_000)
        #expect(a.asked.count == 1 && a.asked[0].0 == [K("a", 100)] && a.asked[0].1.isEmpty); #expect(a.read.isEmpty); #expect(a.said.isEmpty)
    }

    @Test func aThinSeedReadsOneBuyerListAndAsksOnceMoreWithItsFirstTwoHundredIds() async {
        let buyers = Array(1...500).map(Int64.init)
        let a = Asks([.ok(page([item(1)], thin: true)), .ok(page([item(2, k: 0)], looked: 0))], lists: [100: buyers])
        let got = await a.run(seed, me: 3)
        #expect(a.read == [K("a", 100)])                                                     // one call, for the id that was sent
        #expect(a.asked.count == 2); #expect(a.said == ["thin"])
        #expect(a.asked[1].1.count == 200); #expect(Array(a.asked[1].1.prefix(4)) == [1, 2, 4, 5])   // Bandcamp's order, never the person's own id
        #expect(listedIds(got) == [2])                                                       // the second answer's list
        if case .listed(let l) = got { #expect(l.rows[0].reason == "Fans who bought it also bought this") }
    }

    @Test func anArtistsThinSeedReadsThreeBuyerListsAndNoMore() async {
        let band = LikeSeed.band(Band(id: 9, name: "Warp", location: "", imageId: 0, kind: .label, roster: [],
                                      releases: (1...25).map { BandRelease(key: "a\($0)", type: "a", id: Int64($0), title: "R\($0)", artist: "Warp", artId: 0, bandId: 9, releasedAt: Int64($0)) }))
        let a = Asks([.ok(page([], thin: true)), .ok(page([item(2)]))], lists: [25: [1, 2], 24: [2, 3]])
        #expect(listedIds(await a.run(band)) != nil)
        #expect(a.read == [K("a", 25), K("a", 24), K("a", 23)])
        #expect(a.asked[1].1 == [1, 2, 3])
    }

    @Test func theFirstAnswerStandsWhenTheSecondHasNoListOrDidNotComeOrTheBuyerListCouldNotBeRead() async {
        let first = Liked.ok(page([item(1)], thin: true))
        for second in [Liked.ok(page([], thin: true)), .tooMany, .away] {
            let a = Asks([first, second], lists: [100: [7, 8]])
            #expect(listedIds(await a.run(seed)) == [1]); #expect(a.asked.count == 2)
        }
        let unread = Asks([first], lists: [:])
        #expect(listedIds(await unread.run(seed)) == [1]); #expect(unread.asked.count == 1)   // nothing to send: no second ask
        let mineOnly = Asks([first], lists: [100: [3]])
        _ = await mineOnly.run(seed, me: 3); #expect(mineOnly.asked.count == 1)
    }

    /// The code review: a seed the archive barely knows, its second ask refused, read as "not enough fans" with no Retry.
    @Test func whenTheFirstAnswerHasNoListTheSecondAsksOwnFailureIsWhatIsSaid() async {
        let empty = Liked.ok(page([], thin: true))
        for (second, why) in [(Liked.tooMany, LikeOutcome.None.tooMany), (.away, .away), (.busy, .busy)] {
            #expect(await Asks([empty, second], lists: [100: [7, 8]]).run(seed) == .none(why))
        }
    }

    /// The UX review: a buyer list Bandcamp would not give is said as that, not as Bandpass's data being short.
    @Test func aBuyerListThatCouldNotBeReadIsSaidWhenNothingElseCame() async {
        let empty = Liked.ok(page([], thin: true))
        #expect(await Asks([empty], fails: [100: .shape]).run(seed) == .unread(.shape))
        #expect(await Asks([empty], fails: [100: .paused(until: 9)]).run(seed) == .unread(.paused(until: 9)))
        // The audit, 2026-12-14: a read lost to the connection is said as that, with Retry, not as "Not enough fans".
        #expect(await Asks([empty], fails: [100: .network]).run(seed) == .unread(.network))
        // A first answer with a list stands over a failed read, as before.
        #expect(listedIds(await Asks([.ok(page([item(1)], thin: true))], fails: [100: .shape]).run(seed)) != nil)
        #expect(Like.buyersChanged == "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated.")
    }

    @Test func eachWayOfHavingNoListIsToldApart() async {
        for (answer, why) in [(Liked.away, LikeOutcome.None.away), (.refused, .refused), (.tooMany, .tooMany), (.noData, .noData), (.busy, .busy)] {
            #expect(await Asks([answer]).run(seed) == .none(why))
        }
        // Under five buyers known after the read: not enough; everything owned: said as that.
        #expect(await Asks([.ok(page([], thin: true))], lists: [100: [1]]).run(seed) == .none(.notEnough))
        #expect(await Asks([.ok(page([item(1)]))]).run(seed, cut: { p in Like.rows(p, seed, ["a1"]) }) == .none(.allYours))
    }

    // ---- the cut (AC-11, AC-8) ----
    @Test func ownedGoesBeforeTheCapsAndARowNeedsItsBandAndItsLeadTrack() {
        let p = page([item(1), item(2), item(3), item(4, band: 0), item(5, track: 0), item(6, type: "t"), item(7)])
        let rows = Like.rows(p, seed, ["a2", "a3"])
        #expect(rows.map(\.albumId) == [1, 7]); #expect(rows.map(\.rank) == [1, 2])
        #expect(rows.allSatisfy { $0.drawable })
        #expect(rows[0] == RecRow(rank: 1, albumId: 1, bandId: 1, title: "Album 1", artist: "Artist 1", artId: 55, trackId: 5, reason: "3 of 37 fans who bought it also bought this", isNew: false))
    }

    /// 026 AC-8: Your taste sorts the whole answer, before the caps and the cut to what is shown.
    @Test func yourTasteSortsTheWholeAnswerBeforeTheCapsAndTheCut() {
        let p = page((1...300).map { item(Int64($0)) })
        let taste = ["a300": 900, "a250": 950, "a1": 10]
        let rows = Like.rows(p, seed, [], taste: taste)
        #expect(rows.prefix(5).map(\.albumId) == [250, 300, 1, 2, 3])                        // two from past the 200 the list's own order would keep
        #expect(rows.count == 200); #expect(rows.map(\.rank) == Array(1...200))
        #expect(Like.rows(p, seed, [], taste: taste, reversed: true).prefix(4).map(\.albumId) == [1, 300, 250, 2])
        #expect(Like.rows(p, seed, []).prefix(3).map(\.albumId) == [1, 2, 3])
        // The caps hold in taste order too: a band at the top of taste still shows three a page.
        let crowd = page((1...40).map { item(Int64($0), band: $0 > 30 ? 9 : Int64($0)) })
        let top = Dictionary(uniqueKeysWithValues: (31...40).map { ("a\($0)", 900) })
        #expect(Like.rows(crowd, seed, [], taste: top).prefix(20).filter { $0.bandId == 9 }.count == 3)
        #expect(Like.rows(crowd, seed, [], taste: top).prefix(3).map(\.albumId) == [31, 32, 33])
    }

    @Test func aLargeCountReadsWithItsSeparatorAsTheWebWritesIt() {   // S6 live pass 2026-11-19: "117 of 1696"
        let rows = Like.rows(page([item(1, k: 1117)], looked: 21696), seed, [])
        #expect(rows[0].reason == "1,117 of 21,696 fans who bought it also bought this")
    }

    @Test func anArtistsOrLabelsOwnReleasesAreLeftOut() {
        let warp = LikeSeed.band(Band(id: 9, name: "Warp", location: "", imageId: 0, kind: .label, roster: [], releases: [BandRelease(key: "a100", type: "a", id: 100, title: "R", artist: "Warp", artId: 0, bandId: 9, releasedAt: 1)]))
        let rows = Like.rows(page([item(1, band: 9), item(2, band: 4, label: 9), item(3, band: 4, label: 8)]), warp, [])
        #expect(rows.map(\.albumId) == [3])
        #expect(Like.rows(page([item(1, band: 9), item(2, band: 4, label: 9), item(3)]), seed, []).count == 3)   // a release seed leaves no band out
    }

    @Test func threeABandAndThreeALabelAPageOfTwentyAndTwoHundredKept() {
        // Thirty by one band first, then others: the first page holds three of the band, the rest wait for later pages.
        let crowd = (1...30).map { item(Int64($0), band: 9) } + (101...400).map { item(Int64($0), band: Int64($0), label: $0 <= 110 ? 8 : 0) }
        let rows = Like.rows(page(crowd), seed, [])
        #expect(rows.count == 200); #expect(rows.map(\.rank) == Array(1...200))
        let firstPage = Array(rows.prefix(20))
        #expect(firstPage.filter { $0.bandId == 9 }.count == 3); #expect(firstPage.filter { $0.bandId == 9 }.map(\.albumId) == [1, 2, 3])
        #expect(firstPage.filter { (101...110).contains($0.albumId) }.count == 3)            // three of the label's ten
        #expect(rows.dropFirst(20).first { $0.bandId == 9 }?.albumId == 4)                   // what a page turned away leads the band's place on the next
        #expect(stride(from: 0, to: rows.count, by: 20).allSatisfy { i in rows[i..<min(i + 20, rows.count)].filter { $0.bandId == 9 }.count <= 3 })
        // A list of one band alone still fills its pages: the caps order a list, they do not empty it.
        #expect(Like.rows(page((1...30).map { item(Int64($0), band: 9) }), seed, []).count == 30)
    }

    // ---- the words (AC-25, AC-26, the States) ----
    @Test func eachStateHasItsOwnSentence() {
        #expect(Like.line(.away) == "The server did not answer.")
        #expect(Like.line(.tooMany) == "Too many requests just now. Try again in a minute.")
        #expect(Like.line(.noData) == "No data yet. The server builds it overnight.")
        #expect(Like.line(.busy) == "A Like this is already running.")                       // the phone has no Find similar
        #expect(Like.line(.notEnough) == "Not enough fans who bought this are in Bandpass's data yet.")
        #expect(Like.line(.allYours) == "Everything similar is already yours.")
        #expect(Like.line(.refused) == "Not connected. That token no longer works.")          // the Sync section's own line
        #expect(Set(LikeOutcome.None.allCases.filter(\.retry)) == [.away, .tooMany, .noData, .busy])
        #expect(Like.line(nil) == nil)
        #expect(Like.line(.away, online: false) == "No connection")
        // Every string of the contract, to the letter.
        #expect([Like.asking, Like.thin, Like.looking, Like.notALink, Like.sharedSoon, Like.notConnected, Like.miss, Like.noReleases, Like.lookupFailed, Like.artistMiss, Like.searchChanged, Like.loggedOut, Like.buyersUnread] == [
            "Finding similar…", "This one is new to Bandpass. Reading who bought it…", "Looking it up…", "Paste a link to an album, a track, an artist or a label.",
            "One shared link every half minute. Share it again in a moment.", "Like this needs the Bandpass server. Connect it under Sync.", "Bandcamp's search did not find that page.",
            "Bandcamp lists no releases for this artist or label. Paste one of their release links.", "Could not look it up. Try again.",
            "Bandcamp's search did not find that artist. Paste one of their release links.", "Bandcamp's search changed; Like this cannot look links up until Bandpass is updated.",
            "Log in to Bandcamp, then share the link again.", "Couldn't read who bought this"])
    }
}
