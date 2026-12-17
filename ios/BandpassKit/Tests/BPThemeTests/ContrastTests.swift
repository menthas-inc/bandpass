import SwiftUI
import Testing
@testable import BPTheme

/// 039 AC-44: every text colour of the Mac reads at 4.5 to 1 on the page, the sidebar, the player and a sheet, pressed, chosen or playing.
struct ContrastTests {
    private func parts(_ c: Color) -> [Double] { let r = c.resolve(in: EnvironmentValues()); return [r.linearRed, r.linearGreen, r.linearBlue].map { Double(Oklab.gamma($0)) } + [Double(r.opacity)] }
    private func over(_ top: [Double], _ under: [Double]) -> [Double] { (0..<3).map { top[$0] * top[3] + under[$0] * (1 - top[3]) } + [1] }
    private func light(_ c: [Double]) -> Double {
        let l = c.prefix(3).map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
        return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]
    }
    private func ratio(_ a: Color, on ground: Color, _ wash: Color) -> Double {
        let g = over(parts(wash), parts(ground)), x = light(over(parts(a), g)), y = light(g)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    @Test func everyTextColourReadsOnEachOfItsGrounds() {
        let texts = ["text": Tide.text, "muted": Tide.textMuted, "accent": Tide.accent]
        let grounds = ["page": Tide.mapBase, "side": Tide.sheetBottom, "player": Tide.sheetFlat]
        let washes = ["none": Color.clear, "1": Tide.surface1, "2": Tide.surface2, "chosen": Tide.surfaceSelected, "playing": Tide.accentTint]
        for (t, c) in texts { for (g, ground) in grounds { for (w, wash) in washes {
            let r = ratio(c, on: ground, wash)
            #expect(r >= 4.5, "\(t) on \(g), \(w): \(r)")
        } } }
        #expect(ratio(Tide.onAccent, on: Tide.accent, .clear) >= 4.5)
        #expect(ratio(Tide.ink, on: Tide.text, .clear) >= 4.5)
        #expect(ratio(Tide.ink, on: Tide.mark, .clear) >= 4.5)
    }
}
