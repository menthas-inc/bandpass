import CoreGraphics
import Foundation

/// The path data of an SVG `d` attribute as a CGPath: M L H V C S Q T A Z, absolute and relative. Arcs become cubics.
enum SVGPath {
    nonisolated static func parse(_ d: String) -> CGPath {
        let path = CGMutablePath()
        var s = Scanner(d)
        var cur = CGPoint.zero, start = CGPoint.zero, lastC: CGPoint?, lastQ: CGPoint?
        var cmd: Character = "M"
        while true {
            s.skipSeparators()
            if s.atEnd { break }
            if let c = s.peekCommand() { cmd = c; s.advance() }
            let rel = cmd.isLowercase
            func pt(_ x: Double, _ y: Double) -> CGPoint { rel ? CGPoint(x: cur.x + x, y: cur.y + y) : CGPoint(x: x, y: y) }
            switch cmd.uppercased().first! {
            case "M":
                guard let x = s.number(), let y = s.number() else { return path }
                cur = pt(x, y); start = cur; path.move(to: cur); cmd = rel ? "l" : "L"; lastC = nil; lastQ = nil
            case "L":
                guard let x = s.number(), let y = s.number() else { return path }
                cur = pt(x, y); path.addLine(to: cur); lastC = nil; lastQ = nil
            case "H":
                guard let x = s.number() else { return path }
                cur = CGPoint(x: rel ? cur.x + x : x, y: cur.y); path.addLine(to: cur); lastC = nil; lastQ = nil
            case "V":
                guard let y = s.number() else { return path }
                cur = CGPoint(x: cur.x, y: rel ? cur.y + y : y); path.addLine(to: cur); lastC = nil; lastQ = nil
            case "C":
                guard let a = s.number(), let b = s.number(), let c = s.number(), let d = s.number(), let e = s.number(), let f = s.number() else { return path }
                let p1 = pt(a, b), p2 = pt(c, d), p = pt(e, f)
                path.addCurve(to: p, control1: p1, control2: p2); lastC = p2; lastQ = nil; cur = p
            case "S":
                guard let c = s.number(), let d = s.number(), let e = s.number(), let f = s.number() else { return path }
                let p1 = lastC.map { CGPoint(x: 2 * cur.x - $0.x, y: 2 * cur.y - $0.y) } ?? cur, p2 = pt(c, d), p = pt(e, f)
                path.addCurve(to: p, control1: p1, control2: p2); lastC = p2; lastQ = nil; cur = p
            case "Q":
                guard let a = s.number(), let b = s.number(), let c = s.number(), let d = s.number() else { return path }
                let q = pt(a, b), p = pt(c, d)
                path.addQuadCurve(to: p, control: q); lastQ = q; lastC = nil; cur = p
            case "T":
                guard let a = s.number(), let b = s.number() else { return path }
                let q = lastQ.map { CGPoint(x: 2 * cur.x - $0.x, y: 2 * cur.y - $0.y) } ?? cur, p = pt(a, b)
                path.addQuadCurve(to: p, control: q); lastQ = q; lastC = nil; cur = p
            case "A":
                guard let rx = s.number(), let ry = s.number(), let rot = s.number(), let large = s.flag(), let sweep = s.flag(), let x = s.number(), let y = s.number() else { return path }
                let p = pt(x, y)
                arc(path, from: cur, to: p, rx: rx, ry: ry, rotation: rot, large: large, sweep: sweep)
                cur = p; lastC = nil; lastQ = nil
            case "Z":
                path.closeSubpath(); cur = start; lastC = nil; lastQ = nil
            default: return path
            }
        }
        return path
    }

    /// SVG implementation notes F.6: endpoint to centre parameters, then cubics of at most a quarter turn.
    nonisolated private static func arc(_ path: CGMutablePath, from p0: CGPoint, to p1: CGPoint, rx rx0: Double, ry ry0: Double, rotation: Double, large: Bool, sweep: Bool) {
        var rx = abs(rx0), ry = abs(ry0)
        if p0 == p1 { return }
        if rx == 0 || ry == 0 { path.addLine(to: p1); return }
        let phi = rotation * .pi / 180, cp = cos(phi), sp = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cp * dx + sp * dy, y1 = -sp * dx + cp * dy
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 { let k = lambda.squareRoot(); rx *= k; ry *= k }
        let num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
        let den = rx * rx * y1 * y1 + ry * ry * x1 * x1
        let co = (large == sweep ? -1.0 : 1.0) * max(0, num / den).squareRoot()
        let cxp = co * rx * y1 / ry, cyp = -co * ry * x1 / rx
        let cx = cp * cxp - sp * cyp + (p0.x + p1.x) / 2, cy = sp * cxp + cp * cyp + (p0.y + p1.y) / 2
        func angle(_ ux: Double, _ uy: Double, _ vx: Double, _ vy: Double) -> Double {
            let a = atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a
        }
        let th1 = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry)
        var dth = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry)
        if !sweep && dth > 0 { dth -= 2 * .pi } else if sweep && dth < 0 { dth += 2 * .pi }
        let n = max(1, Int((abs(dth) / (.pi / 2) - 1e-9).rounded(.up)))
        let step = dth / Double(n), t = 4.0 / 3.0 * tan(step / 4)
        func at(_ th: Double) -> (CGPoint, CGPoint) { // point and derivative direction on the unrotated ellipse, then rotated and moved
            let ex = rx * cos(th), ey = ry * sin(th), tx = -rx * sin(th), ty = ry * cos(th)
            return (CGPoint(x: cp * ex - sp * ey + cx, y: sp * ex + cp * ey + cy), CGPoint(x: cp * tx - sp * ty, y: sp * tx + cp * ty))
        }
        var th = th1
        for _ in 0..<n {
            let (a, da) = at(th), (b, db) = at(th + step)
            path.addCurve(to: b, control1: CGPoint(x: a.x + t * da.x, y: a.y + t * da.y), control2: CGPoint(x: b.x - t * db.x, y: b.y - t * db.y))
            th += step
        }
    }

    private struct Scanner {
        let u: [Character]; var i = 0
        nonisolated init(_ s: String) { u = Array(s) }
        nonisolated var atEnd: Bool { i >= u.count }
        nonisolated mutating func advance() { i += 1 }
        nonisolated mutating func skipSeparators() { while i < u.count, u[i] == " " || u[i] == "," || u[i] == "\n" || u[i] == "\t" { i += 1 } }
        nonisolated func peekCommand() -> Character? { u[i].isLetter ? u[i] : nil }
        nonisolated mutating func flag() -> Bool? { skipSeparators(); guard i < u.count, u[i] == "0" || u[i] == "1" else { return nil }; defer { i += 1 }; return u[i] == "1" }
        /// A number: sign, digits, one point, an exponent. "1.5.5" reads as 1.5 then .5, "-1-2" as -1 then -2.
        nonisolated mutating func number() -> Double? {
            skipSeparators()
            let s = i
            if i < u.count, u[i] == "-" || u[i] == "+" { i += 1 }
            var dot = false
            while i < u.count, u[i].isNumber || (u[i] == "." && !dot) { if u[i] == "." { dot = true }; i += 1 }
            if i < u.count, u[i] == "e" || u[i] == "E", i + 1 < u.count, u[i + 1].isNumber || u[i + 1] == "-" { i += 2; while i < u.count, u[i].isNumber { i += 1 } }
            return i > s ? Double(String(u[s..<i])) : nil
        }
    }
}
