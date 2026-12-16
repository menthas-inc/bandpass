import CoreGraphics
import Foundation
import SwiftUI

/// A cover's numbers, the same for the same seed on every phone: mulberry32 on 32-bit ints (RCOV-01).
nonisolated struct Chance: Sendable {
    private var s: UInt32
    init(seed: Int32) { s = UInt32(bitPattern: seed) }
    mutating func next() -> Double {
        s = s &+ 0x6d2b_79f5
        var t = (s ^ (s >> 15)) &* (1 | s)
        t = (t &+ (t ^ (t >> 7)) &* (61 | t)) ^ t
        return Double(t ^ (t >> 14)) / 4294967296.0
    }
}

/// Spec 034: one radio's or one kind's cover, in a 100 box: a contour map whose hill is the mark, in the kind's hue, a little to either side of it
/// a radio (RCOV-02 to RCOV-07). Worked out from the seed alone: nothing is downloaded or stored.
nonisolated public struct RadioCoverArt: Sendable {
    private let hills: [[Float]]
    private let p1: Float, p2: Float
    private let mark: [MarkPart]
    public let jitter: Double
    let ground: TideRGB
    private let lineTone: TideRGB, ink: TideRGB

    init(seed: Int32, hue kindHue: Double, mark: [MarkPart]) {
        var chance = Chance(seed: seed)
        var hills: [[Float]] = []
        for _ in 0..<4 {
            let a = chance.next() * 2 * .pi, d = 34 + chance.next() * 34
            hills.append([Float(50 + d * cos(a)), Float(50 + d * sin(a)), Float(0.7 + chance.next() * 0.8), Float(15 + chance.next() * 14)])
        }
        self.hills = hills
        p1 = Float(chance.next() * 6); p2 = Float(chance.next() * 6)
        jitter = (chance.next() - 0.5) * 18
        let hue = Float((kindHue + jitter) * .pi / 180)
        func tone(_ l: Float, _ c: Float) -> TideRGB { Oklab.srgbClipped(l, c * cos(hue), c * sin(hue)) }
        ground = tone(0.185, 0.004); lineTone = tone(0.58, 0.008); ink = tone(0.76, 0.014)
        self.mark = mark
    }

    /// A radio's cover: seed (id * 7919) as a 32-bit int (RCOV-02).
    public init(id: Int64, kind: String, sub: String, hue: Double) {
        self.init(seed: Int32(truncatingIfNeeded: id &* 7919), hue: hue, mark: Marks.of(kind, sub))
    }
    /// A kind's cover: seed from "cat <name>" folded as 32-bit (RCOV-02).
    public init(kind: String, hue: Double) {
        let seed = "cat \(kind)".utf16.reduce(Int32(7)) { $0 &* 31 &+ Int32($1) }
        self.init(seed: seed, hue: hue, mark: Marks.of(kind, ""))
    }

    /// The mark's 24 box in the cover's 100.
    private static let S: Float = 2.55, O: Float = 50 - 12 * 2.55
    private static let step: Float = 2, edge: Float = 2, n = 53
    /// The first is above every hill, so that the fourth real level is the first index line.
    private static let levels: [Float] = [99] + (0..<13).map { 0.12 + Float($0) * 0.135 }

    func heights() -> [Float] {
        let N = Self.n
        var at: [(Float, Float)] = []
        for p in mark { for i in stride(from: 0, to: p.xy.count - 1, by: 2) { at.append((Self.O + p.xy[i] * Self.S, Self.O + p.xy[i + 1] * Self.S)) } }
        return (0..<(N * N)).map { i in
            let x = Float(i % N) * Self.step - Self.edge, y = Float(i / N) * Self.step - Self.edge
            var near = Float.greatestFiniteMagnitude
            for q in at { let dx = q.0 - x, dy = q.1 - y; near = min(near, dx * dx + dy * dy) }
            var v = 0.16 * sin(x * 0.05 + p1) * cos(y * 0.045 + p2) + 0.1 * sin((x + y) * 0.07 + p2)
            for h in hills { let dx = x - h[0], dy = y - h[1], r = h[3] * h[3]; v += h[2] * r / (dx * dx + dy * dy + r) }
            // The land flattens towards the mark and the mark's own hill rises through it, so its outline is what the lines follow.
            let e = max(0, near.squareRoot() - 4.5)
            return v * (1 - exp(-(e / 17) * (e / 17))) + 1.75 * exp(-e / 13)
        }
    }

    /// The contour lines in the 100 box: ordinary, then index.
    func segments() -> (Lines, Lines) {
        var lines = Lines(), index = Lines()
        contours(heights(), nx: Self.n, ny: Self.n, ox: -Self.edge, oy: -Self.edge, step: Self.step, levels: Self.levels, indexEvery: 4, lines: &lines, index: &index)
        return (lines, index)
    }

    /// The cover as a px by px image (RCOV-07).
    public func image(px: Int) -> CGImage? {
        let (lines, index) = segments()
        guard let ctx = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        func set(_ c: TideRGB, _ a: Float = 1) { ctx.setStrokeColor(red: CGFloat(c.r), green: CGFloat(c.g), blue: CGFloat(c.b), alpha: CGFloat(a)); ctx.setFillColor(red: CGFloat(c.r), green: CGFloat(c.g), blue: CGFloat(c.b), alpha: CGFloat(a)) }
        set(ground); ctx.fill(CGRect(x: 0, y: 0, width: px, height: px))
        ctx.translateBy(x: 0, y: CGFloat(px)); ctx.scaleBy(x: CGFloat(px) / 100, y: -CGFloat(px) / 100)
        ctx.setLineCap(.round); ctx.setLineJoin(.round)
        // Solid tones, not see-through ones: a line is many short pieces, and their ends would show where they overlap.
        func over(_ a: Float) -> TideRGB { TideRGB(lineTone.r * a + ground.r * (1 - a), lineTone.g * a + ground.g * (1 - a), lineTone.b * a + ground.b * (1 - a)) }
        func draw(_ l: Lines, width: CGFloat, color: TideRGB) {
            set(color); ctx.setLineWidth(width)
            var pts: [CGPoint] = []; pts.reserveCapacity(l.a.count / 2)
            for i in stride(from: 0, to: l.a.count, by: 2) { pts.append(CGPoint(x: CGFloat(l.a[i]), y: CGFloat(l.a[i + 1]))) }
            ctx.strokeLineSegments(between: pts)
        }
        draw(lines, width: 0.8, color: over(0.24)); draw(index, width: 1, color: over(0.46))
        ctx.translateBy(x: CGFloat(Self.O), y: CGFloat(Self.O)); ctx.scaleBy(x: CGFloat(Self.S), y: CGFloat(Self.S))
        set(ink); ctx.setLineWidth(1.8)
        for p in mark {
            if p.dot > 0 { ctx.fillEllipse(in: CGRect(x: CGFloat(p.xy[0] - p.dot), y: CGFloat(p.xy[1] - p.dot), width: CGFloat(p.dot * 2), height: CGFloat(p.dot * 2))); continue }
            ctx.beginPath(); ctx.move(to: CGPoint(x: CGFloat(p.xy[0]), y: CGFloat(p.xy[1])))
            for i in stride(from: 2, to: p.xy.count, by: 2) { ctx.addLine(to: CGPoint(x: CGFloat(p.xy[i]), y: CGFloat(p.xy[i + 1]))) }
            if p.xy[0] == p.xy[p.xy.count - 2] && p.xy[1] == p.xy[p.xy.count - 1] { ctx.closePath() }
            ctx.strokePath()
        }
        return ctx.makeImage()
    }
}

