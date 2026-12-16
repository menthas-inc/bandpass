import Foundation

/// Line segments as x0 y0 x1 y1 in `a`, kept between frames so a frame allocates nothing (TideMap.kt `Lines`).
nonisolated struct Lines: Sendable {
    var a: [Float] = []
    init() { a.reserveCapacity(16384) }
    var count: Int { a.count / 4 }
    mutating func clear() { a.removeAll(keepingCapacity: true) }
    mutating func add(_ x0: Float, _ y0: Float, _ x1: Float, _ y1: Float) { a.append(x0); a.append(y0); a.append(x1); a.append(y1) }
}

/// A seeded generator for decoration (MAP-02): any seeded generator is fine, Kotlin's is not reproducible here.
nonisolated struct Seeded: Sendable {
    private var s: UInt64
    init(_ seed: Int) { s = UInt64(truncatingIfNeeded: seed) &* 0x9E37_79B9_7F4A_7C15 &+ 0xD1B5_4A32_D192_ED03 }
    mutating func next() -> Double {
        s &+= 0x9E37_79B9_7F4A_7C15
        var z = s
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return Double((z ^ (z >> 31)) >> 11) / 9_007_199_254_740_992
    }
}

/// Three bodies under their own gravity and a weak pull to the centre, so none leaves (MAP-02, MAP-03).
nonisolated struct ThreeBody: Sendable {
    var x = [Double](repeating: 0, count: 3), y = [Double](repeating: 0, count: 3)
    private var vx = [Double](repeating: 0, count: 3), vy = [Double](repeating: 0, count: 3)
    var m = [Double](repeating: 0, count: 3)
    private var ax = [Double](repeating: 0, count: 3), ay = [Double](repeating: 0, count: 3)

    init(seed: Int) {
        var r = Seeded(seed)
        for i in 0..<3 {
            let a = Double(i) * 2.094 + r.next() * 0.9, d = 0.7 + r.next() * 0.6, v = 0.35 + r.next() * 0.35
            x[i] = cos(a) * d; y[i] = sin(a) * d
            vx[i] = -sin(a) * v + (r.next() - 0.5) * 0.3; vy[i] = cos(a) * v + (r.next() - 0.5) * 0.3
            m[i] = 0.7 + r.next() * 0.6
        }
        let mass = m.reduce(0, +)
        let (cx, cy) = centre()
        let px = (0..<3).reduce(0.0) { $0 + m[$1] * vx[$1] } / mass, py = (0..<3).reduce(0.0) { $0 + m[$1] * vy[$1] } / mass
        for i in 0..<3 { x[i] -= cx; y[i] -= cy; vx[i] -= px; vy[i] -= py }
        accelerate()
    }

    func centre() -> (Double, Double) {
        let mass = m.reduce(0, +)
        return ((0..<3).reduce(0.0) { $0 + m[$1] * x[$1] } / mass, (0..<3).reduce(0.0) { $0 + m[$1] * y[$1] } / mass)
    }

    /// Moves `time` on, in leapfrog steps of at most 0.004.
    mutating func advance(_ time: Double) {
        var left = time
        while left > 0 {
            let h = min(left, 0.004); left -= h
            for i in 0..<3 { vx[i] += ax[i] * h / 2; vy[i] += ay[i] * h / 2; x[i] += vx[i] * h; y[i] += vy[i] * h }
            accelerate()
            for i in 0..<3 { vx[i] += ax[i] * h / 2; vy[i] += ay[i] * h / 2 }
        }
    }

    private mutating func accelerate() {
        for i in 0..<3 {
            ax[i] = -Self.pull * x[i]; ay[i] = -Self.pull * y[i]
            for j in 0..<3 where i != j {
                let dx = x[j] - x[i], dy = y[j] - y[i], r2 = dx * dx + dy * dy + Self.soft
                let f = m[j] / (r2 * r2.squareRoot()); ax[i] += dx * f; ay[i] += dy * f
            }
        }
    }
    private static let pull = 0.15, soft = 0.08
}

