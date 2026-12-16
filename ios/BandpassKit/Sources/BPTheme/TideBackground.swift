import CoreGraphics
import Foundation
import SwiftUI

/// One frame of the background as three images (MAP-10 to MAP-12): the sharp lines, the soft (tilt-shift) copy and the horizontal streak.
/// The soft and the streak are small and float, because a blurred hairline is far below one level of 8 bits; the screen scales them up.
nonisolated public struct TideFrame: @unchecked Sendable {
    public let sharp: CGImage, soft: CGImage, streak: CGImage
    /// The slow clock (MAP-04), for the focus band.
    public let t: Float
}

/// Draws the map into a frame. The geometry is `TideMap`; this is the layers. Owns mutable state: use it from one task at a time.
nonisolated public final class TideRenderer: @unchecked Sendable {
    public let map = TideMap()
    /// Where the sharp layer's pixels stand to points (1 is one pixel to a point, a hairline of 1 px).
    public static let sharpScale: CGFloat = 1
    /// The soft and the streak are drawn at this much of a point.
    static let smallScale: CGFloat = 0.25
    /// Blur sigmas in points: the soft layer (the design's map-main.svg uses 3.2) and the horizontal streak (twice that, as Android's 3u and 6u).
    static let softSigma: CGFloat = 3.2, streakSigma: CGFloat = 6.4
    /// The soft copy is drawn this much stronger than the sharp one, as in the design's map-main.svg (1.5 times).
    static let softGain: CGFloat = 1.5
    static let fade = 1.2

    private let lock = NSLock()
    /// One frame at a time: a size change starts the next while the last is still drawn, into the same arrays.
    private let drawing = NSLock()
    private var from = Tide.mapLines, to = Tide.mapLines, since = -100.0
    private var shown = Tide.mapLines

    public init() {}

    /// The colours the lines fade to (COV-05): 1.2 s from what is shown now; the last cover's colours stay while the next loads, so pass nothing until it has.
    public func setLines(_ lines: [TideRGB], at seconds: Double) {
        lock.lock(); defer { lock.unlock() }
        guard lines.count == 3, lines != to else { return }
        from = shown; to = lines; since = seconds
    }

    private func colours(at seconds: Double) -> [TideRGB] {
        lock.lock(); defer { lock.unlock() }
        let k = Float(min(max((seconds - since) / Self.fade, 0), 1)), e = k * k * (3 - 2 * k)
        shown = zip(from, to).map { TideRGB($0.r + ($1.r - $0.r) * e, $0.g + ($1.g - $0.g) * e, $0.b + ($1.b - $0.b) * e) }
        return shown
    }

    public func frame(size: CGSize, layout: TideLayout, seconds: Double) -> TideFrame? {
        let w = Float(size.width), h = Float(size.height)
        guard w > 8, h > 8 else { return nil }
        drawing.lock(); defer { drawing.unlock() }
        map.frame(width: w, height: h, layout: layout, seconds: seconds)
        let tints = colours(at: seconds)
        var ordinary: [CGPoint] = [], index: [CGPoint] = []
        ordinary.reserveCapacity(map.lines.a.count / 2); index.reserveCapacity(map.index.a.count / 2)
        for i in stride(from: 0, to: map.lines.a.count, by: 2) { ordinary.append(CGPoint(x: CGFloat(map.lines.a[i]), y: CGFloat(map.lines.a[i + 1]))) }
        for i in stride(from: 0, to: map.index.a.count, by: 2) { index.append(CGPoint(x: CGFloat(map.index.a[i]), y: CGFloat(map.index.a[i + 1]))) }

        func layer(scale r: CGFloat, bits: Int, gain: CGFloat = 1) -> CGContext? {
            let pw = max(Int((size.width * r).rounded(.up)), 1), ph = max(Int((size.height * r).rounded(.up)), 1)
            let float = bits == 32 // extended sRGB: the sums are of encoded values, as Android's are
            guard let ctx = CGContext(data: nil, width: pw, height: ph, bitsPerComponent: bits, bytesPerRow: 0, space: CGColorSpace(name: float ? CGColorSpace.extendedSRGB : CGColorSpace.sRGB)!,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | (float ? CGBitmapInfo.floatComponents.rawValue | CGBitmapInfo.byteOrder32Little.rawValue : 0)) else { return nil }
            ctx.translateBy(x: 0, y: CGFloat(ph)); ctx.scaleBy(x: r, y: -r) // points, y down
            ctx.setBlendMode(.plusLighter)
            ctx.setLineWidth(1 / Self.sharpScale) // the same hairline in both layers: one pixel of the sharp one
            for c in 0..<3 {
                ctx.saveGState()
                ctx.translateBy(x: CGFloat(map.driftX[c]), y: CGFloat(map.driftY[c]))
                ctx.translateBy(x: size.width / 2, y: size.height / 2)
                ctx.rotate(by: CGFloat(map.turn[c]) * .pi / 180); ctx.scaleBy(x: CGFloat(map.scale[c]), y: CGFloat(map.scale[c]))
                ctx.translateBy(x: -size.width / 2, y: -size.height / 2)
                let t = tints[c]
                ctx.setStrokeColor(red: CGFloat(t.r), green: CGFloat(t.g), blue: CGFloat(t.b), alpha: 0.12 * gain); ctx.strokeLineSegments(between: ordinary)
                ctx.setStrokeColor(red: CGFloat(t.r), green: CGFloat(t.g), blue: CGFloat(t.b), alpha: 0.24 * gain); ctx.strokeLineSegments(between: index)
                ctx.restoreGState()
            }
            return ctx
        }
        guard let sharp = layer(scale: Self.sharpScale, bits: 8)?.makeImage(), let small = layer(scale: Self.smallScale, bits: 32, gain: Self.softGain) else { return nil }
        guard let soft = Self.blur(small, sigmaX: Self.softSigma * Self.smallScale, sigmaY: Self.softSigma * Self.smallScale),
              let streak = Self.blur(small, sigmaX: Self.streakSigma * Self.smallScale, sigmaY: 0) else { return nil }
        return TideFrame(sharp: sharp, soft: soft, streak: streak, t: map.t)
    }

    /// A gaussian-ish blur of a float layer: three box passes per direction, edges extended. Sigma 0 leaves that direction alone.
    static func blur(_ source: CGContext, sigmaX: CGFloat, sigmaY: CGFloat) -> CGImage? {
        // Works on a copy, so one layer can be blurred two ways.
        guard let src = source.data, let ctx = CGContext(data: nil, width: source.width, height: source.height, bitsPerComponent: 32, bytesPerRow: source.bytesPerRow, space: source.colorSpace!, bitmapInfo: source.bitmapInfo.rawValue),
              let data = ctx.data else { return nil }
        data.copyMemory(from: src, byteCount: source.bytesPerRow * source.height)
        let w = ctx.width, h = ctx.height, rb = ctx.bytesPerRow / 4
        func radius(_ s: CGFloat) -> Int { s <= 0 ? 0 : max(0, (Int((12 * s * s / 3 + 1).squareRoot().rounded(.down)) - 1) / 2) }
        let p = data.assumingMemoryBound(to: Float.self)
        let n4 = max(w, h) * 4
        let line = UnsafeMutablePointer<Float>.allocate(capacity: n4), out = UnsafeMutablePointer<Float>.allocate(capacity: n4)
        defer { line.deallocate(); out.deallocate() }
        /// One box pass along a line of `n` pixels `step` floats apart, four channels.
        func pass(_ base: Int, _ n: Int, _ step: Int, _ r: Int) {
            for i in 0..<n { for c in 0..<4 { line[i * 4 + c] = p[base + i * step + c] } }
            let inv = 1 / Float(2 * r + 1)
            for c in 0..<4 {
                var sum: Float = 0
                for k in -r...r { sum += line[min(max(k, 0), n - 1) * 4 + c] }
                for i in 0..<n {
                    out[i * 4 + c] = sum * inv
                    sum += line[min(i + r + 1, n - 1) * 4 + c] - line[max(i - r, 0) * 4 + c]
                }
            }
            for i in 0..<n { for c in 0..<4 { p[base + i * step + c] = out[i * 4 + c] } }
        }
        let rx = radius(sigmaX), ry = radius(sigmaY)
        for _ in 0..<3 {
            if rx > 0 { for y in 0..<h { pass(y * rb, w, 4, rx) } }
            if ry > 0 { for x in 0..<w { pass(x * 4, h, rb, ry) } }
        }
        return ctx.makeImage()
    }
}

