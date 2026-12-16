import Foundation
import Testing
@testable import BPTheme

/// The background's moving map (MAP-01 to MAP-09), ported from TideMapTest.kt.
struct TideMapTests {
    @Test func aRoundHillsContoursAreClosedCirclesAtTheirLevel() {
        let step: Float = 5, n = 61, o: Float = -150, r: Float = 40
        let f: [Float] = (0..<(n * n)).map { let x = o + Float($0 % n) * step, y = o + Float($0 / n) * step; return 1 / (1 + (x * x + y * y) / (r * r)) }
        var lines = Lines(), index = Lines()
        contours(f, nx: n, ny: n, ox: o, oy: o, step: step, levels: [0.2, 0.5], indexEvery: 2, lines: &lines, index: &index)
        for (ls, level) in [(index, Float(0.2)), (lines, Float(0.5))] {
            let want = r * (1 / level - 1).squareRoot()
            #expect(ls.count > Int(2 * Float.pi * want / step), "a circle of radius \(want) needs segments, got \(ls.count)")
            var ends: [[Int]: Int] = [:]
            for i in stride(from: 0, to: ls.a.count, by: 2) {
                let x = ls.a[i], y = ls.a[i + 1]
                #expect(abs(hypot(x, y) - want) <= 0.03 * want, "on the level \(level)")
                ends[[Int((x * 1000).rounded()), Int((y * 1000).rounded())], default: 0] += 1
            }
            #expect(ends.values.allSatisfy { $0 == 2 }, "every end is shared by two segments (closed)")
        }
    }

    @Test func aGridTakesItsSizeFromTheWidth() {
        let map = TideMap()
        let g = map.grid(150, 300) // u = 1: step 5, margin 30
        #expect(g.gs == 5 && g.margin == 30)
        #expect(g.nx == Int((150 + 60) / 5.0) + 2 && g.ny == Int((300 + 60) / 5.0) + 2)
    }

    @Test func theBodiesMoveKeepTheirCentreAndStayNear() {
        var b = ThreeBody(seed: 29)
        let start = b.x
        var far = 0.0
        for _ in 0..<2000 { b.advance(0.05); for i in 0..<3 { far = max(far, hypot(b.x[i], b.y[i])) } }
        #expect((0..<3).contains { abs(b.x[$0] - start[$0]) > 0.1 }, "moved")
        #expect(far < 6, "stayed within reach, went to \(far)")
        let (cx, cy) = b.centre()
        #expect(abs(cx) < 1e-6 && abs(cy) < 1e-6)
    }

    @Test func theLensPutsAPointWhereItsReadComesFrom() {
        for k: Float in [0.2, 0.34] { for z: Float in [0.965, 1.035] { for s: Float in [0.05, 0.4, 0.9, 1.2] {
            let rho = s * lensFactor(s * s, k, z)
            #expect(abs(z * s - rho * (1 + k * rho * rho)) < 1e-3, "k \(k) z \(z) s \(s)")
        } } }
    }

    @Test func aFrameHasTheNumbersOfTheSpec() {
        let map = TideMap()
        map.frame(width: 402, height: 874, layout: .main, seconds: 0)
        map.frame(width: 402, height: 874, layout: .main, seconds: 30)
        #expect(map.segmentCount > 200)
        #expect(abs(map.t - 10) < 1e-4, "t is a third of the clock")
        #expect(map.index.count > 0 && map.lines.count > map.index.count, "index lines are the rarer ones")
        for c in 0..<3 { #expect(abs(map.scale[c] - [0.97, 1, 1.03][c]) < 0.031) ; #expect(abs(map.turn[c]) < 2.4); #expect(abs(map.driftX[c]) <= 4 * 402 / 150 + 1e-3) }
        // The first frame advances the bodies by nothing, and a long gap by at most a quarter second (MAP-04).
        let a = TideMap(), b = TideMap()
        a.frame(width: 402, height: 874, layout: .main, seconds: 100); b.frame(width: 402, height: 874, layout: .main, seconds: 0)
        #expect(a.bodies[0].x == b.bodies[0].x)
        a.frame(width: 402, height: 874, layout: .main, seconds: 200); b.frame(width: 402, height: 874, layout: .main, seconds: 0.25)
        #expect(a.bodies[0].x == b.bodies[0].x, "dt is clamped to 0.25 s")
    }

    @Test func thePlayerLaysTheSystemsOutAroundItsCover() {
        let a = TideMap(), b = TideMap()
        a.frame(width: 402, height: 874, layout: .main, seconds: 5); b.frame(width: 402, height: 874, layout: .player, seconds: 5)
        #expect(a.lines.a != b.lines.a)
    }

    /// The CPU half of a frame at a phone's size (Android's bar is 6 ms).
    @Test func aFramesGeometryIsSmall() {
        let map = TideMap()
        for i in 0..<60 { map.frame(width: 402, height: 874, layout: .main, seconds: Double(i) / 24) }
        let frames = 240
        let clock = ContinuousClock()
        let took = clock.measure { for i in 0..<frames { map.frame(width: 402, height: 874, layout: i % 2 == 0 ? .player : .main, seconds: 3 + Double(i) / 24) } }
        let ms = Double(took.components.seconds) * 1000 / Double(frames) + Double(took.components.attoseconds) / 1e15 / Double(frames)
        print("TideMap.frame: \(String(format: "%.2f", ms)) ms a frame, \(map.segmentCount) segments")
        #expect(ms < 6)
    }
}

struct TideRendererCost {
    /// Geometry plus drawing the three layers on the CPU, off the main thread; what the screen then does is the GPU's scaling and blending.
    @Test func aWholeFrameIsCheap() throws {
        let r = TideRenderer(), size = CGSize(width: 402, height: 874)
        for i in 0..<20 { _ = r.frame(size: size, layout: .main, seconds: Double(i) / 15) }
        let frames = 90
        let clock = ContinuousClock()
        var count = 0
        let took = clock.measure { for i in 0..<frames { count += r.frame(size: size, layout: i % 2 == 0 ? .main : .player, seconds: 3 + Double(i) / 15) == nil ? 0 : 1 } }
        #expect(count == frames)
        let ms = (Double(took.components.seconds) * 1000 + Double(took.components.attoseconds) / 1e15) / Double(frames)
        print("TideRenderer.frame (geometry + layers): \(String(format: "%.2f", ms)) ms a frame")
        #expect(ms < 60)
    }
}
