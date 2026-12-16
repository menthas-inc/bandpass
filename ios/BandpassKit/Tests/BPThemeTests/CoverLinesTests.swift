import CoreGraphics
import Foundation
import Testing
@testable import BPTheme

/// The map's line colours taken from the playing cover (COV-01 to COV-04), ported from CoverLinesTest.kt.
struct CoverLinesTests {
    private func rgb(_ r: UInt32, _ g: UInt32, _ b: UInt32) -> UInt32 { 0xFF00_0000 | r << 16 | g << 8 | b }
    private func lab(_ c: TideRGB) -> [Float] { let l = Oklab.from(c); return [l.l, l.a, l.b] }
    private func lab(_ p: UInt32) -> [Float] { let l = Oklab.from(argb: p); return [l.l, l.a, l.b] }
    private func hue(_ l: [Float]) -> Double { (Double(atan2(l[2], l[1])) * 180 / .pi + 360).truncatingRemainder(dividingBy: 360) }
    private func apart(_ a: Double, _ b: Double) -> Double { abs((((a - b).truncatingRemainder(dividingBy: 360)) + 540).truncatingRemainder(dividingBy: 360) - 180) }
    private func cover(_ parts: (UInt32, Int)...) -> [UInt32] { parts.flatMap { Array(repeating: $0.0, count: $0.1) } }

    @Test func aGreyCoverOrNothingKeepsTheGraphite() {
        #expect(CoverLines.lines(pixels: (0..<(48 * 48)).map { let v = UInt32($0 % 256); return rgb(v, v, v) }) == Tide.mapLines)
        // A spot of colour under a tenth of the cover is not enough.
        #expect(CoverLines.lines(pixels: cover((rgb(128, 128, 128), 95), (rgb(220, 40, 40), 5))) == Tide.mapLines)
        #expect(CoverLines.lines(pixels: []) == Tide.mapLines)
    }

    @Test func eachLineKeepsItsGraphiteLightnessAndTakesTheCoversHue() {
        let orange = rgb(224, 122, 46)
        let lines = CoverLines.lines(pixels: cover((orange, 70), (rgb(16, 16, 16), 30)))
        #expect(lines.count == 3)
        for (i, c) in lines.enumerated() {
            let got = lab(c), graphite = lab(Tide.mapLines[i])
            #expect(abs(graphite[0] - got[0]) < 0.01, "line \(i) keeps graphite's lightness")
            #expect(apart(hue(got), hue(lab(orange))) < 20, "line \(i) within 20 degrees of the cover's hue")
            let chroma = hypot(got[1], got[2])
            #expect(chroma > 0.05 && chroma <= 0.201, "line \(i) is coloured, at most the cap: \(chroma)")
        }
        #expect(apart(hue(lab(lines[1])), hue(lab(orange))) < 3, "the middle line is the cover's hue")
    }

    @Test func theMostCommonHueWinsOverTheMostVivid() {
        let green = rgb(70, 150, 90) // graphite is bluish, so a blue here would pass on graphite alone
        let lines = CoverLines.lines(pixels: cover((green, 60), (rgb(250, 20, 30), 25), (rgb(10, 10, 10), 15)))
        #expect(apart(hue(lab(lines[1])), hue(lab(green))) < 3)
    }

    @Test func anImageIsTakenAsFortyEightPixelsAndGivesTheSamePixelsAnswer() throws {
        let side = 96
        var data = [UInt8](repeating: 0, count: side * side * 4)
        for y in 0..<side { for x in 0..<side { let o = (y * side + x) * 4; let orange = y < 67; data[o] = orange ? 224 : 16; data[o + 1] = orange ? 122 : 16; data[o + 2] = orange ? 46 : 16; data[o + 3] = 255 } }
        let image = try #require(data.withUnsafeMutableBytes { raw in
            CGContext(data: raw.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
        })
        let lines = CoverLines.lines(image: image)
        #expect(lines != Tide.mapLines)
        #expect(apart(hue(lab(lines[1])), hue(lab(rgb(224, 122, 46)))) < 3)
        // Grey in, graphite out.
        data = [UInt8](repeating: 128, count: side * side * 4)
        let grey = try #require(data.withUnsafeMutableBytes { raw in
            CGContext(data: raw.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
        })
        #expect(CoverLines.lines(image: grey) == Tide.mapLines)
    }
}