/// The still noise tile, once per pixel size (MAP-14): grey bytes 0 to 255, seed 180.
nonisolated enum Grain {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var cache: [Int: CGImage] = [:]
    static func tile(px: Int) -> CGImage? {
        lock.lock(); defer { lock.unlock() }
        if let hit = cache[px] { return hit }
        var rnd = Seeded(180)
        var data = [UInt8](repeating: 255, count: px * px * 4)
        for i in 0..<(px * px) { let v = UInt8(rnd.next() * 256); data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 2] = v }
        let img = data.withUnsafeMutableBytes { raw in
            CGContext(data: raw.baseAddress, width: px, height: px, bitsPerComponent: 8, bytesPerRow: px * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
        }
        cache[px] = img
        return img
    }
}

/// A frame composed as the design draws it (MAP-10 to MAP-15): ground, the soft layer, the sharp band, the streak, grain, vignette.
/// The lines' strength is `Tide.mapStrength`. Pure of any clock: the animated `TideBackground` feeds it frames.
public struct TideBackgroundImage: View {
    let frame: TideFrame?, grainOffset: CGSize
    @Environment(\.displayScale) private var displayScale
    public init(frame: TideFrame?, grainOffset: CGSize = .zero) { self.frame = frame; self.grainOffset = grainOffset }

