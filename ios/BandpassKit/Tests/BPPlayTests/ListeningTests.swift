import Foundation
import Testing
@testable import BPPlay

/// The Mac's scrubber wave: what sounds, as a level a band of frequencies.
@Suite struct ListeningTests {
    private func sine(_ hz: Double, _ amp: Float = 0.5, count: Int = Listening.size, rate: Double = 44_100) -> [Float] {
        (0..<count).map { amp * Float(sin(2 * .pi * hz * Double($0) / rate)) }
    }

    @Test func aToneLightsItsOwnBandAndNotTheOthers() {
        let low = Listening.bands(sine(100), count: 8, rate: 44_100), high = Listening.bands(sine(5_000), count: 8, rate: 44_100)
        #expect(low.firstIndex(of: low.max()!)! < high.firstIndex(of: high.max()!)!)
        #expect(low.max()! > 0.5)
        #expect(low.last! < 0.2)
        #expect(high.first! < 0.2)
    }

    @Test func silenceIsFlatAndEveryLevelStaysInRange() {
        #expect(Listening.bands([Float](repeating: 0, count: Listening.size), count: 8, rate: 44_100) == [Float](repeating: 0, count: 8))
        let loud = Listening.bands(sine(440, 1), count: 8, rate: 44_100)
        #expect(loud.allSatisfy { $0 >= 0 && $0 <= 1 })
    }

    @Test func aQuietRingReadsAsSilenceOnceItGoesStale() {
        let l = Listening()
        let s = sine(440)
        s.withUnsafeBufferPointer { l.take($0.baseAddress!, nil, s.count, rate: 44_100, now: 1_000) }
        #expect(l.levels(8, now: 1_100).max()! > 0)
        #expect(l.levels(8, now: 2_000).allSatisfy { $0 == 0 })
    }
}
