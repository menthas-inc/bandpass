import CoreGraphics
import Foundation
import Testing
@testable import BPTheme

/// Spec 034: the covers, against numbers the approved design's own generator gave (RCOV-01 to RCOV-09), ported from CoversTest.kt.
struct CoversTests {
    private func pixels(_ image: CGImage) -> [UInt8] {
        var data = [UInt8](repeating: 0, count: image.width * image.height * 4)
        data.withUnsafeMutableBytes { raw in
            let ctx = CGContext(data: raw.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        }
        return data
    }
    private func luminance(_ d: [UInt8], _ x: Int, _ y: Int, _ w: Int) -> Float {
        let o = (y * w + x) * 4
        return 0.2126 * Oklab.lin(Float(d[o]) / 255) + 0.7152 * Oklab.lin(Float(d[o + 1]) / 255) + 0.0722 * Oklab.lin(Float(d[o + 2]) / 255)
    }
    private let bassHue = 270.0 // only the jitter is pinned, and it does not depend on the hue

    @Test func aSeedGivesTheDesignsOwnNumbers() {
        var c = Chance(seed: Int32(truncatingIfNeeded: 11746 * 7919))
        #expect((0..<3).map { _ in (c.next() * 1e6).rounded() / 1e6 } == [0.085815, 0.548197, 0.938105])
        #expect(abs(RadioCoverArt(id: 11746, kind: "Bass & garage", sub: "UK bass", hue: bassHue).jitter - 4.8461) < 1e-4)
    }

    @Test func seedsWrapTo32Bits() {
        // A radio's seed is (id * 7919).toInt(); a kind's folds "cat <name>" with a*31 + c, all as 32-bit ints.
        #expect(Int32(truncatingIfNeeded: Int64(1) << 40 &* 7919 &+ 5) == Int32(truncatingIfNeeded: (Int64(1) << 40) &* 7919 &+ 5))
        #expect("cat House".utf16.reduce(Int32(7)) { $0 &* 31 &+ Int32($1) } == { () -> Int32 in var a: Int32 = 7; for ch in "cat House".utf16 { a = a &* 31 &+ Int32(ch) }; return a }())
        #expect(RadioCoverArt(kind: "House", hue: 40).jitter != RadioCoverArt(kind: "Minimal", hue: 40).jitter)
    }

    @Test func aRadioKeepsItsCoverAndAnotherHasItsOwn() throws {
        let art = RadioCoverArt(id: 11746, kind: "Bass & garage", sub: "UK bass", hue: bassHue)
        let a = try #require(art.image(px: 60))
        let again = try #require(RadioCoverArt(id: 11746, kind: "Bass & garage", sub: "UK bass", hue: bassHue).image(px: 60))
        let other = try #require(RadioCoverArt(id: 11747, kind: "Bass & garage", sub: "UK bass", hue: bassHue).image(px: 60))
        #expect(pixels(a) == pixels(again))
        #expect(pixels(a) != pixels(other))
        // The mark's ink stands on it: the speaker's frame, left of centre, is far lighter than the ground.
        let d = pixels(a)
        #expect(luminance(d, 19, 30, 60) > 10 * luminance(d, 0, 0, 60))
    }

    @Test func theCacheKeepsWhatItDrewAndDrawsOnce() {
        let cache = RadioCoverCache.shared
        var drawn = 0
        func art() -> RadioCoverArt { drawn += 1; return RadioCoverArt(id: 9, kind: "House", sub: "Deep house", hue: 40) }
        let first = cache.image("t/9", px: 32, art: art())
        let second = cache.image("t/9", px: 32, art: art())
        #expect(first != nil && first === second && drawn == 1)
        #expect(cache.cached("t/9", px: 64) == nil, "a size of its own")
    }

    /// Spec 037: near graphite. The kind's hue is a breath in the greys, never a colour that pops out of the page.
    @Test func aCoverIsNearGraphite() throws {
        for hue in stride(from: 10.0, to: 360, by: 25) {
            let d = pixels(try #require(RadioCoverArt(id: 11746, kind: "Bass & garage", sub: "UK bass", hue: hue).image(px: 60)))
            let most = stride(from: 0, to: d.count, by: 4).map { Int(max(d[$0], d[$0 + 1], d[$0 + 2])) - Int(min(d[$0], d[$0 + 1], d[$0 + 2])) }.max()!
            #expect(most <= 16, "hue \(hue): \(most)")
        }
    }

    /// The server's sort and the phone's marks name the same sixteen kinds, and no mark is for a subgroup that is not there (RCOV-09).
    @Test func everyKindOfTheServersSortIsDrawn() throws {
        let sorted = Set(try #require(JSONSerialization.jsonObject(with: Repo.data("server/scene-kinds.json")) as? [String: Any]).keys)
        let kinds = Set(sorted.map { String($0.split(separator: "/", maxSplits: 1)[0]) })
        #expect(kinds.count == 16)
        #expect(Set(Marks.all.keys.filter { !$0.contains("/") }) == kinds)
        #expect(Marks.all.keys.filter { $0.contains("/") }.filter { !sorted.contains($0) }.isEmpty)
        #expect(Marks.all.count == 82)
        // A sub with no mark of its own takes its kind's.
        #expect(Marks.of("House", "No such sub").count == Marks.all["House"]!.count)
    }

    @Test func everyMarkDrawsInsideItsBox() {
        for (k, parts) in Marks.all {
            #expect(!parts.isEmpty, "\(k)")
            for p in parts { for v in p.xy { #expect(v > -1 && v < 25, "\(k) strays: \(v)") } }
        }
    }
}