    public var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            ZStack {
                Tide.mapBase
                if let f = frame {
                    let fy = 0.5 + 0.28 * Double(sin(f.t * 0.05)), band = 0.12
                    ZStack {
                        Image(decorative: f.soft, scale: 1).resizable().interpolation(.high)
                        Image(decorative: f.sharp, scale: TideRenderer.sharpScale).resizable().interpolation(.high)
                            .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.3), .init(color: .black, location: 0.7), .init(color: .clear, location: 1)],
                                                 startPoint: UnitPoint(x: 0.5, y: fy - 2 * band), endPoint: UnitPoint(x: 0.5, y: fy + 2 * band)))
                        Image(decorative: f.streak, scale: 1).resizable().interpolation(.high).opacity(0.7).blendMode(.plusLighter)
                    }
                    .frame(width: w, height: h)
                    .opacity(Double(Tide.mapStrength))
                }
                grain(w, h)
                Rectangle()
                    .fill(RadialGradient(stops: [.init(color: .clear, location: 0.316), .init(color: .black.opacity(0.85), location: 1)], center: .center, startRadius: 0, endRadius: w * 0.633))
                    .frame(width: w * 3, height: h * 3).scaleEffect(x: 1, y: 1.9)
                    .frame(width: w, height: h)
            }
            .frame(width: w, height: h).clipped()
        }
        .accessibilityHidden(true)
    }

    @ViewBuilder private func grain(_ w: CGFloat, _ h: CGFloat) -> some View {
        let side = Int(180 * displayScale)
        if let tile = Grain.tile(px: side) {
            Image(decorative: tile, scale: displayScale).resizable(resizingMode: .tile)
                .frame(width: w + 180, height: h + 180)
                .offset(x: -grainOffset.width - 90 + 0, y: -grainOffset.height - 90)
                .frame(width: w, height: h).clipped()
                .blendMode(.overlay).opacity(0.16)
        }
    }
}

/// The map's current frame, drawn once at the root and shown behind every page: a pushed page is opaque, and all of them show the same map.
@Observable public final class TideFrames {
    public internal(set) var frame: TideFrame?
    public internal(set) var grain = CGSize.zero
    public init() {}
}

/// The animated background (MAP-16): about 15 frames a second, none while `running` is false or the scene is not active, one still frame with Reduce Motion.
/// `lines` are the three channels' colours, graphite unless the playing cover gives others (`CoverLines`); they fade over 1.2 s.
public struct TideBackground: View {
    let layout: TideLayout, lines: [TideRGB], running: Bool
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var renderer = TideRenderer()
    @State private var own = TideFrames()
    private let shared: TideFrames?
    private var frames: TideFrames { shared ?? own }
    @State private var size = CGSize.zero
    @State private var clock = 0.0

    public init(layout: TideLayout = .main, lines: [TideRGB] = Tide.mapLines, running: Bool = true, into shared: TideFrames? = nil) { self.layout = layout; self.lines = lines; self.running = running; self.shared = shared }

    private struct Run: Equatable { var live: Bool, still: Bool, size: CGSize, layout: TideLayout, lines: [TideRGB]? }

    public var body: some View {
        TideBackgroundImage(frame: frames.frame, grainOffset: frames.grain)
            .onGeometryChange(for: CGSize.self) { $0.size } action: { size = $0 }
            .task(id: Run(live: running && scenePhase == .active, still: reduceMotion, size: size, layout: layout, lines: reduceMotion ? lines : nil)) { await loop() }
            .onChange(of: lines) { _, new in renderer.setLines(new, at: clock) }
            .ignoresSafeArea()
    }

    private func loop() async {
        let r = renderer, size = size, layout = layout
        guard size.width > 8 else { return }
        r.setLines(lines, at: reduceMotion ? -100 : clock)
        let gap = Duration.milliseconds(55)
        var last = ContinuousClock.now
        repeat {
            let seconds = clock
            let f = await Task.detached(priority: .utility) { r.frame(size: size, layout: layout, seconds: seconds) }.value
            if Task.isCancelled { return }
            frames.frame = f
            frames.grain = CGSize(width: .random(in: 0..<180), height: .random(in: 0..<180))
            if reduceMotion || !running { return }
            try? await Task.sleep(for: gap)
            let now = ContinuousClock.now
            let d = now - last; last = now
            clock += min(Double(d.components.seconds) + Double(d.components.attoseconds) / 1e18, 0.25) // carries on where a pause left it
        } while !Task.isCancelled
    }
}

extension View {
    /// The Tide background behind a screen.
    public func tideBackground(_ layout: TideLayout = .main, lines: [TideRGB] = Tide.mapLines, running: Bool = true) -> some View {
        background { TideBackground(layout: layout, lines: lines, running: running) }
    }
}
