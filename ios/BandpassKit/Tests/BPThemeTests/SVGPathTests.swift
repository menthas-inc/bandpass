import CoreGraphics
import Testing
@testable import BPTheme

struct SVGPathTests {
    @Test func lineCommandsAbsoluteAndRelative() {
        let b = SVGPath.parse("M1 2L4 2v3h-3z").boundingBox
        #expect(b == CGRect(x: 1, y: 2, width: 3, height: 3))
    }
    @Test func numbersRunTogether() {
        // "1.5.5" is 1.5 then .5, and "-1-2" is -1 then -2.
        #expect(SVGPath.parse("M1.5.5L-1-2").boundingBox == CGRect(x: -1, y: -2, width: 2.5, height: 2.5))
    }
    @Test func aFullCircleFromTwoArcsHasItsBox() {
        let b = SVGPath.parse("M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z").boundingBox
        #expect(abs(b.minX - 9) < 0.01 && abs(b.maxX - 15) < 0.01 && abs(b.minY - 9) < 0.01 && abs(b.maxY - 15) < 0.01)
    }
    @Test func aSweepFlagPicksTheSideOfTheArc() {
        let up = SVGPath.parse("M0 0A5 5 0 0 1 10 0").boundingBox, down = SVGPath.parse("M0 0A5 5 0 0 0 10 0").boundingBox
        #expect(up.minY < -4.9 && up.maxY < 0.01) // sweep 1 is clockwise on screen: through the top
        #expect(down.maxY > 4.9 && down.minY > -0.01)
    }
    @Test func theHeartStaysInItsBox() {
        for n in TideIcon.Name.allCases { for p in TideIcon.data[n]! { let b = SVGPath.parse(p.d).boundingBox; #expect(b.minX >= -0.01 && b.maxX <= 24.01 && b.minY >= -0.01 && b.maxY <= 24.01, "\(n) \(b)") } }
    }
}