/// Contours of `f`, an nx by ny grid sampled every `step` from (ox, oy), at each of `levels` (marching squares, MAP-07); every `indexEvery`th level goes to `index`.
nonisolated func contours(_ f: [Float], nx: Int, ny: Int, ox: Float, oy: Float, step: Float, levels: [Float], indexEvery: Int, lines: inout Lines, index: inout Lines) {
    f.withUnsafeBufferPointer { f in
        for (l, level) in levels.enumerated() {
            let isIndex = l % indexEvery == 0
            for j in 0..<(ny - 1) {
                let y0 = oy + Float(j) * step, y1 = oy + Float(j + 1) * step
                for i in 0..<(nx - 1) {
                    let a = f[j * nx + i], b = f[j * nx + i + 1], c = f[(j + 1) * nx + i + 1], d = f[(j + 1) * nx + i]
                    let k = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)
                    if k == 0 || k == 15 { continue }
                    let x0 = ox + Float(i) * step, x1 = ox + Float(i + 1) * step
                    // Edges 0 top, 1 right, 2 bottom, 3 left; each point is worked out from the two corners of its edge, so neighbours share ends.
                    func ex(_ e: Int) -> Float { switch e { case 0: x0 + step * (level - a) / (b - a); case 2: x0 + step * (level - d) / (c - d); case 1: x1; default: x0 } }
                    func ey(_ e: Int) -> Float { switch e { case 1: y0 + step * (level - b) / (c - b); case 3: y0 + step * (level - a) / (d - a); case 0: y0; default: y1 } }
                    func seg(_ e: Int, _ g: Int) {
                        if isIndex { index.add(ex(e), ey(e), ex(g), ey(g)) } else { lines.add(ex(e), ey(e), ex(g), ey(g)) }
                    }
                    switch k {
                    case 1, 14: seg(3, 2)
                    case 2, 13: seg(2, 1)
                    case 3, 12: seg(3, 1)
                    case 4, 11: seg(0, 1)
                    case 6, 9: seg(0, 2)
                    case 7, 8: seg(0, 3)
                    case 5: seg(0, 3); seg(2, 1)
                    case 10: seg(0, 1); seg(2, 3)
                    default: break
                    }
                }
            }
        }
    }
}

/// A lens that reads the picture at d·(1 + k·|d|²)/z puts the point s at d = s times this, for |s|² = r2 (MAP-08).
nonisolated func lensFactor(_ r2: Float, _ k: Float, _ z: Float) -> Float {
    let s = r2.squareRoot()
    if s == 0 { return z }
    var rho = z * s
    for _ in 0..<3 { rho -= (rho + k * rho * rho * rho - z * s) / (1 + 3 * k * rho * rho) }
    return rho / s
}

/// Which way the three systems are laid out (MAP-05): the player's largest sits behind the cover.
nonisolated public enum TideLayout: Sendable { case main, player }

