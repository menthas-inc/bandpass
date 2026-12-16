import Foundation
import SwiftUI
import Testing
@testable import BPTheme

/// Tide.swift is a transcription of the design's tokens.json; this keeps the two from drifting, as TideTokensTest.kt does.
struct TideTokensTests {
    private let tokens = try! JSONSerialization.jsonObject(with: Repo.data("design/android/tide/tokens.json")) as! [String: Any]
    private func obj(_ path: String...) -> [String: Any] { path.reduce(tokens) { $0[$1] as! [String: Any] } }

    /// "#RRGGBB" or "rgba(r,g,b,a)" as r, g, b, a in 0...1.
    private func parse(_ css: String) -> [Double] {
        let s = css.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { let v = UInt32(s.dropFirst(), radix: 16)!; return [Double(v >> 16 & 0xFF) / 255, Double(v >> 8 & 0xFF) / 255, Double(v & 0xFF) / 255, 1] }
        let n = s.drop { $0 != "(" }.dropFirst().dropLast().split(separator: ",").map { Double($0.trimmingCharacters(in: .whitespaces))! }
        return [n[0] / 255, n[1] / 255, n[2] / 255, n[3]]
    }
    private func parts(_ c: Color) -> [Double] {
        let r = c.resolve(in: EnvironmentValues())
        // Resolved is linear sRGB; the tokens are sRGB.
        func enc(_ v: Float) -> Double { Double(Oklab.gamma(v)) }
        return [enc(r.linearRed), enc(r.linearGreen), enc(r.linearBlue), Double(r.opacity)]
    }
    private func same(_ a: [Double], _ b: [Double], _ what: String) {
        #expect(zip(a, b).allSatisfy { abs($0 - $1) < 0.003 }, "\(what): \(a) vs \(b)")
    }

    @Test func colours() {
        let c = obj("color")
        let flat: [String: Color] = ["text": Tide.text, "textMuted": Tide.textMuted, "textDisabled": Tide.textDisabled, "accent": Tide.accent, "onAccent": Tide.onAccent, "accentTint": Tide.accentTint,
                                     "surface1": Tide.surface1, "surface2": Tide.surface2, "surfaceSelected": Tide.surfaceSelected, "outline": Tide.outline, "miniPlayer": Tide.miniPlayer, "scrim": Tide.scrim]
        for (k, v) in flat { same(parts(v), parse(c[k] as! String), k) }
        let nested: [([String], Color)] = [(["base", "top"], Tide.baseTop), (["base", "mid"], Tide.baseMid), (["base", "bottom"], Tide.baseBottom), (["map", "base"], Tide.mapBase),
                                           (["sheet", "top"], Tide.sheetTop), (["sheet", "bottom"], Tide.sheetBottom), (["sheet", "flat"], Tide.sheetFlat)]
        for (k, v) in nested { same(parts(v), parse((c[k[0]] as! [String: Any])[k[1]] as! String), k.joined(separator: ".")) }
        let lines = ((c["map"] as! [String: Any])["lines"] as! [String]).map(parse)
        #expect(lines.count == 3)
        for (i, l) in lines.enumerated() { same([Double(Tide.mapLines[i].r), Double(Tide.mapLines[i].g), Double(Tide.mapLines[i].b), 1], l, "map.lines[\(i)]") }
        same([Double(Tide.mapBaseRGB.r), Double(Tide.mapBaseRGB.g), Double(Tide.mapBaseRGB.b), 1], parse((c["map"] as! [String: Any])["base"] as! String), "map.base rgb")
    }

    @Test func sizesAndRadii() {
        for (k, v) in obj("size") {
            // The one deliberate difference: iOS's minimum touch target is 44, Android's 48.
            let want = k == "minTouch" ? 44 : (v as! NSNumber).doubleValue
            #expect(Double(Tide.Size.all[k] ?? -1) == want, "size.\(k)")
        }
        #expect(Set(Tide.Size.all.keys) == Set(obj("size").keys))
        for (k, v) in obj("radius") { #expect(Double(Tide.Radius.all[k] ?? -1) == (v as! NSNumber).doubleValue, "radius.\(k)") }
        #expect(Set(Tide.Radius.all.keys) == Set(obj("radius").keys))
    }

    @Test func type() {
        let names: [String: TideText] = ["screenTitle": .screenTitle, "playerTitle": .playerTitle, "playerLinks": .playerLinks, "sheetTitle": .sheetTitle, "rowTitle": .rowTitle, "body": .body,
                                         "secondary": .secondary, "caption": .caption, "chip": .chip, "time": .time, "count": .count]
        for (k, v) in obj("type") where k != "family" && k != "weights" {
            let style = try! #require(names[k], "no type.\(k)"), j = v as! [String: Any]
            #expect(Double(style.size) == (j["size"] as! NSNumber).doubleValue, "type.\(k) size")
            if let w = j["weight"] as? Int { #expect(style.weight == w, "type.\(k) weight") }
            #expect(style.lineHeight == (j["lineHeight"] as? NSNumber)?.doubleValue, "type.\(k) lineHeight")
            #expect(style.numeric == ((j["family"] as? String) == "numeric"), "type.\(k) family")
        }
        #expect(TideText.allCases.count == 11)
    }

    @Test func theBundledFacesAreRegisteredAndReachable() throws {
        Tide.registerFonts()
        let regular = CTFontCreateWithName(TideText.postScriptName(weight: 400) as CFString, 20, nil)
        let medium = CTFontCreateWithName(TideText.postScriptName(weight: 500) as CFString, 20, nil)
        #expect(CTFontCopyFamilyName(regular) as String == "Bricolage Grotesque")
        func wght(_ f: CTFont) -> Double { ((CTFontCopyVariation(f) as? [Int: Double]) ?? [:])[2003265652] ?? 0 }
        #expect(wght(regular) == 400 && wght(medium) == 500, "weights \(wght(regular)) \(wght(medium))")
        #expect(CTFontCopyFamilyName(CTFontCreateWithName("IBMPlexMono-Regular" as CFString, 12, nil)) as String == "IBM Plex Mono")
    }

    @Test func everyIconIsDrawable() throws {
        let dir = Repo.root.appendingPathComponent("design/android/tide/icons")
        let files = try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".svg") }.map { String($0.dropLast(4)) }
        #expect(files.count == 35)
        for f in files { #expect(TideIcon.Name(rawValue: f) != nil, "missing icon \(f)") }
        for n in ["gear", "share", "home", "feed", "collection", "person"] { #expect(TideIcon.Name(rawValue: n) != nil, Comment(rawValue: n)) }
        for n in TideIcon.Name.allCases { #expect(!(TideIcon.data[n] ?? []).isEmpty, "\(n)") }
    }

    @Test func theMinimumTouchTargetIs44() { #expect(Tide.Size.minTouch == 44) }
}
