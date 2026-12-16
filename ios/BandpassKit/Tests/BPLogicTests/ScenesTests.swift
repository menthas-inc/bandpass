import Foundation
import Testing
import BPModel
@testable import BPLogic

/// ScenesTest.kt: spec 032 AC-2 to AC-4 and AC-6: the Radio screen's search, on the phone alone, and what Play on a scene plays.
@Suite struct ScenesTests {
    let index = [
        SceneEntry(id: 1, name: "Detroit house", sentence: "Warm groove from the motor city", aliases: ["deep detroit"], tier: 0, size: 500),
        SceneEntry(id: 2, name: "Groove house, Detroit", sentence: "", aliases: [], tier: 0, size: 100),
        SceneEntry(id: 3, name: "Detroit techno", sentence: "Machine grooves", aliases: [], tier: 0, size: 900),
        SceneEntry(id: 4, name: "Groove Detroit house label", sentence: "", aliases: [], tier: 1, size: 2_000),
        SceneEntry(id: 5, name: "Chicago house", sentence: "The groove of Detroit's neighbour", aliases: [], tier: 0, size: 3_000),
        SceneEntry(id: 6, name: "Ambient", sentence: "", aliases: ["dreamy textures"], tier: 0, size: 50),
    ]
    let mine = [MyScene(id: 3, name: "Detroit techno", count: 40), MyScene(id: 1, name: "Detroit house", count: 12), MyScene(id: 99, name: "Scene 99", count: 3)]
    func ids(_ q: String) -> [Int64] { Scenes.search(index, mine, q).map(\.id) }