/// The covers drawn so far, kept while there is room (32 MB). Two sizes: a row's and a tile's.
nonisolated public final class RadioCoverCache: @unchecked Sendable {
    public static let shared = RadioCoverCache()
    public static let rowPx = 240, tilePx = 480
    private let cache = NSCache<NSString, CGImageBox>()
    private init() { cache.totalCostLimit = 32 * 1024 * 1024 }
    private final class CGImageBox { let image: CGImage; init(_ i: CGImage) { image = i } }

    public func cached(_ name: String, px: Int) -> CGImage? { cache.object(forKey: "\(name)/\(px)" as NSString)?.image }
    /// Drawn once and kept; call off the main thread.
    public func image(_ name: String, px: Int, art: @autoclosure () -> RadioCoverArt) -> CGImage? {
        if let hit = cached(name, px: px) { return hit }
        guard let made = art().image(px: px) else { return nil }
        cache.setObject(CGImageBox(made), forKey: "\(name)/\(px)" as NSString, cost: px * px * 4)
        return made
    }
}

private struct CoverBox: View {
    let name: String, art: RadioCoverArt, size: CGFloat, corner: CGFloat, large: Bool
    @State private var drawn: CGImage?
    private var px: Int { large ? RadioCoverCache.tilePx : RadioCoverCache.rowPx }

    var body: some View {
        // Decoration: the name is always beside it, so it says nothing to VoiceOver.
        ZStack {
            art.ground.color
            if let img = drawn ?? RadioCoverCache.shared.cached(name, px: px) ?? RadioCoverCache.shared.cached(name, px: large ? RadioCoverCache.rowPx : RadioCoverCache.tilePx) {
                Image(decorative: img, scale: 1).resizable().interpolation(.medium).aspectRatio(contentMode: .fill)
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        .accessibilityHidden(true)
        .task(id: "\(name)/\(px)") {
            let (name, px, art) = (name, px, art)
            drawn = await Task.detached(priority: .utility) { RadioCoverCache.shared.image(name, px: px, art: art) }.value
        }
    }
}

/// A radio's cover: drawn once off the main thread, its ground until then (RCOV-08). `hue` is the kind's. `large`: a tile's size (480 px), else a row's (240 px).
public struct RadioCover: View {
    let id: Int64, kind: String, sub: String, hue: Double, size: CGFloat, corner: CGFloat, large: Bool
    public init(id: Int64, kind: String, sub: String, hue: Double, size: CGFloat, corner: CGFloat = Tide.Radius.artRow, large: Bool = false) {
        self.id = id; self.kind = kind; self.sub = sub; self.hue = hue; self.size = size; self.corner = corner; self.large = large
    }
    public var body: some View { CoverBox(name: "\(id)/\(kind)/\(sub)", art: RadioCoverArt(id: id, kind: kind, sub: sub, hue: hue), size: size, corner: corner, large: large) }
}

/// A kind's cover, seeded by its name.
public struct KindCover: View {
    let kind: String, hue: Double, size: CGFloat, corner: CGFloat, large: Bool
    public init(kind: String, hue: Double, size: CGFloat, corner: CGFloat = Tide.Radius.artRow, large: Bool = false) {
        self.kind = kind; self.hue = hue; self.size = size; self.corner = corner; self.large = large
    }
    public var body: some View { CoverBox(name: kind, art: RadioCoverArt(kind: kind, hue: hue), size: size, corner: corner, large: large) }
}
