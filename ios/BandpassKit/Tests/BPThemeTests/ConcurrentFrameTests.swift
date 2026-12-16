import CoreGraphics
import Testing
@testable import BPTheme

/// A size change starts a frame while the one before it is still being drawn: they share the renderer's arrays, so they take turns.
@Test func framesOfTwoSizesAtOnceTakeTurns() async {
    let r = TideRenderer()
    await withTaskGroup(of: Void.self) { g in
        for i in 0..<24 {
            g.addTask { _ = r.frame(size: i % 2 == 0 ? CGSize(width: 120, height: 200) : CGSize(width: 402, height: 874), layout: .main, seconds: Double(i)) }
        }
    }
    #expect(r.frame(size: CGSize(width: 120, height: 200), layout: .main, seconds: 1) != nil)
}

@Test func fewerThanThreeLinesKeepTheColoursShown() {
    let r = TideRenderer()
    r.setLines([], at: 0)
    #expect(r.frame(size: CGSize(width: 120, height: 200), layout: .main, seconds: 1) != nil)
}