    @Test func anEmptyBoxListsTheFansOwnScenesInTheNightsOrderShadedWithTheirCounts() {
        #expect(Scenes.search(index, mine, "") == [SceneHit(id: 3, name: "Detroit techno", sentence: "Machine grooves", mine: true, count: 40),
                                                   SceneHit(id: 1, name: "Detroit house", sentence: "Warm groove from the motor city", mine: true, count: 12),
                                                   SceneHit(id: 99, name: "Scene 99", sentence: "", mine: true, count: 3)])
        #expect(ids("  ,.  ") == [3, 1, 99])                                                  // punctuation alone is no words
    }

    @Test func everyWordStartsAWordOfTheSceneInAnyOrder() {
        #expect(ids("detroit house groove") == [1, 2, 4, 5])
        #expect(ids("detroit house groove") == ids("groo detr hou"))
        #expect(ids("detroit house groove") == ids("DETROIT, House! groove"))
        #expect(ids("detroit techno") == [3])                                               // no other word starts "techno"
        #expect(ids("textures dream") == [6])                                               // a search word, reversed
        #expect(ids("roit") == [])                                                          // the start of a word, not its middle
    }

    @Test func ownFirstThenNameBeforeSentenceThenOrdinaryBeforeOneLabelThenTheLarger() {
        let hits = Scenes.search(index, mine, "house")
        #expect(hits.map(\.id) == [1, 5, 2, 4])
        #expect(hits.map(\.mine) == [true, false, false, false])
        // 5 matches "groove" only through its sentence, so it falls behind the name matches whatever its size.
        #expect(ids("groove") == [3, 1, 2, 4, 5])                                           // both own match, in the night's order
        #expect(ids("scene") == [99])                                                       // an own scene the index does not hold matches on its own name
    }

    @Test func atMostFifty() {
        let many = (0..<80).map { SceneEntry(id: 100 + Int64($0), name: "Ambient \($0)", sentence: "", aliases: [], tier: 0, size: Int64($0)) }
        #expect(Scenes.search(many, [], "ambient").count == 50)
        #expect(Scenes.search(many, [], "ambient").first?.id == 179)
    }

    /// 034: the fan's own are never cut, however many.
    @Test func everyOwnRadioIsListed() { #expect(Scenes.own(index, (0..<80).map { MyScene(id: 200 + Int64($0), name: "Mine \($0)", count: 1) }).count == 80) }

    func row(_ i: Int, band: Int64 = 7) -> RecRow { RecRow(rank: i, albumId: Int64(i), bandId: band, title: "T\(i)", artist: "A", artId: 0, trackId: 1_000 + Int64(i), reason: "", isNew: false) }

    @Test func playIsTheSceneShuffledWithNothingThatCannotPlay() {
        let rows = (1...250).map { row($0) } + [row(999, band: 0)]
        var g = SplitMix64(seed: 1)
        let out = Scenes.playable(rows, random: &g)
        #expect(out.count == 200)
        #expect(out.allSatisfy { $0.key != "a999" })
        #expect(Set(out.map(\.key)).count == out.count)
        #expect(Array(rows.prefix(200)) != out)                                             // shuffled
    }

    /// 2026-12-06: a scene's list sorts its own 200 on the phone: the server's order (most supporters), newest first, or shuffled.
    @Test func aScenesListSortsItsOwnRows() {
        let rows = (1...4).map { row($0) }
        let released: [String: Int64] = ["a1": 10, "a2": 30, "a4": 20]
        #expect(Scenes.order(rows, .supporters, released, 7) == rows)
        #expect(Scenes.order(rows, .newest, released, 7).map(\.key) == ["a2", "a4", "a1", "a3"])   // undated last
        let twenty = (1...20).map { row($0) }
        let shuffled = Scenes.order(twenty, .random, released, 7)
        #expect(Set(shuffled) == Set(twenty)); #expect(shuffled != twenty)
        #expect(shuffled == Scenes.order(twenty, .random, released, 7))                     // one press, one order
    }

    /// The lead review: a scene's best-bought albums are the ones the fan most likely owns, so owned albums play after the rest.
    @Test func ownedAlbumsPlayAfterTheRest() {
        let rows = (1...10).map { row($0) }
        let owned: Set<String> = ["a2", "a5", "a9"]
        var g = SplitMix64(seed: 3)
        let out = Scenes.playable(rows, owned: owned, random: &g)
        #expect(out.count == 10)
        #expect(Set(out.suffix(3).map(\.key)) == owned)
        #expect(out.prefix(7).allSatisfy { !owned.contains($0.key) })
    }

    @Test func eachStateHasItsOwnLine() {
        #expect(Scenes.line(atlas: false, mine: nil, query: "house", hits: 0) == Scenes.notYet)
        #expect(Scenes.line(atlas: nil, mine: nil, query: "", hits: 0) == Scenes.loading)    // asked, not answered yet
        #expect(Scenes.line(atlas: true, mine: nil, query: "", hits: 0) == nil)              // the fan's own not answered yet: no false "none" (UX review)
        #expect(Scenes.line(atlas: true, mine: [], query: "", hits: 0) == Scenes.noneOwn)
        #expect(Scenes.line(atlas: true, mine: [MyScene(id: 1, name: "A", count: 1)], query: "", hits: 1) == nil)
        #expect(Scenes.line(atlas: true, mine: [], query: " dub techn ", hits: 0) == nil)    // nothing matching is the list's placeholder, not this line
        #expect(Scenes.line(atlas: true, mine: [], query: "dub", hits: 3) == nil)
        #expect([Scenes.ownAway, Scenes.loading, Scenes.notYet, Scenes.noneOwn, Scenes.away, Scenes.nothing] == [
            "Your own radios couldn't load", "Finding radios…", "Radios are being built. They arrive after the next night.",
            "Your own radios arrive after the night that reads your purchases.", "Couldn't load radios", "Nothing in this radio to play."])
    }

    @Test func aScenesListStandsLikeAnyList() {
        let list = SceneRadio(id: 2, name: "Leaf", rows: [row(1)])
        #expect(Scenes.standing(nil, failed: false, sentence: "s", drawable: 0) == RecStanding(note: nil, list: false))        // asked: "Loading…"
        #expect(Scenes.standing(nil, failed: true, sentence: "s", drawable: 0) == RecStanding(note: Scenes.away, list: false, retry: true))
        #expect(Scenes.standing(list, failed: true, sentence: "s", drawable: 1) == RecStanding(note: Scenes.away, list: true, retry: true))
        #expect(Scenes.standing(SceneRadio(id: 2, name: "Leaf", rows: []), failed: false, sentence: "s", drawable: 0) == RecStanding(note: Scenes.nothing, list: false))
        #expect(Scenes.standing(list, failed: false, sentence: "Warm and wide", drawable: 1) == RecStanding(note: "Warm and wide", list: true))
        #expect(Scenes.standing(list, failed: false, sentence: "", drawable: 1) == RecStanding(note: nil, list: true))
    }

    /// OnAir.of (BPModel's) over the same index: a catch-all shows no wave, a fan's own radio says so.
    @Test func onAirReadsWhereTheRadioOnThePlayerSits() {
        var idx = index
        idx[0] = SceneEntry(id: 1, name: "Detroit house", sentence: "", aliases: [], tier: 0, size: 5, place: Kinds.place("House", "Deep house"))
        idx[1] = SceneEntry(id: 2, name: "Mixed", sentence: "", aliases: [], tier: 0, size: 5, place: Kinds.place("House", "Lo-fi"), mixed: true)
        let on = OnAir.of(starting: 4, playing: 1, index: idx, mine: [MyScene(id: 1, name: "x", count: 1)])
        #expect(on.place?.sub == "Deep house"); #expect(on.own); #expect(on.starting == 4)
        #expect(on.within(Kinds.all[0], "Deep house")); #expect(!on.within(Kinds.all[1]))
        #expect(OnAir.of(starting: nil, playing: 2, index: idx, mine: []).place == nil)
        #expect(OnAir.of(starting: nil, playing: nil, index: idx, mine: []) == OnAir())
    }
}