/// One frame of the background's map, in points (MAP-01 to MAP-09). Not thread safe: one queue owns it.
nonisolated public final class TideMap: @unchecked Sendable {
    var bodies: [ThreeBody]
    /// The ordinary contours and every fifth (the index contours), the lens applied.
    private(set) var lines = Lines(), index = Lines()
    /// Per colour channel: turn (degrees), scale and drift (points) about the centre.
    private(set) var turn = [Float](repeating: 0, count: 3), scale = [Float](repeating: 1, count: 3)
    private(set) var driftX = [Float](repeating: 0, count: 3), driftY = [Float](repeating: 0, count: 3)
    /// The slow clock of the drift, the noise, the lens's breathing and the focus band: a third of real time.
    private(set) var t: Float = 0

    private var last = Double.nan
    private var raw = Lines(), rawIndex = Lines()
    private var f = [Float](), colA = [Float](), colS = [Float](), colC = [Float](), rowA = [Float](), rowS = [Float](), rowC = [Float]()
    private var peaks = [Float](repeating: 0, count: 36)

    public init(seeds: [Int] = [11, 29, 47]) { bodies = seeds.map { ThreeBody(seed: $0) } }

    public var segmentCount: Int { lines.count + index.count }

    static let simRate = 0.1333, step: Float = 5, margin: Float = 30, lens: Float = 0.27, fringe: [Float] = [0.97, 1, 1.03]
    static let levels: [Float] = (0..<16).map { -0.25 + Float($0) * 0.16 }
    static let main: [Float] = [0.3, 0.25, 34, 0.68, 0.58, 46, 0.38, 0.85, 26]
    static let player: [Float] = [0.5, 0.32, 48, 0.75, 0.73, 30, 0.25, 0.87, 22]
    static let speeds: [Double] = [1.0, 0.7, 1.3]

    func grid(_ w: Float, _ h: Float) -> (nx: Int, ny: Int, gs: Float, margin: Float) {
        let u = w / 150, gs = Self.step * u, m = Self.margin * u
        return (Int((w + 2 * m) / gs) + 2, Int((h + 2 * m) / gs) + 2, gs, m)
    }

    public func frame(width w: Float, height h: Float, layout: TideLayout, seconds: Double) {
        let dt = last.isNaN ? 0 : min(max(seconds - last, 0), 0.25)
        last = seconds
        for i in bodies.indices { bodies[i].advance(dt * Self.simRate * Self.speeds[i]) }
        t = Float(seconds / 3)
        let u = w / 150
        height(w, h, u, layout == .player ? Self.player : Self.main)
        let g = grid(w, h)
        raw.clear(); rawIndex.clear()
        contours(f, nx: g.nx, ny: g.ny, ox: -g.margin, oy: -g.margin, step: g.gs, levels: Self.levels, indexEvery: 5, lines: &raw, index: &rawIndex)
        let z = 1 + 0.035 * sin(t * 0.06)
        applyLens(raw, &lines, w, h, z); applyLens(rawIndex, &index, w, h, z)
        for c in 0..<3 {
            let fc = Float(c)
            turn[c] = sin(t * 0.13 * (fc + 1) * 0.7 + fc * 2.1) * 0.04 * (c == 1 ? -1 : 1) * 180 / .pi
            scale[c] = (1 + sin(t * 0.11 + fc * 1.7) * 0.03) * Self.fringe[c]
            driftX[c] = sin(t * 0.17 + fc * 2.1) * 4 * u; driftY[c] = cos(t * 0.15 + fc * 1.3) * 4 * u
        }
    }

    private func height(_ w: Float, _ h: Float, _ u: Float, _ layout: [Float]) {
        let g = grid(w, h), nx = g.nx, ny = g.ny, gs = g.gs, margin = g.margin
        if f.count < nx * ny { f = [Float](repeating: 0, count: nx * ny) }
        if colA.count < nx { colA = [Float](repeating: 0, count: nx); colS = colA; colC = colA }
        if rowA.count < ny { rowA = [Float](repeating: 0, count: ny); rowS = rowA; rowC = rowA }
        // The slow noise is separable, so it costs a row and a column of sines, not a sine a point.
        for i in 0..<nx { let xu = (Float(i) * gs - margin) / u; colA[i] = sin(xu * 0.031 + t * 0.07); colS[i] = sin(xu * 0.05); colC[i] = cos(xu * 0.05) }
        for j in 0..<ny { let yu = (Float(j) * gs - margin) / u; rowA[j] = cos(yu * 0.023 - t * 0.05); rowS[j] = sin(yu * 0.05 - t * 0.09); rowC[j] = cos(yu * 0.05 - t * 0.09) }
        var p = 0
        for (s, b) in bodies.enumerated() {
            let cx = layout[s * 3] * w, cy = layout[s * 3 + 1] * h, size = layout[s * 3 + 2] * u
            for i in 0..<3 {
                peaks[p] = cx + Float(b.x[i]) * size; peaks[p + 1] = cy + Float(b.y[i]) * size; peaks[p + 2] = Float(b.m[i]); peaks[p + 3] = (size * 0.8) * (size * 0.8); p += 4
            }
        }
        f.withUnsafeMutableBufferPointer { f in
            peaks.withUnsafeBufferPointer { pk in
                for j in 0..<ny {
                    let y = Float(j) * gs - margin
                    for i in 0..<nx {
                        let x = Float(i) * gs - margin
                        var v = 0.22 * colA[i] * rowA[j] + 0.12 * (colS[i] * rowC[j] + colC[i] * rowS[j])
                        var q = 0
                        while q < 36 {
                            let dx = x - pk[q], dy = y - pk[q + 1], s2 = pk[q + 3]
                            v += pk[q + 2] * s2 / (dx * dx + dy * dy + s2); q += 4
                        }
                        f[j * nx + i] = v
                    }
                }
            }
        }
    }

    private func applyLens(_ src: Lines, _ out: inout Lines, _ w: Float, _ h: Float, _ z: Float) {
        out.a.removeAll(keepingCapacity: true)
        var i = 0
        let n = src.a.count
        while i < n {
            let dx = src.a[i] - w / 2, dy = src.a[i + 1] - h / 2
            let g = lensFactor((dx * dx + dy * dy) / (w * w), Self.lens, z)
            out.a.append(w / 2 + dx * g); out.a.append(h / 2 + dy * g); i += 2
        }
    }
}
