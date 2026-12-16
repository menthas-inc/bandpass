import Foundation

/// Spec 034: the marks the radio covers are built on, one a subgroup ("House/Deep house") and one a kind, drawn in a 24 box
/// as `Part`s: a stroked line through its points, or a filled dot (Marks.kt). Not drawables: a cover's hill is the mark's own shape.
nonisolated struct MarkPart: Sendable {
    let xy: [Float]
    /// The dot's radius; 0 for a line.
    let dot: Float
    init(_ xy: [Float], dot: Float = 0) { self.xy = xy; self.dot = dot }
}

nonisolated private let circleSteps = 48
nonisolated private func line(_ p: [(Double, Double)]) -> MarkPart { MarkPart(p.flatMap { [Float($0.0), Float($0.1)] }) }
/// A line through x y, x y...
nonisolated private func L(_ n: Double...) -> MarkPart { MarkPart(n.map { Float($0) }) }
nonisolated private func F(_ from: Double, _ to: Double, _ steps: Int, _ f: (Double) -> (Double, Double)) -> MarkPart {
    line((0...steps).map { f(from + (to - from) * Double($0) / Double(steps)) })
}
/// An arc about x y from one angle to another, in degrees; ry for an ellipse.
nonisolated private func A(_ x: Double, _ y: Double, _ r: Double, _ a: Double, _ b: Double, _ ry: Double? = nil) -> MarkPart {
    F(a, b, circleSteps / 2) { let t = $0 * .pi / 180; return (x + r * cos(t), y + (ry ?? r) * sin(t)) }
}
nonisolated private func C(_ x: Double, _ y: Double, _ r: Double) -> MarkPart { F(0, 360, circleSteps) { let t = $0 * .pi / 180; return (x + r * cos(t), y + r * sin(t)) } }
nonisolated private func D(_ x: Double, _ y: Double, _ r: Double = 1.5) -> MarkPart { MarkPart([Float(x), Float(y)], dot: Float(r)) }
nonisolated private func R(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> MarkPart { L(x, y, x + w, y, x + w, y + h, x, y + h, x, y) }
/// Cubic curves: a start, then two handles and an end each.
nonisolated private func B(_ p: Double...) -> MarkPart {
    var out: [(Double, Double)] = []
    var x = p[0], y = p[1]
    for i in stride(from: 2, to: p.count, by: 6) {
        for k in 0...12 {
            let t = Double(k) / 12, u = 1 - t
            func at(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> Double { u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d }
            out.append((at(x, p[i], p[i + 2], p[i + 4]), at(y, p[i + 1], p[i + 3], p[i + 5])))
        }
        x = p[i + 4]; y = p[i + 5]
    }
    return line(out)
}
/// A wave from x0 to x1 about y: its height, its cycles and where in one it starts.
nonisolated private func sine(_ x0: Double, _ x1: Double, _ y: Double, _ amp: Double, _ cycles: Double, _ phase: Double = 0) -> MarkPart {
    F(x0, x1, 40) { ($0, y + amp * sin(phase + ($0 - x0) / (x1 - x0) * cycles * 2 * .pi)) }
}
nonisolated private func star(_ y: Double, _ points: Int, _ outer: Double, _ inner: Double) -> MarkPart {
    line((0...(points * 2)).map { let a = -Double.pi / 2 + Double($0) * .pi / Double(points), r = $0 % 2 == 0 ? outer : inner; return (12 + r * cos(a), y + r * sin(a)) })
}
nonisolated private func turned(_ degrees: Double, _ parts: MarkPart...) -> [MarkPart] { turned(degrees, parts) }
nonisolated private func turned(_ degrees: Double, _ parts: [MarkPart]) -> [MarkPart] {
    let c = cos(degrees * .pi / 180), s = sin(degrees * .pi / 180)
    return parts.map { p in
        MarkPart((0..<p.xy.count).map { i in
            let dx = Double(p.xy[i & ~1]) - 12, dy = Double(p.xy[i | 1]) - 12
            return Float(12 + (i % 2 == 0 ? dx * c - dy * s : dx * s + dy * c))
        }, dot: p.dot)
    }
}

nonisolated private let ROOF = L(4, 12, 12, 5, 20, 12)
nonisolated private let BODY = L(6.5, 10.2, 6.5, 19.5, 17.5, 19.5, 17.5, 10.2)

nonisolated enum Marks {
    /// The subgroup's own mark, else its kind's.
    static func of(_ kind: String, _ sub: String) -> [MarkPart] { all["\(kind)/\(sub)"] ?? all[kind]! }

    static let all: [String: [MarkPart]] = {
        var m: [String: [MarkPart]] = [:]
        m["House"] = [ROOF, BODY]
        m["House/Deep house"] = [L(5, 9.5, 12, 3.8, 19, 9.5), L(7.2, 8, 7.2, 13.2), L(16.8, 8, 16.8, 13.2), sine(3.5, 20.5, 16, 1.1, 2), sine(5.5, 18.5, 20, 1.1, 1.5)]
        m["House/Classic & Chicago"] = [ROOF, BODY, L(10.2, 13, 10.2, 19.5), L(13.8, 13, 13.8, 19.5)]
        m["House/Lo-fi & leftfield"] = turned(-14.0, ROOF, BODY, D(12, 15, 1.7))
        m["House/Soulful & afro"] = [ROOF, BODY, C(12, 14.6, 2.6)]
        m["House/Melodic & progressive"] = [L(4, 9.5, 12, 3, 20, 9.5), L(4, 14.5, 12, 8, 20, 14.5), L(4, 19.5, 12, 13, 20, 19.5)]
        m["House/Funky & tech house"] = [ROOF, BODY, L(12, 11.5, 12, 19.5), L(6.5, 15, 17.5, 15)]
        m["Minimal"] = [C(12, 9.5, 3.6), L(5, 18, 19, 18)]
        m["Minimal/Rominimal"] = [D(4.8, 12, 1.7), C(12, 12, 3.1), D(19.2, 12, 1.7)]
        m["Minimal/Minimal deep tech"] = [C(12, 8, 3.4), L(5, 15.5, 19, 15.5), L(8.5, 19.5, 15.5, 19.5)]
        m["Minimal/Microhouse"] = [5.5, 12.0, 18.5].flatMap { y in [5.5, 12.0, 18.5].map { x in D(x, y, x == 12 && y == 12 ? 2.6 : 1.2) } }
        m["Minimal/Minimal techno"] = [L(8, 5, 8, 19), L(16, 5, 16, 19), D(12, 12, 1.6)]
        m["Techno & electro"] = [L(5, 9, 5, 15), L(9.7, 4.5, 9.7, 19.5), L(14.3, 7.5, 14.3, 16.5), L(19, 10.5, 19, 13.5)]
        m["Techno & electro/Hypnotic & deep"] = [C(12, 12, 8.2), C(12, 12, 4.6), D(12, 12, 1.5)]
        m["Techno & electro/Dub techno"] = [L(4, 18, 9, 6), L(9.5, 18, 13.7, 8), L(14.5, 18, 17.8, 10), L(19, 18, 20.4, 14.6)]
        m["Techno & electro/Hardgroove & tribal"] = [L(3.5, 15, 7, 8, 10.5, 15, 14, 8, 17.5, 15, 20.5, 9), L(5, 19.5, 19, 19.5)]
        m["Techno & electro/Industrial & hard"] = [L(12, 3.5, 19.4, 7.8, 19.4, 16.2, 12, 20.5, 4.6, 16.2, 4.6, 7.8, 12, 3.5), C(12, 12, 3.2)]
        m["Techno & electro/Detroit"] = [L(4, 19.5, 4, 11, 9.3, 7.5, 9.3, 11, 14.6, 7.5, 14.6, 11, 20, 7.5, 20, 19.5, 4, 19.5), L(6.2, 7, 6.2, 4)]
        m["Techno & electro/Acid"] = [sine(3.5, 20.5, 10.5, 4.6, 1.5), D(6.2, 19, 1.5), D(12, 19, 1.5), D(17.8, 19, 1.5)]
        m["Techno & electro/Electro"] = [L(13.5, 3.5, 6, 13.5, 11.6, 13.5, 10.2, 20.5, 18, 10, 12.4, 10, 13.5, 3.5)]
        m["Techno & electro/Ghettotech"] = [R(6, 3.8, 12, 16.4), C(12, 14.6, 3.1), D(12, 7.8, 1.5)]
        m["Techno & electro/EBM & new beat"] = [L(5, 5, 19, 19), L(19, 5, 5, 19), L(12, 3.5, 12, 7), L(12, 17, 12, 20.5)]
        m["Disco & funk"] = [C(12, 13.2, 7), A(12, 13.2, 3, 0, 360, 7), L(5, 13.2, 19, 13.2), L(12, 2.8, 12, 6)]
        m["Disco & funk/Italo & cosmic"] = [C(12, 12, 5), A(12, 12, 10, 20, 160, 3.2), A(12, 12, 10, -22, 22, 3.2), A(12, 12, 10, 158, 202, 3.2)]
        m["Disco & funk/Edits"] = [C(6.8, 17.4, 2.6), C(17.2, 17.4, 2.6), L(8.4, 15.2, 16.5, 4), L(15.6, 15.2, 7.5, 4)]
        m["Disco & funk/Funk & boogie"] = [star(12.6, 5, 8.8, 3.8)]
        m["Trance & rave"] = [L(12, 19.5, 3.6, 8), L(12, 19.5, 8, 5), L(12, 19.5, 16, 5), L(12, 19.5, 20.4, 8)]
        m["Trance & rave/Psytrance & psybient"] = [F(0, 17, 70) { (12 + (1 + $0 * 0.42) * cos($0), 12 + (1 + $0 * 0.42) * sin($0)) }]
        m["Trance & rave/Old-school rave"] = [C(12, 12, 8.2), D(9.2, 9.6, 1.2), D(14.8, 9.6, 1.2), A(12, 12.4, 4.4, 15, 165)]
        m["Trance & rave/Hardcore & gabber"] = [L(5, 5, 12, 10.5, 19, 5), L(5, 11, 12, 16.5, 19, 11), D(12, 20, 1.4)]
        m["Jungle & D&B"] = [A(16.5, 16.5, 12.6, 178, 272), A(6.6, 6.6, 12.6, -2, 92), L(4.5, 19.5, 14, 10)]
        m["Jungle & D&B/Drum & bass"] = [A(12, 8, 7.5, 0, 360, 2.8), L(4.5, 8, 4.5, 16), L(19.5, 8, 19.5, 16), A(12, 16, 7.5, 0, 180, 2.8)]
        m["Bass & garage"] = [R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)]
        m["Bass & garage/UK bass"] = [R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)]
        m["Bass & garage/UK garage"] = [L(4, 19.5, 4, 8.5, 12, 4.2, 20, 8.5, 20, 19.5), L(7.8, 11.5, 16.2, 11.5), L(7.8, 15.5, 16.2, 15.5), L(7.8, 19.5, 16.2, 19.5)]
        m["Bass & garage/Dubstep"] = [F(3.5, 20.5, 40) { ($0, 12 + (1.2 + ($0 - 3.5) * 0.42) * sin(($0 - 3.5) / 17 * 5 * .pi)) }]
        m["Club"] = [C(12, 12, 3.4)] + (0...7).map { k -> MarkPart in let a = Double(k) * .pi / 4; return L(12 + 6.2 * cos(a), 12 + 6.2 * sin(a), 12 + 9 * cos(a), 12 + 9 * sin(a)) }
        m["Club/Footwork & juke"] = [L(3.8, 19.5, 8, 19.5, 8, 14.8, 12.2, 14.8, 12.2, 10.1, 16.4, 10.1, 16.4, 5.4, 20.4, 5.4)]
        m["Club/Ballroom & Jersey"] = [A(12, 18, 12.4, 208, 332), L(12, 18.5, 2.6, 12.4), L(12, 18.5, 7.6, 7), L(12, 18.5, 16.4, 7), L(12, 18.5, 21.4, 12.4)]
        m["Club/Latin & African club"] = [C(9, 8.8, 5), L(12.8, 12.4, 19.5, 19.5), D(7.4, 8, 0.9), D(10.4, 7.2, 0.9), D(9.4, 10.8, 0.9)]
        m["Chill"] = [A(12, 12.5, 5.4, 180, 360), L(3.5, 12.5, 20.5, 12.5), L(6.5, 16.2, 17.5, 16.2), L(9.5, 19.8, 14.5, 19.8)]
        m["Chill/Lo-fi"] = [L(5, 9.5, 16, 9.5, 16, 15.5, 13.5, 19, 7.5, 19, 5, 15.5, 5, 9.5), A(16, 13, 3, -90, 90), L(8.6, 3.8, 8.6, 6.4), L(12.4, 3.8, 12.4, 6.4)]
        m["Chill/Trip-hop"] = [A(12, 12, 8, 40, 290), A(16, 9.4, 6.6, 73, 233)]
        m["Ambient"] = [L(7, 5.5, 14, 5.5), L(4, 9.8, 20, 9.8), L(6.5, 14.1, 17, 14.1), L(10, 18.4, 18.5, 18.4)]
        m["Ambient/Drone"] = [L(3.5, 12, 20.5, 12), A(12, 12, 5, 200, 340), A(12, 12, 5, 20, 160)]
        m["Ambient/Berlin school"] = [sine(3.5, 20.5, 6.5, 1.9, 2), sine(3.5, 20.5, 12, 1.9, 2, 1.2), sine(3.5, 20.5, 17.5, 1.9, 2, 2.4)]
        m["Jazz & soul"] = [B(4.5, 5.2, 8, 3.4, 9.6, 4.6, 9.8, 8, 10, 11, 9.4, 14, 10.4, 16.8, 11.4, 20.6, 17, 20.8, 17.6, 15.6, 17.8, 13.4, 17.6, 11.4, 18.8, 8.6), L(15.6, 8.6, 21, 8.6), D(13.4, 8.4, 1.2), D(13.6, 12.2, 1.2)]
        m["Jazz & soul/Soul & R&B"] = [F(0, 2 * .pi, 50) { (12 + 8 * sin($0) * sin($0) * sin($0), 11.4 - (6.5 * cos($0) - 2.5 * cos(2 * $0) - cos(3 * $0) - 0.5 * cos(4 * $0))) }]
        m["Jazz & soul/UK & new jazz"] = [D(7.3, 17.6, 2.5), D(17.3, 15.6, 2.5), L(9.4, 17.6, 9.4, 6.4, 19.4, 4.2, 19.4, 15.6), L(9.4, 10, 19.4, 7.8)]
        m["Hip-hop & beats"] = [R(4, 4, 6.6, 6.6), R(13.4, 4, 6.6, 6.6), R(4, 13.4, 6.6, 6.6), D(16.7, 16.7, 3)]
        m["Hip-hop & beats/Beat tapes"] = [R(3.5, 6, 17, 12.5), C(8.6, 12, 1.9), C(15.4, 12, 1.9), L(8.5, 18.5, 9.6, 16, 14.4, 16, 15.5, 18.5)]
        m["Rock, indie & folk"] = [B(12, 20.6, 8.2, 18.6, 3.8, 11, 3.8, 7.6, 3.8, 4.6, 8, 3.8, 12, 3.8, 16, 3.8, 20.2, 4.6, 20.2, 7.6, 20.2, 11, 15.8, 18.6, 12, 20.6), D(12, 9.4, 1.6)]
        m["Rock, indie & folk/Folk & Americana"] = [L(12, 3.5, 6, 11, 9, 11, 4.5, 16.6, 19.5, 16.6, 15, 11, 18, 11, 12, 3.5), L(12, 16.6, 12, 20.5)]
        m["Synth & vapor"] = [A(12, 12, 8.2, 150, 390), L(4.4, 12.2, 19.6, 12.2), L(5.3, 16.1, 18.7, 16.1), L(8.4, 19.8, 15.6, 19.8)]
        m["Synth & vapor/Games & chiptune"] = [L(7.4, 7.6, 7.4, 16.4), L(3, 12, 11.8, 12), D(16, 14.6, 1.7), D(20, 10.2, 1.7)]
        m["Global & reggae"] = [C(12, 12, 8.4), A(12, 12, 3.8, 0, 360, 8.4), L(3.6, 12, 20.4, 12)]
        m["Global & reggae/Dub & reggae"] = [D(5.6, 12, 1.9), A(5.6, 12, 5.4, -52, 52), A(5.6, 12, 10, -48, 48), A(5.6, 12, 14.6, -40, 40)]
        m["Experimental"] = [C(9.4, 9.4, 5.4), R(9.6, 9.6, 10, 10)]
        m["Trance & rave/Breakcore"] = [L(3, 12, 6.6, 12, 8.8, 5, 12, 19.5, 14.6, 7.5, 16.8, 14.5, 18, 12, 21, 12)]
        m["Trance & rave/Breaks"] = [A(10.6, 10.8, 7.6, 130, 310), L(5.7, 16.6, 10.2, 12.8, 9.4, 9.6, 15.5, 5), A(13.6, 13.4, 7.6, -50, 130), L(8.7, 19.2, 13.2, 15.4, 12.4, 12.2, 18.5, 7.6)]
        m["Trance & rave/Hard house & bounce"] = [L(3.5, 20, 20.5, 20), F(4, 18, 40) { ($0, 17.4 - ($0 < 11 ? 11.0 * abs(sin(.pi * ($0 + 3) / 14)) : 6.5 * abs(sin(.pi * ($0 - 11) / 8)))) }, D(19, 16.4, 1.9)]
        m["Jungle & D&B/Halftime"] = [L(8.6, 4, 15.4, 4, 18.8, 20, 5.2, 20, 8.6, 4), L(12, 16, 18.6, 7), L(6.2, 16, 17.8, 16)]
        m["Bass & garage/Future bass"] = [L(7, 4.8, 17, 4.8, 20.8, 10, 12, 20.6, 3.2, 10, 7, 4.8), L(3.2, 10, 20.8, 10), L(12, 20.6, 8.4, 10, 12, 4.8, 15.6, 10, 12, 20.6)]
        m["Bass & garage/Grime & bassline"] = [A(12, 7.2, 3.6, 180, 360), L(8.4, 7.2, 8.4, 11.4), L(15.6, 7.2, 15.6, 11.4), A(12, 11.4, 3.6, 0, 180), A(12, 11.4, 7, 0, 180), L(12, 18.4, 12, 21)]
        m["Club/Edits & bootlegs"] = [L(9.4, 7.5, 3.5, 7.5, 3.5, 16.5, 7.6, 16.5), L(14.6, 16.5, 20.5, 16.5, 20.5, 7.5, 16.4, 7.5), L(14.6, 3.5, 9.4, 20.5)]
        m["Club/Deconstructed"] = [L(3.5, 9.5, 3.5, 3.5, 9.5, 3.5), L(15.5, 5, 21, 5, 21, 10.5), L(19.5, 15, 19.5, 20.5, 14, 20.5), L(8.5, 19, 3, 19, 3, 13.5), L(12, 7.8, 16.2, 12, 12, 16.2, 7.8, 12, 12, 7.8)]
        m["Club/Hyperpop"] = [B(11, 4, 11.6, 9.6, 13.4, 11.4, 19, 12.6, 13.4, 13.8, 11.6, 15.6, 11, 21, 10.4, 15.6, 8.6, 13.8, 3, 12.6, 8.6, 11.4, 10.4, 9.6, 11, 4), L(19, 3.4, 19, 7.8), L(16.8, 5.6, 21.2, 5.6)]
        m["Chill/New age & fourth world"] = [B(12, 4.6, 7.6, 9, 7.6, 14.4, 12, 18.6, 16.4, 14.4, 16.4, 9, 12, 4.6), B(6.6, 9.4, 3.4, 9.6, 3, 10, 3, 10, 3.4, 15.6, 7, 18.6, 12, 18.6), B(17.4, 9.4, 20.6, 9.6, 21, 10, 21, 10, 20.6, 15.6, 17, 18.6, 12, 18.6)]
        m["Ambient/Modern classical"] = [R(3.8, 5, 16.4, 14.2), L(9.3, 13, 9.3, 19.2), L(14.7, 13, 14.7, 19.2), R(7.8, 5, 3, 8), R(13.2, 5, 3, 8)]
        m["Jazz & soul/Fusion & jazz-funk"] = [D(7.4, 9.6, 2), B(7.4, 9.6, 5.4, 3.4, 16.6, 1.8, 16.6, 9.4, 16.6, 14.8, 11.4, 18.4, 6, 20.6), D(20.2, 7, 1.3), D(20.2, 12, 1.3)]
        m["Jazz & soul/Spiritual jazz"] = [B(3, 13, 7, 7, 17, 7, 21, 13, 17, 19, 7, 19, 3, 13), C(12, 13, 2.8), L(12, 2.8, 12, 5.4), L(5.6, 4.6, 6.9, 6.9), L(18.4, 4.6, 17.1, 6.9)]
        m["Rock, indie & folk/Indie & dream pop"] = [B(7, 18.4, 2, 18.4, 1.8, 11.8, 6.8, 11.4, 7, 5.4, 14.8, 4.6, 16, 10.2, 22, 9.8, 22.2, 18.4, 17, 18.4), L(17, 18.4, 7, 18.4)]
        m["Rock, indie & folk/Metal & punk"] = [B(12.4, 3, 13, 7.6, 18.8, 9.8, 18.8, 14.8, 18.8, 18.6, 15.8, 20.8, 12, 20.8, 8.2, 20.8, 5.2, 18.6, 5.2, 14.8, 5.2, 12, 7, 10.6, 7.8, 8.2, 8.8, 9.8, 9.8, 10.2, 10.6, 10, 11.8, 7.8, 11.4, 5.4, 12.4, 3)]
        m["Global & reggae/World & archives"] = [R(3.6, 4.6, 16.8, 4.8), L(5.4, 9.4, 5.4, 19.6, 18.6, 19.6, 18.6, 9.4), L(9.6, 13.6, 14.4, 13.6)]
        m["Global & reggae/Middle East & Asia"] = [R(5.8, 5.8, 12.4, 12.4), L(12, 3.2, 20.8, 12, 12, 20.8, 3.2, 12, 12, 3.2)]
        m["Global & reggae/Latin America"] = [L(3, 19.5, 3, 15.6, 6.4, 15.6, 6.4, 11.7, 9.6, 11.7, 9.6, 7.8, 14.4, 7.8, 14.4, 11.7, 17.6, 11.7, 17.6, 15.6, 21, 15.6, 21, 19.5, 3, 19.5), D(12, 3.8, 1.5)]
        m["Global & reggae/Africa"] = [A(12, 5.8, 6.8, 0, 360, 2.2), L(5.2, 5.8, 9.8, 13.6, 8, 20.2, 16, 20.2, 14.2, 13.6, 18.8, 5.8)]
        m["Synth & vapor/Dark & cold wave"] = [0.0, 60.0, 120.0].flatMap { turned($0, L(12, 3.2, 12, 20.8), L(9.6, 4.6, 12, 7, 14.4, 4.6), L(9.6, 19.4, 12, 17, 14.4, 19.4)) }
        m["Synth & vapor/Synth-pop & synthwave"] = [L(3, 12, 21, 12), L(5.6, 12, 12, 4.4, 18.4, 12), L(12, 12, 12, 20.4), L(8.4, 12, 4.4, 20.4), L(15.6, 12, 19.6, 20.4), L(4.6, 16, 19.4, 16)]
        m["Experimental/Electroacoustic"] = [C(12, 12, 8.6), C(12, 7.4, 1.9), C(8, 14.3, 1.9), C(16, 14.3, 1.9)]
        m["Experimental/Noise & dark ambient"] = [star(12.0, 11, 8.6, 4.6)]
        m["Experimental/IDM & braindance"] = [L(12, 3.6, 19.4, 7.8, 19.4, 16.2, 12, 20.4, 4.6, 16.2, 4.6, 7.8, 12, 3.6), L(4.6, 7.8, 12, 12, 19.4, 7.8), L(12, 12, 12, 20.4)]
        return m
    }()
}
