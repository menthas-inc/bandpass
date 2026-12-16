import Foundation
import Testing
import BPModel
@testable import BPLogic

/// TasteScoresTest.kt: spec 026 slice D (AC-3, AC-11, the States): the scores, held in memory and nowhere else, and what a list says about them.
@Suite struct TasteScoresTests {
    /// A server whose score for a key is its number plus `shift`, for the night `builtAt`.
    final class Fake: @unchecked Sendable {
        let lock = NSLock()
        var builtAt: Int64 = 100, shift = 0
        var unscored: Set<String> = [], answer: Tasted? = nil, failFrom = Int.max, newNightEachAsk = false
        var asked: [[String]] = []
        init(unscored: Set<String> = []) { self.unscored = unscored }
        func ask(_ keys: [String]) -> Tasted {
            lock.lock(); defer { lock.unlock() }
            asked.append(keys)
            if asked.count >= failFrom { return answer! }
            if newNightEachAsk { builtAt += 1; shift += 1 }
            var scores: [String: Int] = [:]
            for k in keys where !unscored.contains(k) { scores[k] = Int(k.dropFirst())! % 900 + shift }
            return .ok(TastePage(builtAt: builtAt, scores: scores))
        }
    }
    func keys(_ n: Int) -> [String] { (0..<n).map { "a\($0 + 1)" } }
    func holder(_ f: Fake) -> TasteScores { TasteScores { f.ask($0) } }

    @Test func fiveThousandKeysAreAskedInThreeRunsAndWhatIsHeldIsNotAskedAgain() async {
        let f = Fake(unscored: ["a5000"]), t = holder(f)
        #expect(await t.load(fan: 9, keys: keys(5_000)) == TasteNote(line: "Sorted by your taste, 4,999 of 5,000 scored", scored: 4_999))
        #expect(f.asked.map(\.count) == [2_000, 2_000, 1_000]); #expect(f.asked[0] == keys(2_000))
        let held = await t.scores
        #expect(held.count == 4_999); #expect(held["a7"] == 7)
        // What is held costs nothing, and neither does a key asked and unscored, nor one of another shape (never sent).
        _ = await t.load(fan: 9, keys: keys(5_000) + ["t7", "junk", "a1"])
        #expect(f.asked.last == ["t7"]); #expect(f.asked.count == 4)
        // The count is of the list at hand (AC-3).
        let g = Fake(unscored: Set((49...60).map { "a\($0)" }))
        #expect(await holder(g).load(fan: 9, keys: keys(60)) == TasteNote(line: "Sorted by your taste, 48 of 60 scored", scored: 48))
    }

    @Test func aNewNightEmptiesTheMapAndStartsAgainSoNoListMixesTwo() async {
        let f = Fake(), t = holder(f)
        _ = await t.load(fan: 9, keys: ["a1", "a2"]); #expect(await t.scores == ["a1": 1, "a2": 2])
        f.builtAt = 200; f.shift = 100
        let note = await t.load(fan: 9, keys: ["a1", "a2", "a3"])
        #expect(await t.scores == ["a1": 101, "a2": 102, "a3": 103])                         // last night's two are gone, and asked for again
        #expect(f.asked == [["a1", "a2"], ["a3"], ["a1", "a2"]])
        #expect(note == TasteNote(line: "Sorted by your taste, 3 of 3 scored", scored: 3))
    }

    @Test func aNightThatKeepsChangingStopsAfterOneRestartWithOneNightsScores() async {
        let f = Fake(); f.newNightEachAsk = true
        let t = holder(f)
        let note = await t.load(fan: 9, keys: keys(4_001))
        #expect(f.asked.count == 3)                                                          // the first run, the one that showed a new night, one more: not a loop
        #expect(note.retry); #expect(note.line == Taste.away(online: true))
        // Every score held is one night's: a key's score less its own number is that night's shift.
        let shifts = Set(await t.scores.map { (k, v) in v - Int(k.dropFirst())! % 900 })
        #expect(shifts.count == 1)
    }

    @Test func anotherFansTokenStartsEmpty() async {
        let f = Fake(), t = holder(f)
        _ = await t.load(fan: 9, keys: ["a1"]); _ = await t.load(fan: 9, keys: ["a1"]); #expect(f.asked.count == 1)
        f.shift = 50; _ = await t.load(fan: 10, keys: ["a2"])
        #expect(await t.scores == ["a2": 52])                                                // nothing of fan 9's
        _ = await t.load(fan: 9, keys: ["a1"]); #expect(f.asked.count == 3)
    }

    @Test func theServerStoppingMidListKeepsWhatLandedAndSaysSoWithTryAgain() async {
        let f = Fake(); f.failFrom = 2; f.answer = .away
        let t = holder(f)
        #expect(await t.load(fan: 9, keys: keys(3_000)) == TasteNote(line: "Your taste: the server did not answer", retry: true, scored: 2_000))
        #expect(await t.scores.count == 2_000)
        f.failFrom = Int.max
        #expect(await t.load(fan: 9, keys: keys(3_000)) == TasteNote(line: "Sorted by your taste, 3,000 of 3,000 scored", scored: 3_000))   // Try again asks for the rest
        #expect(f.asked.last?.count == 1_000)
    }

    @Test func eachStateHasItsSentence() async {
        let f = Fake(unscored: ["a1"]); f.failFrom = 1
        let t = holder(f)
        #expect(await t.load(fan: nil, keys: ["a1"]) == TasteNote(line: "Your taste needs the Bandpass server.")); #expect(f.asked.count == 0)   // not connected: nobody is asked
        f.answer = .refused; #expect(await t.load(fan: 9, keys: ["a1"]) == TasteNote(line: "Your taste needs the Bandpass server."))
        f.answer = Tasted.none; #expect(await t.load(fan: 9, keys: ["a1"]) == TasteNote(line: "Your taste is built overnight. Nothing to sort by yet."))
        f.answer = .tooMany; #expect(await t.load(fan: 9, keys: ["a1"]) == TasteNote(line: "Your taste: the server did not answer", retry: true))
        f.failFrom = Int.max; #expect(await t.load(fan: 9, keys: ["a1"]) == TasteNote(line: "Nothing here has a score yet."))
        #expect(Taste.asking == "Sorting by your taste…")
        // No connection says so, and not that the server is at fault.
        #expect(Taste.away(online: false) == "Your taste: no connection")
    }
}
