import CoreGraphics
import Foundation

/// OKLab (Ottosson) and sRGB, the one conversion the map's cover colours and the radio covers share.
nonisolated enum Oklab {
    static func lin(_ c: Float) -> Float { c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
    static func gamma(_ v: Float) -> Float { v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055 }

    /// (L, a, b) of an sRGB colour with channels 0...1.
    static func from(_ r: Float, _ g: Float, _ b: Float) -> (l: Float, a: Float, b: Float) {
        let r = lin(r), g = lin(g), b = lin(b)
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
    }
    static func from(argb p: UInt32) -> (l: Float, a: Float, b: Float) { from(Float(p >> 16 & 0xFF) / 255, Float(p >> 8 & 0xFF) / 255, Float(p & 0xFF) / 255) }
    static func from(_ c: TideRGB) -> (l: Float, a: Float, b: Float) { from(c.r, c.g, c.b) }

    /// Linear sRGB of an OKLab colour, or nil outside sRGB.
    static func linear(_ l: Float, _ a: Float, _ b: Float) -> (Float, Float, Float)? {
        let l3 = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3), m3 = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3), s3 = pow(l - 0.0894841775 * a - 1.2914855480 * b, 3)
        let r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3
        let g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3
        let bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3
        return [r, g, bl].allSatisfy { $0 >= -1e-4 && $0 <= 1.0001 } ? (r, g, bl) : nil
    }

    /// sRGB of an OKLab colour, clipped to the gamut (what the radio covers' tones need).
    static func srgbClipped(_ l: Float, _ a: Float, _ b: Float) -> TideRGB {
        let l3 = pow(l + 0.3963377774 * a + 0.2158037573 * b, 3), m3 = pow(l - 0.1055613458 * a - 0.0638541728 * b, 3), s3 = pow(l - 0.0894841775 * a - 1.2914855480 * b, 3)
        func g(_ v: Float) -> Float { gamma(min(max(v, 0), 1)) }
        return TideRGB(g(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3), g(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3), g(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3))
    }

    /// The colour at lightness l and hue h (radians) with the most chroma up to c that sRGB holds: chroma gives way, never hue or lightness (COV-04).
    static func inGamut(_ l: Float, _ c: Float, _ h: Float) -> TideRGB {
        var lo: Float = 0, hi = c
        if linear(l, c * cos(h), c * sin(h)) != nil { lo = c } else {
            for _ in 0..<16 { let mid = (lo + hi) / 2; if linear(l, mid * cos(h), mid * sin(h)) != nil { lo = mid } else { hi = mid } }
        }
        let (r, g, b) = linear(l, lo * cos(h), lo * sin(h))!
        return TideRGB(gamma(min(max(r, 0), 1)), gamma(min(max(g, 0), 1)), gamma(min(max(b, 0), 1)))
    }
}

/// The map's three line colours for a cover's pixels (COV-01 to COV-04): each keeps its graphite lightness and takes the cover's most common hue.
nonisolated public enum CoverLines {
    /// How coloured the lines may get (OKLCH chroma).
    public nonisolated static let chroma: Float = 0.09

    /// `pixels`: the cover as 48 by 48 ARGB. Graphite when under a tenth of it has colour.
    public nonisolated static func lines(pixels: [UInt32]) -> [TideRGB] {
        var n = [Int](repeating: 0, count: 24), sa = [Float](repeating: 0, count: 24), sb = sa
        var coloured = 0
        for p in pixels {
            let (l, a, b) = Oklab.from(argb: p)
            if hypot(a, b) < 0.035 || l < 0.12 || l > 0.95 { continue }
            coloured += 1
            let k = min(Int(((Double(atan2(b, a)) * 180 / .pi + 360).truncatingRemainder(dividingBy: 360)) / 15), 23)
            n[k] += 1; sa[k] += a; sb[k] += b
        }
        if pixels.isEmpty || coloured * 10 < pixels.count { return Tide.mapLines }
        // A bin counts half of each neighbour, so a hue split across a boundary still wins.
        let k = (0..<24).filter { n[$0] > 0 }.max { Float(n[$0]) + 0.5 * Float(n[($0 + 23) % 24] + n[($0 + 1) % 24]) < Float(n[$1]) + 0.5 * Float(n[($1 + 23) % 24] + n[($1 + 1) % 24]) }!
        let a = sa[k] / Float(n[k]), b = sb[k] / Float(n[k])
        let c = min(hypot(a, b), chroma), h = atan2(b, a)
        return Tide.mapLines.enumerated().map { i, g in Oklab.inGamut(Oklab.from(g).l, c, h + Float(i - 1) * 14 * .pi / 180) }
    }

    /// The cover as an image, taken as 48 by 48 pixels.
    public nonisolated static func lines(image: CGImage) -> [TideRGB] {
        let side = 48
        var px = [UInt32](repeating: 0, count: side * side)
        let ok = px.withUnsafeMutableBytes { raw -> Bool in
            guard let ctx = CGContext(data: raw.baseAddress, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                      bitmapInfo: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue) else { return false }
            ctx.interpolationQuality = .medium
            ctx.draw(image, in: CGRect(x: 0, y: 0, width: side, height: side))
            return true
        }
        return ok ? lines(pixels: px) : Tide.mapLines
    }
}
