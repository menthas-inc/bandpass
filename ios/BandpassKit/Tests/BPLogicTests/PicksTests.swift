import Foundation
import Testing
import BPModel
@testable import BPLogic

/// PicksTest.kt and TrackPickTest.kt (spec 036): the rules of the track an album starts on, the choice, and what a list says.
@Suite struct PicksTests {
    let lead = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 6, lead: true)
    /// Tracks 5 (number 1), 6, 7 (number 3); `off`: tracks that do not stream.
    func tracks() -> [ReleaseTrack] { [5, 6, 7].enumerated().map { ReleaseTrack(id: Int64($1), title: "track \($1)", duration: 60, num: $0 + 1, streamable: true) } }
    func streams(_ off: Set<Int64> = []) -> Set<Int64> { Set([5, 6, 7]).subtracting(off) }
    func ids(_ s: [Picks.Served]) -> [Int64] { s.map(\.id) }

    // ---- the order of candidates (AC-3) ----

    @Test func aPickThatStreamsComesFirstThenTheFeaturedThenTheFirst() {
        var r = lead; r.pick = 7; r.how = "fit"
        #expect(Picks.candidates(r, tracks(), streams()) == [.init(id: 7, how: "fit"), .init(id: 6, how: "featured"), .init(id: 5, how: "first")])
    }

    @Test func aPickNotInTheReleaseOrNotStreamedIsPassedOver() {
        var r = lead; r.pick = 99; r.how = "fit"
        #expect(ids(Picks.candidates(r, tracks(), streams())) == [6, 5])
        r.pick = 7
        #expect(ids(Picks.candidates(r, tracks(), streams([7]))) == [6, 5])
        #expect(ids(Picks.candidates(r, tracks(), streams([6, 7]))) == [5])
        #expect(Picks.candidates(r, tracks(), streams([5, 6, 7])).isEmpty)        // nothing streams: the release's own failure, no pick is a skip
    }

    @Test func firstIsTheLowestNumberedTrackThatPlays() {
        var r = lead; r.pick = TrackRef.first; r.how = "first"
        #expect(Picks.candidates(r, tracks(), streams()).first == .init(id: 5, how: "first"))
        #expect(Picks.candidates(r, tracks(), streams([5])).first == .init(id: 6, how: "first"))
        // Numbered out of id order: the number decides, not the id.
        let odd = [ReleaseTrack(id: 5, title: "", duration: 1, num: 3, streamable: true), ReleaseTrack(id: 6, title: "", duration: 1, num: 1, streamable: true)]
        #expect(Picks.candidates(r, odd, [5, 6]).first?.id == 6)
    }

    /// AC-7: a track chosen by hand carries no pick, and is played as it is.
    @Test func aRefWithNoPickIsTodaysPlayAndNothingElse() {
        let hand = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 7)
        #expect(Picks.candidates(hand, tracks(), streams([7])) == [.init(id: 7, how: "")])
    }

    // ---- the start rules per choice ----

    @Test func theStartRulesPerChoice() {
        #expect(Picks.lead(lead, "first", nil) == { var r = lead; r.pick = TrackRef.first; r.how = "first"; return r }())
        #expect(Picks.lead(lead, "featured", ["a3": 7]) == { var r = lead; r.how = "featured"; return r }())
        #expect(Picks.lead(lead, "fit", ["a3": 7]) == { var r = lead; r.pick = 7; r.how = "fit"; return r }())
        #expect(Picks.lead(lead, "close", ["a3": 7]) == { var r = lead; r.pick = 7; r.how = "close"; return r }())
        #expect(Picks.lead(lead, "bought", ["a9": 7]) == { var r = lead; r.how = "featured"; return r }())    // no evidence for this album: featured
        #expect(Picks.lead(lead, "fit", nil) == { var r = lead; r.how = "featured"; return r }())              // no picks held yet: the featured track
    }

    /// AC-7: only the lead of an album takes a start; a track sold on its own and a hand-made ref do not.
    @Test func aTrackChosenByHandOrSoldOnItsOwnIsNeverMoved() {
        let hand = TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: 7)
        #expect(Picks.lead(hand, "fit", ["a3": 7]) == hand)
        var single = lead; single.type = "t"
        #expect(Picks.lead(single, "first", ["a3": 7]) == single)
    }

    // ---- AC-5: the rest of the album plays on from the start ----

    func all(_ ids: [Int64]) -> [TrackRef] { ids.map { TrackRef(bandId: 7, type: "a", tralbumId: 3, trackId: $0, title: "t\($0)") } }
    @Test func anAlbumPlaysOnFromThePickAndNotFromBefore() {
        let a = all([5, 6, 7, 8])
        var fit = lead; fit.pick = 7; fit.how = "fit"
        #expect(Picks.from(a, fit).map(\.trackId) == [7, 8]); #expect(Picks.from(a, fit).map(\.how) == ["fit", ""])
        #expect(Picks.from(a, lead).map(\.trackId) == [6, 7, 8])
        var first = lead; first.pick = TrackRef.first
        #expect(Picks.from(a, first).map(\.trackId) == [5, 6, 7, 8])
        var gone = lead; gone.pick = 99; gone.how = "fit"
        #expect(Picks.from(a, gone).map(\.trackId) == [6, 7, 8])                     // a pick that is not there: the featured
        var nowhere = lead; nowhere.trackId = 99
        #expect(Picks.from(a, nowhere).map(\.trackId) == [5, 6, 7, 8])
    }

    @Test func anArtistsFirstReleaseStartsAtItsFirstTrackUntilTheChoiceIsMade() {
        let a = all([5, 6, 7])
        #expect(Picks.playFrom(a, lead, chosen: false).map(\.trackId) == [5, 6, 7])
        #expect(Picks.playFrom(a, lead, chosen: true).map(\.trackId) == [6, 7])
        var fit = lead; fit.pick = 7; fit.how = "fit"
        #expect(Picks.playFrom(a, fit, chosen: true).map(\.trackId) == [7])
    }

    // ---- what the player and the notification say ----

    @Test func theWordsOfAPlayAndTheLabelOfHowItWasChosen() {
        #expect(Picks.leadLabel("first") == "First track"); #expect(Picks.leadLabel("taste") == "Your taste"); #expect(Picks.leadLabel("fit") == "Best fit")
        #expect(Picks.leadLabel("bought") == "Popular track"); #expect(Picks.leadLabel("close") == "Closest to the radio"); #expect(Picks.leadLabel("featured") == "Featured track")
        #expect(Picks.leadLabel("") == "Featured track")                              // a play from before: as it was
        #expect(TrackRef.pickWords == ["fit", "taste", "bought", "featured", "first", "close"])
        #expect(Set(Start.allCases.map(\.how) + RadioStart.allCases.map(\.how)) == TrackRef.pickWords)
    }

    /// The served track is the one the queue entry names from then on: its title in, the lead's album name kept as the album, once.
    @Test func theTrackTitleGoesInAndTheAlbumsNameStaysAsTheAlbum() {
        var item = lead; item.title = "The Mirror"; item.artist = "Various"; item.pick = 7; item.how = "fit"
        let once = Picks.adopt(item, .init(id: 7, how: "fit"), title: "Track seven")
        #expect(once.title == "Track seven"); #expect(once.album == "The Mirror"); #expect(once.trackId == 7); #expect(once.pick == 0); #expect(once.how == "fit")
        let twice = Picks.adopt(once, .init(id: 5, how: "first"), title: "Track five")
        #expect(twice.title == "Track five"); #expect(twice.album == "The Mirror")          // never a track title as the album
        // A track chosen by hand keeps its own album; no title to put in changes no words.
        var hand = lead; hand.lead = false; hand.title = "t"; hand.album = "Alb"
        #expect(Picks.adopt(hand, .init(id: 5, how: "first"), title: "x").album == "Alb")
        #expect(Picks.adopt(item, .init(id: 5, how: "first"), title: "").title == "The Mirror")
    }

    // ---- the choice ----

    @Test func defaultsAndWhatEachListOffers() {
        #expect(PickList.like.default == .fit); #expect(PickList.forYou.default == .taste)
        #expect(Set([PickList.feed, .owned, .wishlist, .fan, .artist].map(\.default)) == [.featured])
        #expect(PickList.like.offers == [.first, .featured, .taste, .fit])
        #expect(!PickList.forYou.offers.contains(.fit))                                // For you has the best fit once, as Your taste
        #expect([Start.taste, .fit, .first, .featured].map(\.by) == ["taste", "like", nil, nil])
        #expect(RadioStart.allCases.map(\.by) == [nil, "popular", "second"]); #expect(RadioStart.allCases.first == .default)
        #expect(RadioStart.close.label == "Closest to the radio")
        #expect(PickNote.noneYet == "No picks yet. Albums start on their featured track.")
    }

    @Test func notConnectedOffersFirstAndFeaturedOnly() {
        let s = StartUi(list: .like, chosen: .featured, connected: false)
        #expect(s.offered == [.first, .featured])
        #expect(StartUi(list: .like, chosen: .fit, connected: true).offered == [.first, .featured, .taste, .fit])
    }

    // ---- the holder (AC-6) ----

    final class Fake: @unchecked Sendable {
        let lock = NSLock()
        var asked: [(PickAsk, [String])] = []
        var answer: @Sendable (PickAsk, [String]) -> Picked = { _, k in .ok(PickPage(builtAt: 100, picks: Dictionary(uniqueKeysWithValues: k.map { ($0, Int64($0.dropFirst())! * 10) }))) }
        func ask(_ a: PickAsk, _ k: [String]) -> Picked { lock.lock(); asked.append((a, k)); let f = answer; lock.unlock(); return f(a, k) }
        var keys: [[String]] { lock.lock(); defer { lock.unlock() }; return asked.map(\.1) }
    }
    func keys(_ n: Int...) -> [String] { n.map { "a\($0)" } }
    let taste = PickAsk("taste")

    @Test func picksAreAskedOnceAndAPressBeforeThemStartsOnTheFeaturedTrack() async {
        let f = Fake(), book = PickBook { await f.ask($0, $1) }
        #expect(await book.of(taste) == nil)
        #expect(Picks.lead(lead, "taste", await book.of(taste)).how == "featured")      // before the answer: nothing held
        #expect(await book.load(fan: 9, ask: taste, keys: keys(3, 4)) == PickNote())
        #expect(await book.of(taste)?["a3"] == 30)
        var want = lead; want.pick = 30; want.how = "taste"
        #expect(Picks.lead(lead, "taste", await book.of(taste)) == want)
        _ = await book.load(fan: 9, ask: taste, keys: keys(3, 4, 5)); _ = await book.load(fan: 9, ask: taste, keys: keys(3, 4, 5))
        #expect(f.keys == [keys(3, 4), keys(5)])                                       // a key held is not asked again
        // Another ask has its own; another fan starts empty.
        _ = await book.load(fan: 9, ask: PickAsk("like", seeds: ["a1"]), keys: keys(3)); #expect(f.asked.count == 3)
        #expect(await book.of(PickAsk("like", seeds: ["a2"])) == nil)
        _ = await book.load(fan: 10, ask: taste, keys: keys(3)); #expect(await book.of(taste)?.count == 1)
    }

    @Test func noPicksSaysSoAndTheListKeepsTheFeaturedTrack() async {
        let f = Fake(), book = PickBook { await f.ask($0, $1) }
        f.answer = { _, _ in .away }
        #expect(await book.load(fan: 9, ask: taste, keys: keys(1)) == PickNote(PickNote.noneYet))
        #expect(await book.load(fan: nil, ask: taste, keys: keys(1)) == PickNote(PickNote.noneYet))      // not connected: nobody is asked
        #expect(f.asked.count == 1)
        f.answer = { _, _ in .none }; #expect(await book.load(fan: 9, ask: taste, keys: keys(1)) == PickNote(PickNote.noneYet))
        f.answer = { _, _ in .ok(PickPage(builtAt: 100, picks: [:])) }; #expect(await book.load(fan: 9, ask: taste, keys: keys(2)) == PickNote(PickNote.noneYet))   // no album with evidence
        f.answer = { _, _ in .ok(PickPage(builtAt: 100, picks: ["a3": 5])) }; #expect(await book.load(fan: 9, ask: taste, keys: keys(3)) == PickNote())
    }

    /// No fan clears what the last fan's was; a later page that fails keeps the picks held and does not say there are none.
    @Test func noFanClearsTheOldFansPicksAndAFailedLaterPageKeepsWhatIsHeld() async {
        let f = Fake(); f.answer = { _, k in .ok(PickPage(builtAt: 100, picks: Dictionary(uniqueKeysWithValues: k.map { ($0, 5) }))) }
        let book = PickBook { await f.ask($0, $1) }
        _ = await book.load(fan: 9, ask: taste, keys: keys(3)); #expect(await book.of(taste)?["a3"] == 5)
        _ = await book.load(fan: nil, ask: taste, keys: keys(3)); #expect(await book.of(taste) == nil)
        _ = await book.load(fan: 9, ask: taste, keys: keys(3)); #expect(f.asked.count == 2)       // asked again: nothing was kept
        let two = Fake(); two.answer = { _, k in k.count == WireLimits.maxTaste ? .ok(PickPage(builtAt: 100, picks: Dictionary(uniqueKeysWithValues: k.map { ($0, 5) }))) : .away }
        let b2 = PickBook { await two.ask($0, $1) }
        #expect(await b2.load(fan: 9, ask: taste, keys: (1...WireLimits.maxTaste + 1).map { "a\($0)" }) == PickNote())   // the first page held, the second failed: picks in use, no note
        #expect(await b2.of(taste)?["a1"] == 5)
    }

    /// A radio played from its tile waits for its picks at most a second; a later answer still serves the next press.
    @Test func aPressWaitsForPicksAtMostASecondAndALateAnswerStillLands() async {
        let clock = ManualClock(), gate = OpenGate(), f = Fake()
        let slow = PickBook { a, k in await gate.wait(); return f.ask(a, k) }
        let a = PickAsk("popular", radio: 0)
        let waiting = Task { await slow.loadWithin(ms: 1_000, fan: 9, ask: a, keys: keys(3), sleep: { try await clock.sleep($0) }) }
        #expect(await eventually { clock.waiting == 1 })
        clock.advance(by: 1_000)
        #expect(await waiting.value == nil)                                              // started with what there was: nothing
        #expect(await slow.of(a) == nil)
        await gate.open()
        #expect(await eventually { await slow.of(a)?["a3"] == 30 })                       // the next press has it
        #expect(await PickBook { f.ask($0, $1) }.loadWithin(ms: 1_000, fan: 9, ask: a, keys: keys(3), sleep: { try await clock.sleep($0) }) == PickNote())   // in time: the note
    }
}

/// Holds an ask until the test lets it go.
actor OpenGate {
    private var isOpen = false
    private var waiters: [CheckedContinuation<Void, Never>] = []
    func wait() async { if isOpen { return }; await withCheckedContinuation { waiters.append($0) } }
    func open() { isOpen = true; waiters.forEach { $0.resume() }; waiters = [] }
}
