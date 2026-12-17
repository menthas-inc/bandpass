import Foundation
import Testing
import BPModel
@testable import BPLogic

/// Spec 039, 4.2 (AC-31 to AC-35): the queue, pure.
@Suite struct DownloadsTests {
    static func queue(_ n: Int, format: String = "flac") -> Downloads {
        var d = Downloads()
        for i in 1...n { do { let r = d.add(key: "a\(i)", format: format, bytes: Int64(i) * 1_000_000); #expect(r) } }
        return d
    }
    static func state(_ d: Downloads, _ id: String) -> DownloadState? { d.lines.first { $0.id == id }?.state }

    @Test func twoAreInFlightAndTheThirdWaitsForOne() {
        var d = Self.queue(3)
        #expect(d.startable() == ["a1/flac", "a2/flac"], "in the order they were added")
        for id in d.startable() { do { let r = d.begin(id); #expect(r) } }
        #expect(d.startable().isEmpty); do { let r = d.begin("a3/flac"); #expect(!r, "a third is never started past two") }
        #expect(Self.state(d, "a3/flac") == .queued)
        d.fetching("a1/flac", bytes: 5); d.unpacking("a1/flac"); d.done("a1/flac", folder: "/m/A/B", leftOut: 0, at: 100)
        #expect(d.startable() == ["a3/flac"])
        d.fail("a2/flac", .network, at: 101)
        #expect(Self.state(d, "a2/flac") == .failed && d.lines[1].failure == .network && d.lines[1].finishedAt == 101)
        do { let r = d.begin("a3/flac"); #expect(r) }; #expect(Self.state(d, "a3/flac") == .preparing)
    }

    @Test func aStateOnlyMovesTheWayTheFileGoes() {
        var d = Self.queue(1)
        d.fetching("a1/flac", bytes: 9); d.unpacking("a1/flac"); d.done("a1/flac", folder: "/x", leftOut: 1, at: 1)
        #expect(Self.state(d, "a1/flac") == .queued, "nothing moves a line that was not started")
        do { let r = d.begin("a1/flac"); #expect(r) }; d.unpacking("a1/flac")
        #expect(Self.state(d, "a1/flac") == .preparing, "nor skips fetching")
        d.fetching("a1/flac", bytes: 42); #expect(d.lines[0].bytes == 42)
        d.unpacking("a1/flac"); d.done("a1/flac", folder: "/m/A/B", leftOut: 2, at: 7)
        #expect(d.lines[0].state == .done && d.lines[0].folder == "/m/A/B" && d.lines[0].leftOut == 2 && d.lines[0].finishedAt == 7)
        d.fail("a1/flac", .network, at: 8)
        #expect(d.lines[0].state == .done, "a finished file is not failed afterwards")
    }

    @Test func stopHoldsALineAndAPressStartsItAgain() {
        var d = Self.queue(3)
        for id in d.startable() { d.begin(id) }
        d.stop("a1/flac")
        #expect(d.lines[0].state == .queued && d.lines[0].held)
        #expect(d.startable() == ["a3/flac"], "a held line waits for a press while the others go on")
        d.stopAll()
        #expect(d.lines.allSatisfy { $0.state == .queued && $0.held }); #expect(d.startable().isEmpty)
        d.retry("a2/flac"); #expect(d.startable() == ["a2/flac"])
    }

    @Test func tryAgainRestartsAFailedLineFromNothing() {
        var d = Self.queue(1)
        d.begin("a1/flac"); d.fail("a1/flac", .notTheFile, at: 5)
        d.retry("a1/flac")
        let l = d.lines[0]
        #expect(l.state == .queued && !l.held && l.failure == nil && l.finishedAt == nil && l.leftOut == 0 && l.folder == nil)
        d.begin("a1/flac"); d.done("a1/flac", folder: "/f", leftOut: 0, at: 9)
        d.retry("a1/flac"); #expect(d.lines[0].state == .done, "Try again is for what failed or was held")
    }

    @Test func aSecondFormatIsAnotherLineAndTheSameOneIsNotQueuedTwice() {
        var d = Self.queue(1)
        do { let r = d.add(key: "a1", format: "flac", bytes: 1); #expect(!r) }; #expect(d.lines.count == 1)
        do { let r = d.add(key: "a1", format: "mp3-v0", bytes: 1); #expect(r) }; #expect(d.lines.count == 2)
        d.begin("a1/flac"); d.done("a1/flac", folder: "/f", leftOut: 0, at: 1)
        do { let r = d.add(key: "a1", format: "flac", bytes: 1); #expect(r, "a finished one may be asked for again") }
        #expect(d.lines.count == 2 && Self.state(d, "a1/flac") == .queued)
    }

    @Test func clearRemovesWhatIsOverAndNeverWhatIsUnderWay() {
        var d = Self.queue(2)
        d.begin("a1/flac"); d.clear("a1/flac"); #expect(d.lines.count == 2)
        d.done("a1/flac", folder: "/f", leftOut: 0, at: 1); d.clear("a1/flac"); #expect(d.lines.map(\.id) == ["a2/flac"])
    }

    @Test func aRestartBringsBackWhatWasNotFinishedWaitingForAPress() {
        var d = Self.queue(5)
        d.stop("a3/flac"); d.retry("a3/flac"); d.stopAll(); d.retry("a3/flac") // only to see that a press undoes a hold
        d.begin("a3/flac"); d.done("a3/flac", folder: "/f", leftOut: 0, at: 4)
        d.fail("a4/flac", .noRoom, at: 3)
        d.retry("a1/flac"); d.retry("a2/flac"); d.retry("a5/flac")
        d.begin("a1/flac"); d.fetching("a1/flac", bytes: 9)
        d.begin("a2/flac"); d.fetching("a2/flac", bytes: 9); d.unpacking("a2/flac")
        let r = d.restored()
        #expect(r.lines.map(\.state) == [.queued, .queued, .done, .failed, .queued])
        #expect(r.lines[0].held && r.lines[1].held && r.lines[4].held && !r.lines[2].held)
        #expect(r.startable().isEmpty, "nothing starts by itself")
        #expect(r.lines[2].folder == "/f" && r.lines[3].failure == .noRoom)
    }

    @Test func logOutTakesTheUnfinishedAndLeavesTheFinished() {
        var d = Self.queue(4)
        d.begin("a1/flac"); d.done("a1/flac", folder: "/f", leftOut: 0, at: 1)
        d.begin("a2/flac"); d.fail("a2/flac", .network, at: 2)
        d.begin("a3/flac")
        #expect(d.afterLogOut().lines.map(\.id) == ["a1/flac"])
    }

    /// AC-35: only what was bought and in which format is kept. The file is read back, after a run, with addresses planted where one could get in.
    @Test func theSavedFileHoldsNoAddressCookieOrSignature() throws {
        let plant = ["https://popplers5.bandcamp.com/download/album?enc=flac&sig=SECRET", "popplers5.bandcamp.com/download", "identity=COOKIE", "sig=SECRET"]
        var d = Self.queue(2)
        for p in plant {
            do { let r = d.add(key: p, format: "flac", bytes: 1); #expect(!r) }; do { let r = d.add(key: "a9", format: p, bytes: 1); #expect(!r) }
        }
        d.begin("a1/flac"); d.fetching("a1/flac", bytes: 10); d.unpacking("a1/flac"); d.done("a1/flac", folder: "/Users/x/Music/Bandpass/Artist/Album", leftOut: 1, at: 5)
        d.begin("a2/flac"); d.fail("a2/flac", .notReady, at: 6)
        let text = String(decoding: d.encoded, as: UTF8.self)
        for p in plant + ["https", "http:", "sig", "cookie", "url"] { #expect(!text.localizedLowercase.contains(p.lowercased()), "\(p)") }
        let lines = try #require(JSONSerialization.jsonObject(with: d.encoded) as? [String: Any])["lines"] as? [[String: Any]]
        let allowed: Set<String> = ["key", "format", "bytes", "state", "folder", "finishedAt", "failure", "leftOut", "held"]
        #expect(lines?.count == 2); #expect(lines?.allSatisfy { Set($0.keys).isSubset(of: allowed) } == true)
        #expect(Downloads.decode(d.encoded) == d)
        #expect(Downloads.decode(Data("not json".utf8)).lines.isEmpty); #expect(Downloads.decode(Data()).lines.isEmpty)
    }

    @Test func aLineOnDiskThatIsNotOursIsDropped() {
        let json = #"{"v":1,"lines":[{"key":"a1","format":"flac","state":"done","held":false,"leftOut":0},{"key":"https://x","format":"flac","state":"queued"},{"key":"a2","format":"mp3-v0","state":"bogus","url":"https://x.bandcamp.com/?sig=1"}]}"#
        let d = Downloads.decode(Data(json.utf8))
        #expect(d.lines.map(\.id) == ["a1/flac", "a2/mp3-v0"]); #expect(d.lines[1].state == .queued, "a state we do not know starts over")
        #expect(!String(decoding: d.encoded, as: UTF8.self).contains("sig"))
    }

    // AC-33: 5 s, then twice the wait each time up to a minute, for ten minutes.
    @Test func theWaitDoublesFromFiveSecondsToAMinuteAndEndsAtTenMinutes() {
        let since: Int64 = 1_000_000
        func ask(_ at: Int64, _ n: Int) -> Downloads.Asking { Downloads.ask(since: since, now: since + at, attempt: n) }
        #expect((0..<7).map { ask(0, $0) } == [5_000, 10_000, 20_000, 40_000, 60_000, 60_000, 60_000].map { .after(ms: $0) })
        var t: Int64 = 0, n = 0, asks = 0
        while case .after(let ms) = ask(t, n) { t += ms; n += 1; asks += 1; #expect(asks < 40) }
        #expect(t == 600_000, "it fails at ten minutes exactly, the last wait cut to fit")
        #expect(ask(600_000, 3) == .failed); #expect(ask(700_000, 0) == .failed)
        #expect(ask(595_000, 12) == .after(ms: 5_000))
    }

    @Test func roomIsCheckedForTheFileAndItsUnpackingWithAMargin() {
        let gb: Int64 = 1_073_741_824
        #expect(Downloads.fits([gb, 2 * gb], free: 7 * gb)); #expect(!Downloads.fits([gb, 2 * gb], free: 6 * gb))
        #expect(Downloads.fits([], free: 0) == false, "not even the margin")
        #expect(Downloads.fits([nil, 5], free: 1 * gb), "an unknown size counts as nothing until its page is read")
        #expect(!Downloads.fits([5], free: 100))
    }

    @Test func aSizeFarFromTheOneGivenIsNotTheFile() {
        let mb: Int64 = 1_048_576
        #expect(Downloads.sizeIsRight(expected: 600 * mb, got: 609 * mb)); #expect(Downloads.sizeIsRight(expected: 600 * mb, got: 400 * mb))
        #expect(!Downloads.sizeIsRight(expected: 600 * mb, got: 40_000)); #expect(!Downloads.sizeIsRight(expected: 600 * mb, got: 5_000 * mb)); #expect(!Downloads.sizeIsRight(expected: 600 * mb, got: 0))
        #expect(Downloads.sizeIsRight(expected: nil, got: 1)); #expect(!Downloads.sizeIsRight(expected: nil, got: 0))
        #expect(Downloads.sizeIsRight(expected: 10 * mb, got: 11 * mb))
    }

    /// AC-30, AC-31: about how big, from the music's length, until Bandcamp says.
    @Test func theSizeIsWorkedOutFromTheLengthAndSaidShort() {
        #expect(Downloads.about(seconds: 2_400, format: "flac") == 255_000_000 && Downloads.about(seconds: 2_400, format: "mp3-320") == 96_000_000)
        #expect(Downloads.about(seconds: 2_400, format: "unknown") == nil && Downloads.about(seconds: 0, format: "flac") == nil)
        #expect(Downloads.size(255_000_000) == "255 MB" && Downloads.size(400_000) == "1 MB" && Downloads.size(1_260_000_000) == "1.3 GB")
        #expect(Downloads.formats.map(\.key).first == "flac" && Downloads.name("mp3-v0") == "MP3 V0" && Downloads.name("new-one") == "new-one")
    }
}
